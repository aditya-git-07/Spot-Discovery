import {
  OVERPASS_FALLBACK_RADIUS_METERS,
  OVERPASS_FETCH_RADIUS_METERS,
  classifyOsmStation,
  deduplicateStations,
  haversineDistanceEstimator,
  type DistanceEstimator,
  type RawStationCandidate,
} from '../utils/transit.ts';

interface OverpassMirror {
  url: string;
  method: 'POST' | 'GET';
}

/**
 * Prioritized free OpenStreetMap Overpass mirrors (₹0 API cost).
 * Ordered by live reliability and response latency.
 */
const OVERPASS_ENDPOINTS: readonly OverpassMirror[] = [
  { url: 'https://overpass.openstreetmap.fr/api/interpreter', method: 'POST' },
  { url: 'https://overpass.private.coffee/api/interpreter', method: 'GET' },
  { url: 'https://overpass-api.de/api/interpreter', method: 'POST' },
];

const REQUEST_TIMEOUT_MS = 6500;
const MIN_REQUEST_GAP_MS = 350;
const NEARBY_CACHE_TTL_MS = 10 * 60 * 1000;
const NEARBY_CACHE_MAX_ENTRIES = 200;
const USER_AGENT = 'SpotDiscoverySRMKTR/1.0 (student-first campus discovery platform)';

interface OverpassElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

interface OverpassResponse {
  elements?: OverpassElement[];
}

export interface OverpassFallbackResult {
  candidates: RawStationCandidate[];
  radiusMeters: number;
  fallbackUsed: boolean;
}

interface CacheEntry {
  expiresAt: number;
  result: OverpassFallbackResult;
}

let lastOutboundAt = 0;
const nearbyCache = new Map<string, CacheEntry>();

function buildCacheKey(lat: number, lng: number, radiusMeters: number): string {
  // Round to ~110 m grid so tiny pin tweaks reuse the cached OSM lookup cleanly
  return `${lat.toFixed(3)},${lng.toFixed(3)}:${radiusMeters}`;
}

function pruneCacheIfNeeded(): void {
  if (nearbyCache.size <= NEARBY_CACHE_MAX_ENTRIES) return;
  const now = Date.now();
  for (const [key, entry] of nearbyCache) {
    if (entry.expiresAt <= now) {
      nearbyCache.delete(key);
    }
  }
  if (nearbyCache.size > NEARBY_CACHE_MAX_ENTRIES) {
    const oldestKey = nearbyCache.keys().next().value;
    if (oldestKey) nearbyCache.delete(oldestKey);
  }
}

async function waitForRateLimitSlot(): Promise<void> {
  const now = Date.now();
  const elapsed = now - lastOutboundAt;
  if (elapsed < MIN_REQUEST_GAP_MS) {
    await new Promise((resolve) => setTimeout(resolve, MIN_REQUEST_GAP_MS - elapsed));
  }
  lastOutboundAt = Date.now();
}

function buildOverpassQuery(lat: number, lng: number, radiusMeters: number): string {
  const latDelta = radiusMeters / 111_320;
  const lngDelta = radiusMeters / (111_320 * Math.max(Math.cos((lat * Math.PI) / 180), 0.1));
  const south = (lat - latDelta).toFixed(5);
  const west = (lng - lngDelta).toFixed(5);
  const north = (lat + latDelta).toFixed(5);
  const east = (lng + lngDelta).toFixed(5);
  const bbox = `${south},${west},${north},${east}`;
  return `[out:json][timeout:6];(nwr["railway"~"^(station|halt)$"](${bbox});nwr["station"="subway"](${bbox});nwr["station"="light_rail"](${bbox}););out center tags;`;
}

function extractCoordinates(el: OverpassElement): { lat: number; lng: number } | null {
  if (typeof el.lat === 'number' && typeof el.lon === 'number') {
    return { lat: el.lat, lng: el.lon };
  }
  if (el.center && typeof el.center.lat === 'number' && typeof el.center.lon === 'number') {
    return { lat: el.center.lat, lng: el.center.lon };
  }
  return null;
}

function pickLocality(tags: Record<string, string>): string | null {
  const raw = tags['addr:suburb'] ?? tags['addr:city'] ?? tags['addr:district'] ?? tags.is_in ?? '';
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed.slice(0, 80) : null;
}

function sanitizeTags(tags: Record<string, string>): Record<string, string> {
  const keepKeys = ['name', 'name:en', 'railway', 'station', 'subway', 'public_transport', 'operator', 'network'];
  const cleaned: Record<string, string> = {};
  for (const key of keepKeys) {
    const val = tags[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      cleaned[key] = val.trim().slice(0, 120);
    }
  }
  return cleaned;
}

