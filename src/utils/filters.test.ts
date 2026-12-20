import test from 'node:test';
import assert from 'node:assert/strict';
import {
  attachDistance,
  buildFilterSearchParams,
  countActiveFilters,
  DEFAULT_FILTERS,
  filterAndSortSpots,
  parseFiltersFromSearchParams,
} from './filters';
import { PLACEHOLDER_SPOTS } from '../data/placeholderSpots';
import { getDefaultRegion } from '../data/regions';

const srm = getDefaultRegion();
const enriched = attachDistance(PLACEHOLDER_SPOTS, srm);

test('default sort orders spots nearest to SRM KTR first', () => {
  const results = filterAndSortSpots(enriched, DEFAULT_FILTERS);
  assert.equal(results.length, PLACEHOLDER_SPOTS.length);
  for (let i = 1; i < results.length; i += 1) {
    assert.ok(results[i].distanceKm >= results[i - 1].distanceKm);
  }
});

test('category and golden-hour filters narrow results accurately', () => {
  const results = filterAndSortSpots(enriched, {
    ...DEFAULT_FILTERS,
    categorySlug: 'cafes',
  });
  assert.ok(results.length > 0);
  assert.ok(results.every((s) => s.categorySlugs.includes('cafes')));

  const golden = filterAndSortSpots(enriched, {
    ...DEFAULT_FILTERS,
    goldenHourOnly: true,
  });
  assert.ok(golden.every((s) => s.isGoldenHour));
});

test('distance filter respects maxDistanceKm threshold', () => {
  const nearby = filterAndSortSpots(enriched, {
    ...DEFAULT_FILTERS,
    maxDistanceKm: 15,
  });
  assert.ok(nearby.length > 0);
  assert.ok(nearby.every((s) => s.distanceKm <= 15));
});

test('countActiveFilters reflects active filter count cleanly', () => {
  assert.equal(countActiveFilters(DEFAULT_FILTERS), 0);
  assert.equal(
    countActiveFilters({
      ...DEFAULT_FILTERS,
      categorySlug: 'lakes',
      budgetTier: 'free',
      goldenHourOnly: true,
      transitTypes: ['metro', 'railway'],
    }),
    4,
  );
});

test('filterAndSortSpots filters by cached transitTypesWithin2km with OR multi-select', () => {
  const withTransit = enriched.map((spot) => {
    if (spot.slug === 'sample-guindy-metro-terrace') {
      return { ...spot, transitTypesWithin2km: ['metro' as const, 'railway' as const] };
    }
    if (spot.slug === 'sample-suburban-tea-corner') {
      return { ...spot, transitTypesWithin2km: ['railway' as const] };
    }
    if (spot.slug === 'sample-late-evening-roastery') {
      return { ...spot, transitTypesWithin2km: ['suburban_train' as const] };
    }
    return { ...spot, transitTypesWithin2km: [] };
  });

  const metro = filterAndSortSpots(withTransit, { ...DEFAULT_FILTERS, transitTypes: ['metro'] });
  assert.deepEqual(metro.map((s) => s.slug), ['sample-guindy-metro-terrace']);

  const railway = filterAndSortSpots(withTransit, { ...DEFAULT_FILTERS, transitTypes: ['railway'] });
  assert.equal(railway.length, 2);

  const anyTransit = filterAndSortSpots(withTransit, { ...DEFAULT_FILTERS, transitTypes: ['any'] });
  assert.equal(anyTransit.length, 3);

  const none = filterAndSortSpots(withTransit, {
    ...DEFAULT_FILTERS,
    categorySlug: 'lakes',
    transitTypes: ['metro'],
  });
  assert.equal(none.length, 0);
});

test('URL filter search params round-trip transit, station, and standard filters cleanly', () => {
  const params = buildFilterSearchParams({
    ...DEFAULT_FILTERS,
    categorySlug: 'cafes',
    transitTypes: ['metro', 'railway'],
    stationId: '42',
    goldenHourOnly: true,
  });
  assert.equal(params.get('transit'), 'metro,railway');
  assert.equal(params.get('station'), '42');
  assert.equal(params.get('category'), 'cafes');

  const restored = parseFiltersFromSearchParams(`?${params.toString()}`);
  assert.deepEqual(restored.transitTypes, ['metro', 'railway']);
  assert.equal(restored.stationId, '42');
  assert.equal(restored.categorySlug, 'cafes');
  assert.equal(restored.goldenHourOnly, true);
  assert.equal(buildFilterSearchParams(DEFAULT_FILTERS).toString(), '');
});

test('filterAndSortSpots filters strictly by linked transit stationId', () => {
  const withStations = enriched.map((spot, idx) => ({
    ...spot,
    linkedStationsWithin2km:
      idx === 0
        ? [{ stationId: '101', name: 'Potheri', stationType: 'suburban_train' as const, distanceMeters: 420 }]
        : idx === 1
          ? [
              { stationId: '101', name: 'Potheri', stationType: 'suburban_train' as const, distanceMeters: 900 },
              { stationId: '102', name: 'Tambaram', stationType: 'railway' as const, distanceMeters: 1500 },
            ]
          : [],
  }));

  const potheri = filterAndSortSpots(withStations, { ...DEFAULT_FILTERS, stationId: '101' });
  assert.equal(potheri.length, 2);

  const tambaram = filterAndSortSpots(withStations, { ...DEFAULT_FILTERS, stationId: '102' });
  assert.equal(tambaram.length, 1);

  assert.equal(countActiveFilters({ ...DEFAULT_FILTERS, stationId: '102' }), 1);
});
