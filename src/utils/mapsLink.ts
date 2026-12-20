export interface ParsedCoordinates {
  lat: number;
  lng: number;
  source: 'geo' | 'place_pin' | 'viewport' | 'query_param' | 'raw_coords' | 'html_embed' | 'staticmap_meta';
}

const GOOGLE_MAPS_DIRECT_HOSTS = new Set([
  'maps.google.com',
  'maps.google.co.in',
  'maps.google.co.uk',
  'google.com',
  'www.google.com',
  'google.co.in',
  'www.google.co.in',
  'google.co.uk',
  'www.google.co.uk',
]);

const GOOGLE_MAPS_SHORT_HOSTS = new Set(['maps.app.goo.gl', 'goo.gl']);

export function isValidLatLng(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

function roundCoord(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function buildCoords(
  latRaw: string,
  lngRaw: string,
  source: ParsedCoordinates['source'],
): ParsedCoordinates | null {
  const lat = Number(latRaw);
  const lng = Number(lngRaw);
  if (!isValidLatLng(lat, lng)) return null;
  if (lat === 0 && lng === 0) return null;
  return { lat: roundCoord(lat), lng: roundCoord(lng), source };
}

/**
 * Removes mobile share/tracking query params like g_st (?g_st=ac, ?g_st=ic, ?g_st=wa, etc.)
 * before expanding or parsing a Google Maps URL.
 */
export function sanitizeGoogleMapsUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed || /^geo:/i.test(trimmed)) return trimmed;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return trimmed;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return trimmed;
  parsed.searchParams.delete('g_st');
  return parsed.toString();
}

/**
 * Checks if a hostname is a strict allowlisted Google Maps host (prevents SSRF).
 */
export function isAllowedGoogleMapsUrl(rawUrl: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return false;
  }

  const host = parsed.hostname.toLowerCase();
  if (host === 'maps.app.goo.gl') return true;
  if (host === 'goo.gl') return parsed.pathname.startsWith('/maps');
  if (!GOOGLE_MAPS_DIRECT_HOSTS.has(host)) return false;

  // For main google.* domains, require /maps path to prevent arbitrary redirects
  if (!host.startsWith('maps.')) {
    return parsed.pathname.startsWith('/maps');
  }
  return true;
}

export function isShortGoogleMapsUrl(rawUrl: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  const host = parsed.hostname.toLowerCase();
  if (!GOOGLE_MAPS_SHORT_HOSTS.has(host)) return false;
  return host === 'maps.app.goo.gl' || parsed.pathname.startsWith('/maps');
}

function unescapeHtmlAndJson(text: string): string {
  return text
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#x27;/gi, "'")
    .replace(/\\u0026/gi, '&')
    .replace(/\\u003d/gi, '=')
    .replace(/\\u002f/gi, '/')
    .replace(/\\x26/gi, '&')
    .replace(/\\x3d/gi, '=');
}

/**
 * Extracts exact latitude/longitude from Google Maps URLs, `geo:` URIs, or raw coordinate pairs.
 * Prioritizes exact place pin (`!3d..!4d..`) over viewport center (`@lat,lng`).
 */
