import type {
  ProximityTier,
  StationType,
  TransitDistanceSource,
  TransitFilterValue,
} from '../types/spot.ts';
import { calculateDistanceMeters, estimateWalkMinutes } from './geo.ts';

/**
 * Configurable proximity thresholds (meters) for Public Transport Connectivity.
 * Distances above `accessible` (2 km) are hidden from Discovery Card badges by default.
 */
export const TRANSIT_THRESHOLDS_METERS = {
  veryClose: 500,
  nearby: 1000,
  accessible: 2000,
} as const;

/** Default query radius sent to Overpass (3.5 km). */
export const OVERPASS_FETCH_RADIUS_METERS = 3500;

/** Expanded fallback query radius when 0 stations are found within 3.5 km (5 km). */
export const OVERPASS_FALLBACK_RADIUS_METERS = 5000;

/** Default cache freshness window for cached transit stations per spot (30 days). */
export const TRANSIT_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export const STATION_TYPE_LABELS: Record<StationType, string> = {
  metro: 'Metro',
  suburban_train: 'Local Train',
  railway: 'Railway',
};

export const PROXIMITY_LABELS: Record<Exclude<ProximityTier, 'far'>, string> = {
  very_close: 'Very Close',
  nearby: 'Nearby',
  accessible: 'Accessible',
};

/**
 * Pluggable distance estimator contract.
 * MVP uses Haversine straight-line estimates; OSRM or Google Routes walking
 * distance providers can implement this interface later without changing UI code.
 */
export interface DistanceEstimateResult {
  distanceMeters: number;
  walkMinutesEst: number;
  source: TransitDistanceSource;
}

export interface DistanceEstimator {
  estimate(
    fromLat: number,
    fromLng: number,
    toLat: number,
    toLng: number,
  ): Promise<DistanceEstimateResult> | DistanceEstimateResult;
}

export const haversineDistanceEstimator: DistanceEstimator = {
  estimate(fromLat, fromLng, toLat, toLng) {
    const distanceMeters = calculateDistanceMeters(fromLat, fromLng, toLat, toLng);
    return {
      distanceMeters,
      walkMinutesEst: estimateWalkMinutes(distanceMeters),
      source: 'haversine_est',
    };
  },
};

export function getProximityTier(distanceMeters: number): ProximityTier {
  if (!Number.isFinite(distanceMeters) || distanceMeters < 0) return 'far';
  if (distanceMeters <= TRANSIT_THRESHOLDS_METERS.veryClose) return 'very_close';
  if (distanceMeters <= TRANSIT_THRESHOLDS_METERS.nearby) return 'nearby';
  if (distanceMeters <= TRANSIT_THRESHOLDS_METERS.accessible) return 'accessible';
  return 'far';
}

export function getProximityLabel(distanceMeters: number): string | null {
  const tier = getProximityTier(distanceMeters);
  return tier === 'far' ? null : PROXIMITY_LABELS[tier];
}

export function formatTransitDistance(distanceMeters: number): string {
  if (!Number.isFinite(distanceMeters) || distanceMeters < 0) return '—';
  if (distanceMeters < 1000) return `${Math.round(distanceMeters)} m`;
  return `${(distanceMeters / 1000).toFixed(1)} km`;
}

export function isWithinBadgeRange(distanceMeters: number): boolean {
  return (
    Number.isFinite(distanceMeters) &&
    distanceMeters >= 0 &&
    distanceMeters <= TRANSIT_THRESHOLDS_METERS.accessible
  );
}

/**
 * Classifies an OpenStreetMap element's tags into Spot Discovery's 3 transit types.
 * Returns null if the element is not a passenger metro/suburban/rail station.
 */