async function queryEndpoint(mirror: OverpassMirror, query: string): Promise<OverpassResponse> {
  await waitForRateLimitSlot();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response =
      mirror.method === 'GET'
        ? await fetch(`${mirror.url}?data=${encodeURIComponent(query)}`, {
            method: 'GET',
            headers: {
              Accept: 'application/json',
              'User-Agent': USER_AGENT,
            },
            signal: controller.signal,
          })
        : await fetch(mirror.url, {
            method: 'POST',
            headers: {
              Accept: 'application/json',
              'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
              'User-Agent': USER_AGENT,
            },
            body: `data=${encodeURIComponent(query)}`,
            signal: controller.signal,
          });

    if (!response.ok) {
      throw new Error(`Overpass returned HTTP ${response.status}`);
    }

    const contentType = response.headers.get('content-type') ?? '';
    const text = await response.text();
    if (!contentType.includes('json') && !text.trimStart().startsWith('{')) {
      throw new Error('Overpass returned non-JSON error response');
    }

    return JSON.parse(text) as OverpassResponse;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetches nearby metro, light rail, local/suburban train, and railway stations from OpenStreetMap Overpass API.
 * Enforces fast mirror failover (6.5 s per mirror), zero-key public endpoints, and strict deduplication.
 * Never fabricates stations on failure.
 */
export async function fetchNearbyStationsFromOverpass(
  lat: number,
  lng: number,
  radiusMeters = OVERPASS_FETCH_RADIUS_METERS,
  estimator: DistanceEstimator = haversineDistanceEstimator,
): Promise<RawStationCandidate[]> {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    throw new Error('Invalid spot coordinates for transit lookup.');
  }

  const safeRadius = Math.min(Math.max(Math.round(radiusMeters), 500), OVERPASS_FALLBACK_RADIUS_METERS);
  const query = buildOverpassQuery(lat, lng, safeRadius);
  let lastError: unknown = null;

  for (const mirror of OVERPASS_ENDPOINTS) {
    try {
      const payload = await queryEndpoint(mirror, query);
      const elements = Array.isArray(payload.elements) ? payload.elements : [];

      const candidates: RawStationCandidate[] = [];
      for (const el of elements) {
        const coords = extractCoordinates(el);
        const tags = el.tags ?? {};
        if (!coords) continue;

        const stationType = classifyOsmStation(tags);
        if (!stationType) continue;

        const name = (tags.name ?? tags['name:en'] ?? '').trim();
        if (!name) continue;

        const estimate = await estimator.estimate(lat, lng, coords.lat, coords.lng);
        if (estimate.distanceMeters > safeRadius) continue;
        candidates.push({
          osmId: `${el.type}/${el.id}`,
          name: name.slice(0, 120),
          stationType,
          lat: coords.lat,
          lng: coords.lng,
          locality: pickLocality(tags),
          operator: tags.operator?.trim().slice(0, 80) || null,
          network: tags.network?.trim().slice(0, 80) || null,
          rawTags: sanitizeTags(tags),
          distanceMeters: estimate.distanceMeters,
        });
      }

      return deduplicateStations(candidates);
    } catch (error) {
      lastError = error;
      const msg = error instanceof Error ? error.message : String(error);
      console.warn(`[overpass] ${mirror.url} (${mirror.method}) failed:`, msg);
    }
  }

  throw new Error('Could not reach OpenStreetMap Overpass right now.', { cause: lastError });
}

/**
 * Queries nearby stations at `primaryRadius` (default 3.5 km) and automatically expands to
 * `fallbackRadius` (default 5 km) when 0 stations are found. Uses a lightweight 10-minute in-memory cache.
 */
export async function fetchNearbyStationsWithFallback(
  lat: number,
  lng: number,
  primaryRadius = OVERPASS_FETCH_RADIUS_METERS,
  fallbackRadius = OVERPASS_FALLBACK_RADIUS_METERS,
  options?: { bypassCache?: boolean; estimator?: DistanceEstimator },
): Promise<OverpassFallbackResult> {
  const safePrimary = Math.min(Math.max(Math.round(primaryRadius), 500), OVERPASS_FALLBACK_RADIUS_METERS);
  const safeFallback = Math.min(
    Math.max(Math.round(fallbackRadius), safePrimary),
    OVERPASS_FALLBACK_RADIUS_METERS,
  );
  const cacheKey = buildCacheKey(lat, lng, safePrimary);

  if (!options?.bypassCache) {
    const cached = nearbyCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.result;
    }
  }

  const primaryCandidates = await fetchNearbyStationsFromOverpass(
    lat,
    lng,
    safePrimary,
    options?.estimator,
  );

  let result: OverpassFallbackResult = {
    candidates: primaryCandidates,
    radiusMeters: safePrimary,
    fallbackUsed: false,
  };

  if (primaryCandidates.length === 0 && safeFallback > safePrimary) {
    const expandedCandidates = await fetchNearbyStationsFromOverpass(
      lat,
      lng,
      safeFallback,
      options?.estimator,
    );
    if (expandedCandidates.length > 0) {
      result = {
        candidates: expandedCandidates,
        radiusMeters: safeFallback,
        fallbackUsed: true,
      };
    }
  }

  nearbyCache.set(cacheKey, {
    expiresAt: Date.now() + NEARBY_CACHE_TTL_MS,
    result,
  });
  pruneCacheIfNeeded();

  return result;
}