export function extractCoordsFromMapsInput(rawInput: string): ParsedCoordinates | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  // 1. Direct raw coordinate pair fallback: "12.97188, 80.17497"
  const rawPair = trimmed.match(/^(-?\d{1,3}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (rawPair) {
    return buildCoords(rawPair[1], rawPair[2], 'raw_coords');
  }

  // 2. geo: URI (e.g. geo:12.8060,80.1163?q=12.8060,80.1163)
  if (/^geo:/i.test(trimmed)) {
    const geoMatch = trimmed.match(/^geo:(-?\d{1,3}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)/i);
    if (geoMatch) {
      return buildCoords(geoMatch[1], geoMatch[2], 'geo');
    }
    return null;
  }

  const sanitized = sanitizeGoogleMapsUrl(trimmed);
  let decoded: string;
  try {
    decoded = decodeURIComponent(sanitized);
  } catch {
    decoded = sanitized;
  }

  // Validate URL structure before parsing Google Maps coordinate formats
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(sanitized);
  } catch {
    return null;
  }
  if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
    return null;
  }

  // 3. Exact place pin embedded in Google Maps protobuf URL segment: !3d<lat>!4d<lng>
  // Use the last match when multiple waypoints/entities are present.
  const pinMatches = [...decoded.matchAll(/!3d(-?\d{1,3}(?:\.\d+)?)!4d(-?\d{1,3}(?:\.\d+)?)/g)];
  if (pinMatches.length > 0) {
    const last = pinMatches[pinMatches.length - 1];
    const coords = buildCoords(last[1], last[2], 'place_pin');
    if (coords) return coords;
  }

  // 4. Query parameters: ?q=lat,lng, ?ll=lat,lng, ?center=lat,lng, ?query=lat,lng, ?destination=lat,lng
  const coordParams = ['q', 'll', 'center', 'query', 'destination', 'sll'];
  for (const key of coordParams) {
    const val = parsedUrl.searchParams.get(key);
    if (!val) continue;
    const match = val.trim().match(/^(-?\d{1,3}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)/);
    if (match) {
      const coords = buildCoords(match[1], match[2], 'query_param');
      if (coords) return coords;
    }
  }

  // 5. /search/<lat>,<lng> path format
  const searchPathMatch = decoded.match(
    /\/maps\/search\/(-?\d{1,3}(?:\.\d+)?)\s*,\s*\+?(-?\d{1,3}(?:\.\d+)?)/,
  );
  if (searchPathMatch) {
    const coords = buildCoords(searchPathMatch[1], searchPathMatch[2], 'query_param');
    if (coords) return coords;
  }

  // 6. Viewport center fallback: @<lat>,<lng>
  const atMatch = decoded.match(/@(-?\d{1,3}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)/);
  if (atMatch) {
    return buildCoords(atMatch[1], atMatch[2], 'viewport');
  }

  return null;
}

/**
 * Extracts Google Maps' embedded `/maps/preview/place?...` data path from an HTML shell.
 * Mobile share URLs redirect to `/maps/place/<name>/data=!4m2!3m1!1s<cid>` without coords in
 * the URL or initial staticmap meta tag; fetching this preview endpoint yields the exact pin.
 */
