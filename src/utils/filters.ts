import {
  BUDGET_ORDER,
  type BudgetTier,
  type RegionAnchor,
  type Spot,
  type SpotFilters,
  type SpotSortOption,
  type SpotWithDistance,
  type StationType,
  type TransitFilterValue,
  type TravelMode,
  type TripIntentFilter,
} from '../types/spot.ts';
import { calculateDistanceKm } from './geo.ts';
import {
  isWithinBadgeRange,
  matchesTransitFilter,
  parseTransitQueryParam,
  serializeTransitQueryParam,
} from './transit.ts';

export const DEFAULT_FILTERS: SpotFilters = {
  query: '',
  categorySlug: 'all',
  budgetTier: 'all',
  maxDistanceKm: null,
  travelMode: 'all',
  verifiedOnly: false,
  goldenHourOnly: false,
  transitTypes: [],
  stationId: null,
  intent: null,
  sortBy: 'nearest',
};

const VALID_BUDGETS: ReadonlySet<string> = new Set([
  'free',
  'under_200',
  '200_500',
  '500_1500',
  '1500_plus',
]);

const VALID_MODES: ReadonlySet<string> = new Set(['walk', 'bike', 'metro', 'train', 'bus', 'car']);
const VALID_SORTS: ReadonlySet<string> = new Set(['nearest', 'trending', 'newest', 'budget']);
const VALID_INTENTS: ReadonlySet<string> = new Set([
  'under_200',
  'easy_transit',
  'sunset',
  'sunrise',
]);

export function matchesTripIntent(spot: Spot, intent: TripIntentFilter): boolean {
  switch (intent) {
    case 'under_200': {
      if (spot.budgetTier === 'free' || spot.budgetTier === 'under_200') return true;
      const rt = spot.roundTripBudgetPp?.toLowerCase() ?? '';
      if (/free|no cost/.test(rt)) return true;
      const nums = rt.match(/\d{2,4}/g)?.map(Number) ?? [];
      return nums.length > 0 && Math.max(...nums) <= 200;
    }
    case 'easy_transit': {
      return (
        spot.recommendedModes.includes('bus') ||
        spot.recommendedModes.includes('train') ||
        spot.recommendedModes.includes('metro') ||
        Boolean(spot.nearestTransit) ||
        (Array.isArray(spot.transitTypesWithin2km) && spot.transitTypesWithin2km.length > 0)
      );
    }
    case 'sunset': {
      if (spot.isGoldenHour) return true;
      const haystack = `${spot.bestTimeToVisit} ${spot.name} ${(spot.vibeTags ?? []).join(' ')} ${(spot.quickTags ?? []).join(' ')}`;
      return /sunset|golden\s*hour|dusk|evening|[456]:\d{2}\s*pm|\b[456]\s*pm\b/i.test(haystack);
    }
    case 'sunrise': {
      const haystack = `${spot.bestTimeToVisit} ${spot.name} ${(spot.vibeTags ?? []).join(' ')} ${(spot.quickTags ?? []).join(' ')}`;
      return /sunrise|morning|dawn|early|[5678]:\d{2}\s*am|\b[5678]\s*am\b/i.test(haystack);
    }
  }
}

export function attachDistance(spots: Spot[], anchor: RegionAnchor): SpotWithDistance[] {
  return spots.map((spot) => ({
    ...spot,
    distanceKm: calculateDistanceKm(anchor.lat, anchor.lng, spot.lat, spot.lng),
  }));
}

function getEffectiveTransitTypes(spot: Spot): readonly StationType[] {
  if (Array.isArray(spot.transitTypesWithin2km)) {
    return spot.transitTypesWithin2km;
  }
  if (spot.nearestTransit && isWithinBadgeRange(spot.nearestTransit.distanceMeters)) {
    return [spot.nearestTransit.stationType];
  }
  return [];
}

