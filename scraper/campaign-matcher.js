/**
 * Motor puro (sin dependencias externas) para detectar temporadas y campañas
 * comerciales activas en tiendas peruanas, filtrando enlaces SEO permanentes,
 * banners archivados de VTEX y campañas fuera de temporada calendario.
 */

export const CAMPAIGN_DEFS = [
  {
    id: 'black_friday',
    label: 'Black Friday',
    emoji: '🔥',
    priority: 100,
    re: /black[\s\-_]*friday/i,
    season: (m, d) => m === 11 || (m === 12 && d <= 3)
  },
  {
    id: 'black_week',
    label: 'Black Week',
    emoji: '🔥',
    priority: 95,
    re: /black[\s\-_]*week/i,
    season: (m, d) => m === 11 || (m === 12 && d <= 3)
  },
  {
    id: 'black_days',
    label: 'Black Days',
    emoji: '🔥',
    priority: 90,
    re: /black[\s\-_]*(?:days?|sale|deals?|november|noviembre|fest|semana)/i,
    season: (m, d) => m === 11 || (m === 12 && d <= 3)
  },
  {
    id: 'cyber_monday',
    label: 'Cyber Monday',
    emoji: '⚡',
    priority: 89,
    re: /cyber[\s\-_]*monday/i,
    season: (m, d) => (m === 11 && d >= 20) || (m === 12 && d <= 5)
  },
  {
    id: 'navidad',
    label: 'Navidad',
    emoji: '🎄',
    priority: 92,
    re: /\bnavidad\b|navide[ñn][oa]s?|regalos?\s+(?:de\s+navidad|navide[ñn]|amigo\s+secreto)|amigo[\s\-_]*secreto/i,
    season: (m, d) => (m === 11 && d >= 15) || (m === 12 && d <= 26)
  },
  {
    id: 'cyber_wow',
    label: 'Cyber Wow',
    emoji: '⚡',
    priority: 88,
    re: /cyber[\s\-_]*wow/i,
    // Cyber Wow (IAB Perú) no se realiza durante la campaña navideña (dic 5-31)
    season: (m, d) => !(m === 12 && d >= 5),
    strictVisible: true
  },
  {
    id: 'cyber_days',
    label: 'Cyber Days',
    emoji: '⚡',
    priority: 86,
    re: /cyber[\s\-_]*days?/i,
    season: (m, d) => !(m === 12 && d >= 5),
    strictVisible: true
  },
  {
    id: 'cool_days',
    label: 'Cool Days',
    emoji: '⚡',
    priority: 82,
    re: /\bcool[\s\-_]*days?\b/i,
    strictVisible: true
  },
  {
    id: 'dia_madre',
    label: 'Día de la Madre',
    emoji: '💐',
    priority: 80,
    re: /d[ií]a\s+de\s+la\s+madre/i,
    season: (m, d) => (m === 4 && d >= 15) || (m === 5 && d <= 16)
  },
  {
    id: 'dia_padre',
    label: 'Día del Padre',
    emoji: '🎁',
    priority: 78,
    re: /d[ií]a\s+del\s+padre/i,
    season: (m, d) => (m === 5 && d >= 25) || (m === 6 && d <= 24)
  },
  {
    id: 'fiestas_patrias',
    label: 'Fiestas Patrias',
    emoji: '🇵🇪',
    priority: 78,
    re: /fiestas?\s+patrias?/i,
    season: (m, d) => m === 7 || (m === 8 && d <= 4)
  },
  {
    id: 'cierra_puertas',
    label: 'Cierra Puertas',
    emoji: '🏷️',
    priority: 74,
    re: /cierra[\s\-_]*puertas/i,
    strictVisible: true
  },
  {
    id: 'aniversario',
    label: 'Aniversario',
    emoji: '🎉',
    priority: 66,
    re: /\baniversario\b/i,
    strictVisible: true
  },
  {
    id: 'liquidacion',
    label: 'Liquidación',
    emoji: '🏷️',
    priority: 55,
    re: /liquidaci[oó]n|remate\s+final|sale\s+de\s+temporada/i,
    strictVisible: true
  }
];

