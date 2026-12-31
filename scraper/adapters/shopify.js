import { fetchWithTimeout, makeProductId, parsePriceNumber, runWithConcurrency } from '../http.js';

async function fetchJson(url, options = {}) {
  const res = await fetchWithTimeout(url, {
    timeoutMs: options.timeoutMs || 12000,
    headers: { Accept: 'application/json', ...(options.headers || {}) }
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

const NON_WATCH_SHOPIFY_RE =
  /\blentes?\s+de\s+sol\b|\bgafas?\b|\bcaja\s+de\s+impacto\b|\bestuche\b|\bmochila\b|\bbolso\b|\bgorra\b|\bpolo\b|\bcorrea\s+de\s+repuesto\b/i;

function normalizeVendor(vendor = '', fallback = '') {
  const raw = String(vendor || '').trim();
  if (!raw) return fallback;
  if (/^invicta(\s+per[uú])?$|^inv$/i.test(raw)) return 'Invicta';
  if (/^technomarine$/i.test(raw)) return 'Technomarine';
  if (/^glycine$/i.test(raw)) return 'Glycine';
  return raw;
}

export function normalizeShopifyProduct(store, p, category = 'relojes', options = {}) {
  if (!p || !p.title) return null;
  const title = String(p.title).replace(/\s+/g, ' ').trim();
  const productType = String(p.product_type || '').trim();

  if (category === 'relojes' && NON_WATCH_SHOPIFY_RE.test(`${title} ${productType}`)) {
    return null;
  }

  const variants = Array.isArray(p.variants) ? p.variants : [];
  if (!variants.length) return null;

  const availableVariants = variants.filter(
    (v) => v && v.available !== false && Number(v.price) > 0
  );
  const inStock = availableVariants.length > 0;
  const chosenPool = inStock ? availableVariants : variants.filter((v) => v && Number(v.price) > 0);
  if (!chosenPool.length) return null;

  chosenPool.sort((a, b) => Number(a.price) - Number(b.price));
  const best = chosenPool[0];
  const price = parsePriceNumber(best.price);
  if (!price || price <= 0) return null;

  const rawCompare = parsePriceNumber(best.compare_at_price);
  const listPrice = rawCompare && rawCompare > price ? rawCompare : price;
  const sku = String(best.sku || p.id || p.handle || '').trim();
  const handle = String(p.handle || '').trim();
  const url = handle ? `${store.baseUrl}/products/${handle}` : store.baseUrl;
  const image = p.images?.[0]?.src || p.image?.src || null;
  const brand = normalizeVendor(p.vendor, store.name);

  if (!inStock && options.inStockOnly) {
    if (options.includeOutOfStockMarkers) {
      return {
        id: makeProductId(store.id, sku || title),
        storeId: store.id,
        storeName: store.name,
        sku,
        title,
        brand,
        category,
        url,
        image,
        price,
        listPrice,
        cardPrice: null,
        cardName: null,
        originalCurrency: store.currency || 'PEN',
        originalPrice: price,
        inStock: false,
        _outOfStockMarker: true
      };
    }
    return null;
  }

  if (options.minPrice && price < Number(options.minPrice)) return null;
  if (options.maxPrice && price > Number(options.maxPrice)) return null;

  return {
    id: makeProductId(store.id, sku || title),
    storeId: store.id,
    storeName: store.name,
    sku,
    title,
    brand,
    category,
    url,
    image,
    price,
    listPrice,
    cardPrice: null,
    cardName: null,
    originalCurrency: store.currency || 'PEN',
    originalPrice: price,
    inStock
  };
}

/**
 * Descarga productos de una colección pública de Shopify (/collections/<handle>/products.json).
 */
export async function fetchShopifyCollection(store, collectionHandle, options = {}) {
  const { limit = 80, category = 'relojes', inStockOnly = true, includeOutOfStockMarkers = false } = options;
  const safeLimit = Math.min(250, Math.max(1, Number(limit) || 80));
  const url = `${store.baseUrl}/collections/${encodeURIComponent(collectionHandle)}/products.json?limit=${safeLimit}`;

  const data = await fetchJson(url, { timeoutMs: 12000 });
  const products = Array.isArray(data?.products) ? data.products : [];
  const results = [];

  for (const p of products) {
    const normalized = normalizeShopifyProduct(store, p, category, {
      inStockOnly,
      includeOutOfStockMarkers
    });
    if (normalized) results.push(normalized);
  }
  return results;
}

/**
 * Descarga todas las colecciones configuradas para una tienda Shopify (ofertas y catálogo).
 */
export async function fetchShopifyCatalog(store, options = {}) {
  const { quick = false } = options;
  const allCols = Array.isArray(store.collections) ? store.collections : [];
  const cols = quick ? allCols.slice(0, 2) : allCols;
  if (!cols.length) return [];

  const byId = new Map();
  await runWithConcurrency(cols, 3, async (col) => {
    try {
      const items = await fetchShopifyCollection(store, col.handle, {
        limit: quick ? Math.min(40, col.limit || 60) : col.limit || 80,
        category: col.category || 'relojes',
        inStockOnly: true,
        includeOutOfStockMarkers: true
      });
      for (const item of items) {
        const prev = byId.get(item.id);
        // Prefer in-stock over out-of-stock marker, or lower price
        if (!prev || (prev._outOfStockMarker && !item._outOfStockMarker) || (!item._outOfStockMarker && item.price < prev.price)) {
          byId.set(item.id, item);
        }
      }
    } catch {
      // Continue with remaining collections if one fails
    }
  });

  return [...byId.values()];
}

/**
 * Búsqueda predictiva en vivo para tiendas Shopify (/search/suggest.json).
 */
export async function searchShopifyStore(store, query, limit = 10, category = 'relojes', options = {}) {
  const encoded = encodeURIComponent(query);
  const safeLimit = Math.min(10, Math.max(1, Number(limit) || 10));
  const url = `${store.baseUrl}/search/suggest.json?q=${encoded}&resources[type]=product&resources[limit]=${safeLimit}&resources[options][unavailable_products]=hide`;

  const data = await fetchJson(url, { timeoutMs: 10000 });
  const raw = data?.resources?.results?.products || [];
  const results = [];

  for (const p of raw) {
    if (!p?.title) continue;
    const title = String(p.title).replace(/\s+/g, ' ').trim();
    if (category === 'relojes' && NON_WATCH_SHOPIFY_RE.test(`${title} ${p.type || ''}`)) continue;
    const price = parsePriceNumber(p.price);
    if (!price || price <= 0) continue;
    if (options.minPrice && price < Number(options.minPrice)) continue;
    if (options.maxPrice && price > Number(options.maxPrice)) continue;

    const rawCompare = parsePriceNumber(p.compare_at_price_max || p.compare_at_price_min || p.compare_at_price);
    const listPrice = rawCompare && rawCompare > price ? rawCompare : price;
    const cleanPath = String(p.url || '').split('?')[0];
    const fullUrl = cleanPath.startsWith('http') ? cleanPath : `${store.baseUrl}${cleanPath}`;
    const sku = String(p.id || p.handle || '').trim();
    const inStock = p.available !== false;
    if (!inStock) continue;

    results.push({
      id: makeProductId(store.id, sku || title),
      storeId: store.id,
      storeName: store.name,
      sku,
      title,
      brand: normalizeVendor(p.vendor, store.name),
      category,
      url: fullUrl,
      image: p.image || p.featured_image?.url || null,
      price,
      listPrice,
      cardPrice: null,
      cardName: null,
      originalCurrency: store.currency || 'PEN',
      originalPrice: price,
      inStock
    });
  }

  return results;
}

/**
 * Obtiene un producto exacto de Shopify a partir de su URL (/products/<handle>.json).
 */
export async function fetchShopifyProductByUrl(store, productUrl) {
  const parsed = new URL(productUrl);
  const match = parsed.pathname.match(/\/products\/([^/?#]+)/i);
  if (!match) return null;

  const handle = match[1].replace(/\.json$/i, '');
  const jsonUrl = `${store.baseUrl}/products/${encodeURIComponent(handle)}.json`;
  const data = await fetchJson(jsonUrl, { timeoutMs: 10000 });
  if (!data?.product) return null;

  return normalizeShopifyProduct(store, data.product, 'relojes', {
    inStockOnly: false,
    includeOutOfStockMarkers: false
  });
}