export function classifyOsmStation(tags: Record<string, string | undefined>): StationType | null {
  const name = (tags.name ?? tags['name:en'] ?? '').trim();
  if (!name) return null;

  const railway = (tags.railway ?? '').toLowerCase();
  const station = (tags.station ?? '').toLowerCase();
  const subway = (tags.subway ?? '').toLowerCase();
  const publicTransport = (tags.public_transport ?? '').toLowerCase();
  const network = (tags.network ?? '').toLowerCase();
  const operator = (tags.operator ?? '').toLowerCase();
  const combinedText = `${name.toLowerCase()} ${network} ${operator}`;

  // Ignore abandoned/disused/proposed/construction features
  if (
    railway === 'abandoned' ||
    railway === 'disused' ||
    railway === 'proposed' ||
    railway === 'construction'
  ) {
    return null;
  }

  // Must actually be a station/halt/subway node
  const isCandidate =
    railway === 'station' ||
    railway === 'halt' ||
    station === 'subway' ||
    station === 'light_rail' ||
    subway === 'yes' ||
    (publicTransport === 'station' && (railway !== '' || subway === 'yes'));

  if (!isCandidate) return null;

  // Metro detection (Chennai CMRL + general OSM subway/metro tags)
  if (
    station === 'subway' ||
    station === 'light_rail' ||
    subway === 'yes' ||
    /\bcmrl\b|\bchennai metro\b|\bmetro rail\b|\bmetro station\b|\bsubway\b/.test(combinedText)
  ) {
    return 'metro';
  }

  // Suburban / local commuter rail (Chennai Beach–Tambaram–Chengalpattu EMU, MRTS, etc.)
  if (
    railway === 'halt' ||
    station === 'suburban' ||
    /\bsuburban\b|\bemu\b|\bmrts\b|\blocal train\b|\bcommuter\b|\bpotheri\b|\bguduvancheri\b|\bkattankulathur\b|\bkattangulathur\b|\btambaram sanatorium\b|\burapakkam\b|\burappakkam\b|\bperungalattur\b|\bvandalur\b|\bparanur\b|\bsingaperumal\b|\bkilambakkam\b/.test(
      combinedText,
    )
  ) {
    return 'suburban_train';
  }

  return 'railway';
}

export interface RawStationCandidate {
  osmId: string;
  name: string;
  stationType: StationType;
  lat: number;
  lng: number;
  locality: string | null;
  operator: string | null;
  network: string | null;
  rawTags: Record<string, string>;
  distanceMeters: number;
}