export function filterAndSortSpots(
  spots: SpotWithDistance[],
  filters: SpotFilters,
): SpotWithDistance[] {
  const normalizedQuery = filters.query.trim().toLowerCase();

  const filtered = spots.filter((spot) => {
    if (spot.publishStatus !== 'published') return false;

    if (filters.categorySlug !== 'all' && !spot.categorySlugs.includes(filters.categorySlug)) {
      return false;
    }

    if (filters.budgetTier !== 'all' && spot.budgetTier !== filters.budgetTier) {
      return false;
    }

    if (filters.maxDistanceKm !== null && spot.distanceKm > filters.maxDistanceKm) {
      return false;
    }

    if (filters.travelMode !== 'all' && !spot.recommendedModes.includes(filters.travelMode)) {
      return false;
    }

    if (filters.verifiedOnly && spot.verificationStatus !== 'scout_verified') {
      return false;
    }

    if (filters.goldenHourOnly && !spot.isGoldenHour) {
      return false;
    }

    if (
      filters.transitTypes.length > 0 &&
      !matchesTransitFilter(getEffectiveTransitTypes(spot), filters.transitTypes)
    ) {
      return false;
    }

    if (filters.stationId) {
      const linked = Array.isArray(spot.linkedStationsWithin2km)
        ? spot.linkedStationsWithin2km.some((st) => st.stationId === filters.stationId)
        : spot.nearestTransit?.stationId === filters.stationId;
      if (!linked) return false;
    }

    if (filters.intent && !matchesTripIntent(spot, filters.intent)) {
      return false;
    }

    if (normalizedQuery.length > 0) {
      const searchable = [
        spot.name,
        spot.summary,
        spot.locality,
        ...spot.categorySlugs,
        ...spot.vibeTags,
      ]
        .join(' ')
        .toLowerCase();
      if (!searchable.includes(normalizedQuery)) {
        return false;
      }
    }

    return true;
  });

  return [...filtered].sort((a, b) => {
    switch (filters.sortBy) {
      case 'nearest':
        return a.distanceKm - b.distanceKm;
      case 'trending':
        if (a.isTrending !== b.isTrending) return a.isTrending ? -1 : 1;
        return a.distanceKm - b.distanceKm;
      case 'newest':
        return Date.parse(b.createdAt) - Date.parse(a.createdAt);
      case 'budget':
        return BUDGET_ORDER[a.budgetTier] - BUDGET_ORDER[b.budgetTier] || a.distanceKm - b.distanceKm;
    }
  });
}

export function countActiveFilters(filters: SpotFilters): number {
  let count = 0;
  if (filters.categorySlug !== 'all') count += 1;
  if (filters.budgetTier !== 'all') count += 1;
  if (filters.maxDistanceKm !== null) count += 1;
  if (filters.travelMode !== 'all') count += 1;
  if (filters.verifiedOnly) count += 1;
  if (filters.goldenHourOnly) count += 1;
  if (filters.transitTypes.length > 0) count += 1;
  if (filters.stationId) count += 1;
  if (filters.intent) count += 1;
  return count;
}

export function parseFiltersFromSearchParams(search: string): SpotFilters {
  const params = new URLSearchParams(search);
  const rawDistance = params.get('maxDistanceKm');
  const parsedDistance = rawDistance !== null ? Number(rawDistance) : null;
  const rawBudget = params.get('budget');
  const rawMode = params.get('mode');
  const rawSort = params.get('sort');
  const parsedTransit = parseTransitQueryParam(params.getAll('transit'));

  let transitTypes: TransitFilterValue[] = [];
  if (parsedTransit.any) {
    transitTypes = ['any'];
  } else if (parsedTransit.types.length > 0) {
    transitTypes = parsedTransit.types;
  }

  const rawIntent = params.get('intent');
  return {
    query: params.get('q') ?? '',
    categorySlug: params.get('category') || 'all',
    budgetTier: rawBudget && VALID_BUDGETS.has(rawBudget) ? (rawBudget as BudgetTier) : 'all',
    maxDistanceKm:
      parsedDistance !== null && Number.isFinite(parsedDistance) && parsedDistance > 0
        ? parsedDistance
        : null,
    travelMode: rawMode && VALID_MODES.has(rawMode) ? (rawMode as TravelMode) : 'all',
    verifiedOnly: params.get('verified') === 'true',
    goldenHourOnly: params.get('goldenHour') === 'true',
    transitTypes,
    stationId: params.get('station')?.trim() || null,
    intent: rawIntent && VALID_INTENTS.has(rawIntent) ? (rawIntent as TripIntentFilter) : null,
    sortBy: rawSort && VALID_SORTS.has(rawSort) ? (rawSort as SpotSortOption) : 'nearest',
  };
}

export function buildFilterSearchParams(filters: SpotFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.query.trim()) params.set('q', filters.query.trim());
  if (filters.categorySlug !== 'all') params.set('category', filters.categorySlug);
  if (filters.budgetTier !== 'all') params.set('budget', filters.budgetTier);
  if (filters.maxDistanceKm !== null) params.set('maxDistanceKm', String(filters.maxDistanceKm));
  if (filters.travelMode !== 'all') params.set('mode', filters.travelMode);
  if (filters.verifiedOnly) params.set('verified', 'true');
  if (filters.goldenHourOnly) params.set('goldenHour', 'true');
  const transitParam = serializeTransitQueryParam(filters.transitTypes);
  if (transitParam) params.set('transit', transitParam);
  if (filters.stationId) params.set('station', filters.stationId);
  if (filters.intent) params.set('intent', filters.intent);
  if (filters.sortBy !== 'nearest') params.set('sort', filters.sortBy);
  return params;
}
