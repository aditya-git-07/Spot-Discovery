import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyOsmStation,
  deduplicateStations,
  formatTransitDistance,
  getProximityLabel,
  getProximityTier,
  isWithinBadgeRange,
  matchesTransitFilter,
  parseTransitQueryParam,
  serializeTransitQueryParam,
  toggleTransitFilterValue,
  type RawStationCandidate,
} from './transit.ts';
import { calculateDistanceMeters, estimateAutoMinutes, estimateWalkMinutes } from './geo.ts';

test('classifyOsmStation distinguishes metro, light_rail, suburban_train, railway, and ignores invalid tags', () => {
  assert.equal(
    classifyOsmStation({ name: 'Guindy Metro', railway: 'station', station: 'subway' }),
    'metro',
  );
  assert.equal(
    classifyOsmStation({ name: 'Central Light', station: 'light_rail' }),
    'metro',
  );
  assert.equal(
    classifyOsmStation({ name: 'Airport', railway: 'station', network: 'CMRL' }),
    'metro',
  );
  assert.equal(
    classifyOsmStation({ name: 'Potheri', railway: 'halt' }),
    'suburban_train',
  );
  assert.equal(
    classifyOsmStation({ name: 'Guduvancheri', railway: 'station', operator: 'SR', network: 'IR' }),
    'suburban_train',
  );
  assert.equal(
    classifyOsmStation({ name: 'Tambaram', railway: 'station', operator: 'SR', network: 'IR' }),
    'railway',
  );
  assert.equal(
    classifyOsmStation({ name: 'Chengalpattu Junction', railway: 'station' }),
    'railway',
  );
  assert.equal(classifyOsmStation({ name: 'Old Shed', railway: 'abandoned' }), null);
  assert.equal(classifyOsmStation({ railway: 'station' }), null);
});

test('getProximityTier and isWithinBadgeRange honor exact threshold boundaries', () => {
  assert.equal(getProximityTier(0), 'very_close');
  assert.equal(getProximityTier(500), 'very_close');
  assert.equal(getProximityLabel(450), 'Very Close');

  assert.equal(getProximityTier(501), 'nearby');
  assert.equal(getProximityTier(1000), 'nearby');
  assert.equal(getProximityLabel(850), 'Nearby');

  assert.equal(getProximityTier(1001), 'accessible');
  assert.equal(getProximityTier(2000), 'accessible');
  assert.equal(getProximityLabel(1800), 'Accessible');

  assert.equal(getProximityTier(2001), 'far');
  assert.equal(getProximityLabel(2400), null);

  assert.equal(isWithinBadgeRange(2000), true);
  assert.equal(isWithinBadgeRange(2001), false);
});

test('deduplicateStations removes exact osm_id dupes, prefers station over stop, and merges within 200m', () => {
  const candidates: RawStationCandidate[] = [
    {
      osmId: 'node/101',
      name: 'Potheri Railway Station',
      stationType: 'suburban_train',
      lat: 12.8211,
      lng: 80.0378,
      locality: 'Kattankulathur',
      operator: 'Southern Railway',
      network: 'Chennai Suburban',
      rawTags: { railway: 'station' },
      distanceMeters: 680,
    },
    {
      // Exact osm_id duplicate with worse distance
      osmId: 'node/101',
      name: 'Potheri Railway Station',
      stationType: 'suburban_train',
      lat: 12.8211,
      lng: 80.0378,
      locality: 'Kattankulathur',
      operator: 'Southern Railway',
      network: 'Chennai Suburban',
      rawTags: { railway: 'station' },
      distanceMeters: 700,
    },
    {
      // Way representation ~25m away with matching normalized name
      osmId: 'way/202',
      name: 'Potheri',
      stationType: 'suburban_train',
      lat: 12.8213,
      lng: 80.0379,
      locality: null,
      operator: null,
      network: null,
      rawTags: { railway: 'halt' },
      distanceMeters: 710,
    },
    {
      // Closer platform stop node vs main metro station node ~140m apart
      osmId: 'node/400',
      name: 'Saidapet',
      stationType: 'metro',
      lat: 13.0211,
      lng: 80.2232,
      locality: null,
      operator: 'CMRL',
      network: 'Chennai Metro',
      rawTags: { railway: 'stop', station: 'subway' },
      distanceMeters: 2100,
    },
    {
      osmId: 'node/401',
      name: 'Saidapet',
      stationType: 'metro',
      lat: 13.0221,
      lng: 80.2235,
      locality: 'Saidapet',
      operator: 'CMRL',
      network: 'Chennai Metro',
      rawTags: { railway: 'station', station: 'subway' },
      distanceMeters: 2180,
    },
    {
      // Distinct metro station nearby — must stay!
      osmId: 'node/303',
      name: 'Potheri Metro',
      stationType: 'metro',
      lat: 12.8212,
      lng: 80.0378,
      locality: 'Kattankulathur',
      operator: 'CMRL',
      network: 'CMRL',
      rawTags: { railway: 'station', station: 'subway' },
      distanceMeters: 690,
    },
  ];

  const deduped = deduplicateStations(candidates);
  assert.equal(deduped.length, 3);
  assert.equal(deduped[0].osmId, 'node/101');
  assert.equal(deduped[1].osmId, 'node/303');
  assert.equal(deduped[2].osmId, 'node/401');
});