function normalizeStationName(name: string): string {
  return name
    .toLowerCase()
    .replace(/\b(railway|metro|suburban|station|halt|junction|jn)\b/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function candidateRichness(c: RawStationCandidate): number {
  let score = 0;
  if (c.rawTags.railway === 'station') score += 4;
  else if (c.rawTags.railway === 'halt') score += 2;
  if (c.osmId.startsWith('node/')) score += 2;
  if (c.operator) score += 1;
  if (c.network) score += 1;
  if (c.locality) score += 1;
  return score;
}

/**
 * Deduplicates OSM transit stations:
 * 1) Exact `osm_id` deduplication.
 * 2) Merges duplicate node/way/stop pairs sharing the same normalized name & station type within 200 m,
 *    keeping the richest/closest record (preferring railway=station over platform stops).
 */
export function deduplicateStations(
  candidates: RawStationCandidate[],
  proximityMergeMeters = 200,
): RawStationCandidate[] {
  const byOsmId = new Map<string, RawStationCandidate>();
  for (const item of candidates) {
    const prev = byOsmId.get(item.osmId);
    if (!prev || item.distanceMeters < prev.distanceMeters) {
      byOsmId.set(item.osmId, item);
    }
  }

  const sorted = [...byOsmId.values()].sort((a, b) => {
    const richnessDiff = candidateRichness(b) - candidateRichness(a);
    // Only let richness override distance when stations are within 250 m of each other
    if (richnessDiff !== 0 && Math.abs(a.distanceMeters - b.distanceMeters) <= 250) {
      return richnessDiff;
    }
    return a.distanceMeters - b.distanceMeters;
  });

  const merged: RawStationCandidate[] = [];
  for (const candidate of sorted) {
    const normName = normalizeStationName(candidate.name);
    const duplicate = merged.find((existing) => {
      if (existing.stationType !== candidate.stationType) return false;
      const existingNorm = normalizeStationName(existing.name);
      if (!normName || normName !== existingNorm) return false;
      const gap = calculateDistanceMeters(
        existing.lat,
        existing.lng,
        candidate.lat,
        candidate.lng,
      );
      return gap <= proximityMergeMeters;
    });

    if (!duplicate) {
      merged.push(candidate);
    }
  }

  return merged.sort((a, b) => a.distanceMeters - b.distanceMeters);
}

const VALID_STATION_TYPES: ReadonlySet<StationType> = new Set([
  'metro',
  'suburban_train',
  'railway',
]);

export interface ParsedTransitQuery {
  /** True when the client supplied at least one transit token (even if unrecognized). */
  hasParam: boolean;
  /** True when `any` was requested (matches any station within 2 km). */
  any: boolean;
  /** Deduplicated valid station types requested. */
  types: StationType[];
  /** True when all supplied tokens were unrecognized (yields zero matches honestly). */
  isInvalidOnly: boolean;
}

/**
 * Parses `?transit=` query parameter strings or arrays safely:
 * - `undefined` / `''` -> no filter
 * - `'any'` -> any station type within 2 km
 * - `'metro'`, `'suburban_train,railway'` -> specific station types (OR semantics)
 * - Unrecognized-only tokens (e.g. `'ferry'`) -> `isInvalidOnly: true` (clean empty result)
 */
export function parseTransitQueryParam(raw: unknown): ParsedTransitQuery {
  const parts: string[] = [];
  if (typeof raw === 'string') {
    parts.push(...raw.split(','));
  } else if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === 'string') {
        parts.push(...item.split(','));
      }
    }
  }

  const normalized = parts.map((p) => p.trim().toLowerCase()).filter(Boolean);
  if (normalized.length === 0) {
    return { hasParam: false, any: false, types: [], isInvalidOnly: false };
  }

  let any = false;
  const types: StationType[] = [];
  let validCount = 0;

  for (const token of normalized) {
    if (token === 'any') {
      any = true;
      validCount += 1;
      continue;
    }
    if (VALID_STATION_TYPES.has(token as StationType)) {
      const stationType = token as StationType;
      if (!types.includes(stationType)) {
        types.push(stationType);
      }
      validCount += 1;
    }
  }

  if (validCount === 0) {
    return { hasParam: true, any: false, types: [], isInvalidOnly: true };
  }

  if (any) {
    return { hasParam: true, any: true, types: [], isInvalidOnly: false };
  }

  return { hasParam: true, any: false, types, isInvalidOnly: false };
}

export function serializeTransitQueryParam(transitTypes: TransitFilterValue[]): string | null {
  if (!transitTypes || transitTypes.length === 0) return null;
  if (transitTypes.includes('any')) return 'any';
  const valid = [...new Set(transitTypes.filter((t): t is StationType => VALID_STATION_TYPES.has(t as StationType)))];
  return valid.length > 0 ? valid.join(',') : null;
}

/**
 * Toggles a chip inside the Public Transport Access filter section:
 * - Selecting `'any'` sets `['any']` (or clears to `[]` if already active).
 * - Selecting a specific station type toggles it while clearing `'any'`.
 */
export function toggleTransitFilterValue(
  current: TransitFilterValue[],
  target: TransitFilterValue,
): TransitFilterValue[] {
  if (target === 'any') {
    return current.includes('any') ? [] : ['any'];
  }
  const withoutAny = current.filter((v): v is StationType => v !== 'any');
  if (withoutAny.includes(target)) {
    return withoutAny.filter((v) => v !== target);
  }
  return [...withoutAny, target];
}

/**
 * Checks whether a spot's cached station types within 2 km satisfy the active transit filter.
 * Multiple selected types match with OR semantics (spot near ANY selected type passes).
 */
export function matchesTransitFilter(
  spotTransitTypes: readonly StationType[] | undefined,
  filter: readonly TransitFilterValue[],
): boolean {
  if (!filter || filter.length === 0) return true;
  if (!spotTransitTypes || spotTransitTypes.length === 0) return false;
  if (filter.includes('any')) return spotTransitTypes.length > 0;
  return filter.some((wanted) => wanted !== 'any' && spotTransitTypes.includes(wanted));
}