const EVERGREEN_SEO_RE =
  /(?:cyber[\s\-_]*(?:wow|days?).{0,35}black[\s\-_]*friday|black[\s\-_]*friday.{0,35}cyber[\s\-_]*(?:wow|days?))/i;

const VTEX_NOISE_RE =
  /store\.custom#|manual-de-las-buenas-ideas|header-cyber-wow-logo|countdown-band-logo|logo\s+cyber\s*wow|vtex\.store@|\bfooter\b/i;

// Matches stale campaign banner filenames like "CYBERWOW-WONG-13-10.jpg" or "cierra-puertas_270624.png"
const STALE_ASSET_URL_RE = /\.(?:jpe?g|png|webp|svg|gif)(?:\?|$)/i;

export function getLimaMonthDay(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Lima',
    month: 'numeric',
    day: 'numeric'
  }).formatToParts(now);
  const month = Number(parts.find((p) => p.type === 'month')?.value || 1);
  const day = Number(parts.find((p) => p.type === 'day')?.value || 1);
  return { month, day };
}

export function isCampaignInSeason(def, now = new Date()) {
  if (!def || typeof def.season !== 'function') return true;
  const { month, day } = getLimaMonthDay(now);
  return Boolean(def.season(month, day));
}

export function isEvergreenSeoSnippet(text) {
  return EVERGREEN_SEO_RE.test(String(text || ''));
}

export function isNoisyCampaignSnippet(text) {
  const s = String(text || '').trim();
  if (!s) return true;
  if (VTEX_NOISE_RE.test(s)) return true;
  if (STALE_ASSET_URL_RE.test(s)) return true;
  return false;
}

/**
 * Extrae señales limpias directamente desde HTML sin requerir DOM parser externo.
 */