export function extractPreviewPlacePathFromHtml(html: string): string | null {
  if (!html) return null;
  // Allow JSON-escaped separators like \u0026, \u003d, \u002f, \x26, \x3d without truncating mid-URL.
  const matches = [
    ...html.matchAll(/\/maps\/preview\/place\?(?:\\(?:u0026|u003d|u002f|x26|x3d)|[^"'\\\s<>])+/gi),
  ];
  if (matches.length === 0) return null;

  const parsedCandidates: { url: URL; hasSig: boolean }[] = [];
  for (const m of matches) {
    const unescaped = unescapeHtmlAndJson(m[0]);
    if (!unescaped.startsWith('/maps/preview/place?')) continue;
    try {
      const parsed = new URL(`https://www.google.com${unescaped}`);
      // Reject truncated URLs (e.g. only ?authuser=0) that lack the place protobuf parameter.
      if (!parsed.searchParams.has('pb')) continue;
      parsedCandidates.push({ url: parsed, hasSig: parsed.searchParams.has('sig') });
    } catch {
      continue;
    }
  }

  if (parsedCandidates.length === 0) return null;

  // Prefer an unsigned preview URL (signed URLs sometimes return an opaque
  // `application/octet-stream` binary payload instead of JSON) and strip `sig` as a safeguard.
  const preferred = parsedCandidates.find((c) => !c.hasSig) ?? parsedCandidates[0];
  preferred.url.searchParams.delete('sig');
  return `${preferred.url.pathname}${preferred.url.search}`;
}

/**
 * Extracts coordinates from a Google Maps HTML page or `/maps/preview/place` JSON body.
 * Prefers exact place pin patterns (`!3d!4d`, `[null,null,lat,lng]`, JSON `"lat"/"lng"`)
 * over `staticmap` meta tags (which can default to the server IP location when unpinned).
 */
export function extractCoordsFromMapsHtml(
  html: string,
  options: { allowStaticMapCenterFallback?: boolean; allowNullPairFallback?: boolean } = {},
): ParsedCoordinates | null {
  if (!html) return null;
  const allowStaticMapCenterFallback = options.allowStaticMapCenterFallback ?? true;
  const allowNullPairFallback = options.allowNullPairFallback ?? true;
  const unescaped = unescapeHtmlAndJson(html);

  // 1. Exact protobuf place pins in HTML/scripts: !3d<lat>!4d<lng>
  const pinMatches = [...unescaped.matchAll(/!3d(-?\d{1,3}(?:\.\d{3,}))!4d(-?\d{1,3}(?:\.\d{3,}))/g)];
  if (pinMatches.length > 0) {
    const last = pinMatches[pinMatches.length - 1];
    const coords = buildCoords(last[1], last[2], 'place_pin');
    if (coords) return coords;
  }

  // 2. Embedded place array pairs used by preview/place & APP_INITIALIZATION_STATE: [null,null,<lat>,<lng>]
  if (allowNullPairFallback) {
    const nullPairMatch = unescaped.match(
      /\[null,null,(-?\d{1,3}\.\d{3,}),(-?\d{1,3}\.\d{3,})\]/,
    );
    if (nullPairMatch) {
      const coords = buildCoords(nullPairMatch[1], nullPairMatch[2], 'html_embed');
      if (coords) return coords;
    }
  }

  // 3. Embedded JSON objects: "lat":12.345,"lng":80.123 (or latitude/longitude)
  const jsonPairMatch = unescaped.match(
    /"(?:lat|latitude)"\s*:\s*(-?\d{1,3}\.\d{3,})\s*,\s*"(?:lng|lon|longitude)"\s*:\s*(-?\d{1,3}\.\d{3,})/i,
  );
  if (jsonPairMatch) {
    const coords = buildCoords(jsonPairMatch[1], jsonPairMatch[2], 'html_embed');
    if (coords) return coords;
  }

  // 4. <link rel="canonical" href="..."> or <meta http-equiv="refresh" content="...;url=...">
  const canonicalMatch = unescaped.match(
    /<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i,
  );
  if (canonicalMatch?.[1]) {
    const coords = extractCoordsFromMapsInput(canonicalMatch[1]);
    if (coords) return coords;
  }
  const canonicalAlt = unescaped.match(
    /<link[^>]+href=["']([^"']+)["'][^>]+rel=["']canonical["']/i,
  );
  if (canonicalAlt?.[1]) {
    const coords = extractCoordsFromMapsInput(canonicalAlt[1]);
    if (coords) return coords;
  }

  const refreshMatch = unescaped.match(
    /<meta[^>]+http-equiv=["']refresh["'][^>]+content=["'][^"']*url=([^"';\s]+)[^"']*["']/i,
  );
  if (refreshMatch?.[1]) {
    const coords = extractCoordsFromMapsInput(refreshMatch[1]);
    if (coords) return coords;
  }

  // 5. <meta property="og:image"> / <meta itemprop="image"> (markers=/ll= preferred over center=)
  const metaImageTags = [
    ...unescaped.matchAll(/<meta[^>]+(?:property=["']og:image["']|itemprop=["']image["'])[^>]*>/gi),
  ];
  for (const tagMatch of metaImageTags) {
    const contentMatch = tagMatch[0].match(/content=["']([^"']+)["']/i);
    if (!contentMatch?.[1]) continue;
    const rawContent = contentMatch[1];
    let decodedContent: string;
    try {
      decodedContent = decodeURIComponent(rawContent);
    } catch {
      decodedContent = rawContent;
    }

    const llMatch = decodedContent.match(/[?&]ll=(-?\d{1,3}\.\d+),(-?\d{1,3}\.\d+)/i);
    if (llMatch) {
      const coords = buildCoords(llMatch[1], llMatch[2], 'staticmap_meta');
      if (coords) return coords;
    }

    const markerMatch = decodedContent.match(/[?&]markers=[^&]*?(-?\d{1,3}\.\d+),(-?\d{1,3}\.\d+)/i);
    if (markerMatch) {
      const coords = buildCoords(markerMatch[1], markerMatch[2], 'staticmap_meta');
      if (coords) return coords;
    }

    if (allowStaticMapCenterFallback) {
      const centerMatch = decodedContent.match(/[?&]center=(-?\d{1,3}\.\d+),(-?\d{1,3}\.\d+)/i);
      if (centerMatch) {
        const coords = buildCoords(centerMatch[1], centerMatch[2], 'staticmap_meta');
        if (coords) return coords;
      }
    }
  }

  return null;
}
