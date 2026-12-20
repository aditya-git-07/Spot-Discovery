import test from 'node:test';
import assert from 'node:assert/strict';
import type { RegionAnchor } from '../types/spot.ts';
import {
  ACTIVE_CITY_RADIUS_KM,
  filterSpotsByLocationScope,
  inferCityLabelFromCoords,
  matchUserLocationToRegion,
} from './location.ts';

const REGIONS: RegionAnchor[] = [
  {
    id: '1',
    slug: 'srm-ktr',
    name: 'SRM University, Kattankulathur',
    shortLabel: 'SRM KTR',
    city: 'Chennai',
    lat: 12.823,
    lng: 80.0444,
    isDefault: true,
    isActive: true,
  },
  {
    id: '2',
    slug: 'tambaram',
    name: 'Tambaram Station Hub',
    shortLabel: 'Tambaram',
    city: 'Chennai',
    lat: 12.9249,
    lng: 80.1,
    isDefault: false,
    isActive: true,
  },
  {
    id: '3',
    slug: 'ecr-mahabalipuram',
    name: 'ECR & Mahabalipuram Coast',
    shortLabel: 'ECR Coast',
    city: 'Chengalpattu',
    lat: 12.6208,
    lng: 80.1945,
    isDefault: false,
    isActive: true,
  },
];

const SPOTS = [
  { id: 'c1', regionId: '1', lat: 12.97188, lng: 80.17497 }, // Hidden Lake - Tirusulam (Chennai)
  { id: 'c2', regionId: '1', lat: 12.7905, lng: 80.0021 }, // SRM area spot (Chennai)
  { id: 'p1', regionId: '99', lat: 25.61, lng: 85.14 }, // Hypothetical Patna spot
];

test('matchUserLocationToRegion matches SRM KTR and Tambaram within 60 km', () => {
  const ktrMatch = matchUserLocationToRegion(12.8235, 80.0448, REGIONS);
  assert.equal(ktrMatch.matchedRegion?.slug, 'srm-ktr');
  assert.equal(ktrMatch.cityLabel, 'Chennai — SRM KTR');
  assert.ok((ktrMatch.distanceToRegionKm ?? 999) < 1);

  const tambaramMatch = matchUserLocationToRegion(12.925, 80.101, REGIONS);
  assert.equal(tambaramMatch.matchedRegion?.slug, 'tambaram');
  assert.equal(tambaramMatch.cityLabel, 'Chennai — Tambaram');
});

test('matchUserLocationToRegion returns null (never Chennai) for Patna and remote coordinates', () => {
  const patnaMatch = matchUserLocationToRegion(25.5941, 85.1376, REGIONS);
  assert.equal(patnaMatch.matchedRegion, null);
  assert.equal(patnaMatch.cityLabel, 'Patna');
  assert.ok((patnaMatch.distanceToRegionKm ?? 0) > ACTIVE_CITY_RADIUS_KM);

  const unknownMatch = matchUserLocationToRegion(15.2993, 74.124, REGIONS);
  assert.equal(unknownMatch.matchedRegion, null);
  assert.equal(unknownMatch.cityLabel, 'your area');
});

test('filterSpotsByLocationScope strictly prevents cross-city leakage', () => {
  const patnaScope = {
    mode: 'gps' as const,
    lat: 25.5941,
    lng: 85.1376,
    matchedRegionId: null,
    label: 'Patna',
  };
  const patnaSpots = filterSpotsByLocationScope(
    SPOTS.filter((s) => s.id !== 'p1'),
    patnaScope,
    REGIONS,
  );
  assert.equal(patnaSpots.length, 0);

  const patnaWithLocalSpot = filterSpotsByLocationScope(SPOTS, patnaScope, REGIONS);
  assert.deepEqual(
    patnaWithLocalSpot.map((s) => s.id),
    ['p1'],
  );

  const chennaiScope = {
    mode: 'gps' as const,
    lat: 12.823,
    lng: 80.0444,
    matchedRegionId: '1',
    label: 'Chennai — SRM KTR',
  };
  const chennaiSpots = filterSpotsByLocationScope(SPOTS, chennaiScope, REGIONS);
  assert.deepEqual(
    chennaiSpots.map((s) => s.id),
    ['c1', 'c2'],
  );

  const allSpots = filterSpotsByLocationScope(SPOTS, { mode: 'all' }, REGIONS);
  assert.equal(allSpots.length, 3);

  // Even if a far-away spot accidentally carries Chennai's regionId, strict bounds exclude it
  const outlierList = [
    ...SPOTS,
    { id: 'outlier-delhi', regionId: '1', lat: 28.6139, lng: 77.209 }, // ~1,750 km away
  ];
  const scopedChennai = filterSpotsByLocationScope(
    outlierList,
    { mode: 'region', regionId: '1' },
    REGIONS,
  );
  assert.deepEqual(
    scopedChennai.map((s) => s.id),
    ['c1', 'c2'],
  );
  assert.equal(
    filterSpotsByLocationScope(outlierList, { mode: 'all' }, REGIONS).length,
    4,
  );
});

test('inferCityLabelFromCoords identifies unlaunched Indian cities offline', () => {
  assert.equal(inferCityLabelFromCoords(25.5941, 85.1376), 'Patna');
  assert.equal(inferCityLabelFromCoords(19.076, 72.8777), 'Mumbai');
  assert.equal(inferCityLabelFromCoords(12.9716, 77.5946), 'Bengaluru');
  assert.equal(inferCityLabelFromCoords(0, 0), 'your area');
});