export function extractCampaignSignalsFromHtml(html = '') {
  const raw = String(html || '');
  const title = (raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '')
    .replace(/\s+/g, ' ')
    .trim();
  const descMatch =
    raw.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i) ||
    raw.match(/<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["']/i);
  const desc = (descMatch?.[1] || '').replace(/\s+/g, ' ').trim();

  // Strip scripts, styles, SVGs and footers to inspect only visible page markup
  const visibleHtml = raw
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<footer[\s\S]*?<\/footer>/gi, ' ');

  const headings = [];
  for (const m of visibleHtml.matchAll(/<h[12][^>]*>([\s\S]*?)<\/h[12]>/gi)) {
    const t = m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (t.length >= 4 && t.length <= 140) headings.push(t);
    if (headings.length >= 20) break;
  }

  const imgAlts = [];
  for (const m of visibleHtml.matchAll(/<img\b[^>]*\b(?:alt|title)=["']([^"']{4,140})["'][^>]*>/gi)) {
    const t = m[1].replace(/\s+/g, ' ').trim();
    if (t) imgAlts.push(t);
    if (imgAlts.length >= 50) break;
  }

  const navTexts = [];
  const headerNavBlocks = [
    ...visibleHtml.matchAll(/<(?:header|nav)\b[^>]*>([\s\S]*?)<\/(?:header|nav)>/gi)
  ];
  for (const block of headerNavBlocks) {
    for (const a of block[1].matchAll(/<a\b[^>]*href=["']([^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
      const href = a[1].trim();
      const label = a[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      if (label || href) navTexts.push(`${label} ${href}`.trim());
      if (navTexts.length >= 80) break;
    }
    if (navTexts.length >= 80) break;
  }

  // Only inspect human-readable text fields in embedded JSON (never raw image filenames or route IDs)
  const bannerJson = [];
  const anyCampaignRe =
    /black[\s\-_]*(?:friday|week|days?|sale|nov|fest)|cyber[\s\-_]*(?:wow|days?|monday)|\bnavidad\b|navide[ñn]|amigo[\s\-_]*secreto|cool[\s\-_]*days?|cierra[\s\-_]*puertas|d[ií]a\s+de\s+la\s+madre|d[ií]a\s+del\s+padre|fiestas?\s+patrias?|\baniversario\b|liquidaci[oó]n|remate\s+final/i;
  const jsonTextRe =
    /"(?:alt|headline|label|tagTitle|__editorItemTitle|description|title|gotoUrl|name|text)"\s*:\s*"([^"\\]{4,160})"/gi;
  for (const m of raw.matchAll(jsonTextRe)) {
    const val = m[1].replace(/\\u002F/gi, '/').trim();
    if (!anyCampaignRe.test(val)) continue;
    if (!isNoisyCampaignSnippet(val) && !isEvergreenSeoSnippet(val)) {
      bannerJson.push(val);
    }
    if (bannerJson.length >= 60) break;
  }

  return { title, desc, headings, imgAlts, navTexts, bannerJson };
}

/**
 * Puntúa las campañas activas en temporada usando señales ponderadas de la portada.
 * Devuelve la campaña principal + etiquetas secundarias reales y % promocional anunciado.
 */
export function matchActiveCampaigns(signals = {}, now = new Date()) {
  const {
    title = '',
    desc = '',
    headings = [],
    imgAlts = [],
    navTexts = [],
    bannerJson = [],
    prePaths = []
  } = signals;

  const cleanDesc = isEvergreenSeoSnippet(desc) ? '' : desc;
  const cleanHeadings = headings.filter((h) => !isEvergreenSeoSnippet(h) && !isNoisyCampaignSnippet(h));
  const cleanImgAlts = imgAlts.filter((a) => !isEvergreenSeoSnippet(a) && !isNoisyCampaignSnippet(a));
  const cleanNavTexts = navTexts.filter((n) => !isEvergreenSeoSnippet(n) && !isNoisyCampaignSnippet(n));
  const cleanBannerJson = bannerJson.filter((b) => !isEvergreenSeoSnippet(b) && !isNoisyCampaignSnippet(b));

  const scored = [];

  for (const def of CAMPAIGN_DEFS) {
    if (!isCampaignInSeason(def, now)) continue;

    let visibleScore = 0;
    let jsonScore = 0;

    if (prePaths.some((p) => def.re.test(p))) visibleScore += 6;
    if (title && !isEvergreenSeoSnippet(title) && def.re.test(title)) visibleScore += 5;
    if (cleanDesc && def.re.test(cleanDesc)) visibleScore += 3;

    const hHits = cleanHeadings.filter((h) => def.re.test(h)).length;
    if (hHits > 0) visibleScore += Math.min(6, hHits * 4);

    const imgHits = cleanImgAlts.filter((a) => def.re.test(a)).length;
    if (imgHits > 0) visibleScore += Math.min(6, imgHits * 3);

    const navHits = cleanNavTexts.filter((n) => def.re.test(n)).length;
    if (navHits > 0) visibleScore += Math.min(4, navHits * 2);

    const jsonHits = cleanBannerJson.filter((b) => def.re.test(b)).length;
    if (jsonHits > 0) jsonScore += Math.min(4, jsonHits * 2);

    // Strict campaigns (Cyber Wow, Cierra Puertas, Liquidación, Aniversario, Cool Days)
    // require real visible evidence on the homepage — never only hidden CMS JSON!
    if (def.strictVisible && visibleScore < 3) continue;

    const totalScore = visibleScore + jsonScore;
    if (totalScore < 2) continue;

    scored.push({ def, visibleScore, totalScore });
  }

  if (!scored.length) {
    return { primary: null, tags: [], maxPromoPct: null };
  }

  // Sort by strong visible prominence first, then seasonal priority
  scored.sort((a, b) => {
    const effA = a.totalScore * 12 + a.def.priority;
    const effB = b.totalScore * 12 + b.def.priority;
    return effB - effA;
  });

  const primary = scored[0].def;
  const tags = scored.slice(0, 2).map((s) => s.def.label);

  const promoCorpus = [title, cleanDesc, ...cleanHeadings, ...cleanImgAlts, ...cleanNavTexts].join(' | ');
  const pctMatches = [...promoCorpus.matchAll(/(?:hasta|up to)\s*(\d{2})\s*%/gi)]
    .map((m) => Number(m[1]))
    .filter((n) => n >= 20 && n <= 85);
  const maxPromoPct = pctMatches.length ? Math.max(...pctMatches) : null;

  return { primary, tags, maxPromoPct };
}
