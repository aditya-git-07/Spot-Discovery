import { calculateDistanceMeters } from './geo.ts';

export const DUPLICATE_DISTANCE_THRESHOLD_METERS = 300;
export const DUPLICATE_NAME_SIMILARITY_THRESHOLD = 0.72;

const GENERIC_SPOT_SUFFIX_WORDS = new Set([
  'lake',
  'hill',
  'hills',
  'temple',
  'viewpoint',
  'view',
  'point',
  'cafe',
  'coffee',
  'beach',
  'park',
  'falls',
  'waterfall',
  'waterfalls',
  'fort',
  'spot',
  'hangout',
  'sunset',
  'sunrise',
  'peak',
  'ridge',
  'dam',
  'pond',
  'rock',
  'rocks',
  'cliff',
  'road',
  'street',
  'corner',
  'terrace',
  'tea',
  'shop',
  'stall',
  'mess',
  'food',
  'court',
  'nagar',
  'the',
  'at',
  'near',
  'of',
]);

/**
 * Lowercases, removes punctuation, and strips generic spot suffixes/filler words
 * so "Kondangi Hills Viewpoint" and "Kondangi Hill" compare accurately.
 */
export function normalizeSpotNameTokens(name: string): string[] {
  const cleaned = name
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return [];
  const rawTokens = cleaned.split(' ');
  const specific = rawTokens.filter((token) => token.length > 1 && !GENERIC_SPOT_SUFFIX_WORDS.has(token));
  // If stripping generics empties everything (e.g. "Tea Shop"), keep raw tokens so we don't match everything
  return specific.length > 0 ? specific : rawTokens.filter((t) => t.length > 1);
}

export function normalizeSpotName(name: string): string {
  return normalizeSpotNameTokens(name).join(' ');
}

function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j += 1) prev[j] = j;

  for (let i = 1; i <= a.length; i += 1) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j += 1) prev[j] = curr[j];
  }
  return prev[b.length];
}

/**
 * Returns 0..1 similarity score between two spot names, ignoring generic suffixes.
 */
export function computeNameSimilarity(nameA: string, nameB: string): number {
  const tokensA = normalizeSpotNameTokens(nameA);
  const tokensB = normalizeSpotNameTokens(nameB);
  if (tokensA.length === 0 || tokensB.length === 0) return 0;

  const normA = tokensA.join(' ');
  const normB = tokensB.join(' ');
  if (normA === normB) return 1;

  // Token Jaccard similarity
  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  let overlap = 0;
  for (const t of setA) {
    if (setB.has(t)) overlap += 1;
  }
  const union = new Set([...tokensA, ...tokensB]).size;
  const jaccard = union > 0 ? overlap / union : 0;

  // Normalized Levenshtein similarity (catches small typos like "Tirusulam" vs "Thirushulam")
  const maxLen = Math.max(normA.length, normB.length);
  const editSim = maxLen > 0 ? 1 - levenshteinDistance(normA, normB) / maxLen : 0;

  // Containment boost for exact multi-char core substring (e.g., "hidden lake tirusulam" vs "tirusulam")
  const shorter = normA.length <= normB.length ? normA : normB;
  const longer = normA.length <= normB.length ? normB : normA;
  const containment = shorter.length >= 5 && longer.includes(shorter) ? 0.85 : 0;

  return Math.max(jaccard, editSim, containment);
}

export interface DuplicateCandidate {
  id: string;
  name: string;
  slug: string;
  lat: number;
  lng: number;
  regionId?: string;
}

export interface DuplicateMatch<T extends DuplicateCandidate = DuplicateCandidate> {
  spot: T;
  distanceMeters: number;
  nameSimilarity: number;
  reason: 'distance' | 'name' | 'both';
}

export interface DuplicateCheckInput {
  name?: string;
  lat: number;
  lng: number;
  regionId?: string;
  excludeSpotId?: string;
}

/**
 * Stronger duplicate detector: flags existing spots within 300 m (Haversine)
 * OR with strong fuzzy name similarity within the same city/region.
 */
export function findPotentialDuplicates<T extends DuplicateCandidate>(
  candidate: DuplicateCheckInput,
  existingSpots: T[],
  options?: {
    distanceThresholdMeters?: number;
    nameSimilarityThreshold?: number;
  },
): DuplicateMatch<T>[] {
  const maxMeters = options?.distanceThresholdMeters ?? DUPLICATE_DISTANCE_THRESHOLD_METERS;
  const minSim = options?.nameSimilarityThreshold ?? DUPLICATE_NAME_SIMILARITY_THRESHOLD;
  const candidateName = candidate.name?.trim() ?? '';
  const hasCandidateCoords = Number.isFinite(candidate.lat) && Number.isFinite(candidate.lng);

  const matches: DuplicateMatch<T>[] = [];

  for (const spot of existingSpots) {
    if (candidate.excludeSpotId && spot.id === candidate.excludeSpotId) continue;

    const distanceMeters = hasCandidateCoords
      ? calculateDistanceMeters(candidate.lat, candidate.lng, spot.lat, spot.lng)
      : Number.POSITIVE_INFINITY;
    const isClose = distanceMeters <= maxMeters;

    const sameRegion =
      !candidate.regionId || !spot.regionId || candidate.regionId === spot.regionId;
    const nameSimilarity =
      candidateName.length >= 3 && sameRegion ? computeNameSimilarity(candidateName, spot.name) : 0;
    const isNameMatch = nameSimilarity >= minSim;

    if (!isClose && !isNameMatch) continue;

    matches.push({
      spot,
      distanceMeters: Number.isFinite(distanceMeters) ? distanceMeters : -1,
      nameSimilarity: Math.round(nameSimilarity * 100) / 100,
      reason: isClose && isNameMatch ? 'both' : isClose ? 'distance' : 'name',
    });
  }

  matches.sort((a, b) => {
    const score = (m: DuplicateMatch<T>) =>
      (m.reason === 'both' ? 3 : m.reason === 'distance' ? 2 : 1) * 1000 +
      m.nameSimilarity * 100 -
      (m.distanceMeters >= 0 ? Math.min(m.distanceMeters, 10000) / 100 : 100);
    return score(b) - score(a);
  });

  return matches;
}