test('meter distance, walk/auto time estimates, and formatting behave accurately', () => {
  const meters = calculateDistanceMeters(12.823, 80.0444, 12.8211, 80.0378);
  assert.ok(meters > 700 && meters < 800, `Expected ~745m, got ${meters}m`);
  assert.equal(estimateWalkMinutes(400), 5);
  assert.equal(estimateWalkMinutes(1200), 15);
  assert.equal(estimateWalkMinutes(20), 1);
  assert.equal(estimateAutoMinutes(2000), 6);
  assert.equal(estimateAutoMinutes(100), 1);
  assert.equal(formatTransitDistance(450), '450 m');
  assert.equal(formatTransitDistance(1240), '1.2 km');
});

test('parseTransitQueryParam handles empty, any, multi-select, arrays, and invalid values', () => {
  assert.deepEqual(parseTransitQueryParam(undefined), {
    hasParam: false,
    any: false,
    types: [],
    isInvalidOnly: false,
  });
  assert.deepEqual(parseTransitQueryParam(''), {
    hasParam: false,
    any: false,
    types: [],
    isInvalidOnly: false,
  });
  assert.deepEqual(parseTransitQueryParam('any'), {
    hasParam: true,
    any: true,
    types: [],
    isInvalidOnly: false,
  });
  assert.deepEqual(parseTransitQueryParam('metro, RAILWAY , metro'), {
    hasParam: true,
    any: false,
    types: ['metro', 'railway'],
    isInvalidOnly: false,
  });
  assert.deepEqual(parseTransitQueryParam(['metro', 'suburban_train']), {
    hasParam: true,
    any: false,
    types: ['metro', 'suburban_train'],
    isInvalidOnly: false,
  });
  assert.deepEqual(parseTransitQueryParam('any,metro'), {
    hasParam: true,
    any: true,
    types: [],
    isInvalidOnly: false,
  });
  assert.deepEqual(parseTransitQueryParam('ferry,unknown'), {
    hasParam: true,
    any: false,
    types: [],
    isInvalidOnly: true,
  });
});

test('serializeTransitQueryParam, toggleTransitFilterValue, and matchesTransitFilter behave accurately', () => {
  assert.equal(serializeTransitQueryParam([]), null);
  assert.equal(serializeTransitQueryParam(['any']), 'any');
  assert.equal(serializeTransitQueryParam(['metro', 'railway']), 'metro,railway');

  assert.deepEqual(toggleTransitFilterValue([], 'any'), ['any']);
  assert.deepEqual(toggleTransitFilterValue(['any'], 'any'), []);
  assert.deepEqual(toggleTransitFilterValue(['any'], 'metro'), ['metro']);
  assert.deepEqual(toggleTransitFilterValue(['metro'], 'railway'), ['metro', 'railway']);
  assert.deepEqual(toggleTransitFilterValue(['metro', 'railway'], 'metro'), ['railway']);
  assert.deepEqual(toggleTransitFilterValue(['railway'], 'railway'), []);

  assert.equal(matchesTransitFilter(undefined, []), true);
  assert.equal(matchesTransitFilter([], ['any']), false);
  assert.equal(matchesTransitFilter(['metro', 'railway'], ['any']), true);
  assert.equal(matchesTransitFilter(['metro', 'railway'], ['metro']), true);
  assert.equal(matchesTransitFilter(['metro', 'railway'], ['railway']), true);
  assert.equal(matchesTransitFilter(['metro', 'railway'], ['suburban_train']), false);
  assert.equal(matchesTransitFilter(['suburban_train'], ['metro', 'suburban_train']), true);
  assert.equal(matchesTransitFilter(['suburban_train'], ['metro', 'railway']), false);
});
