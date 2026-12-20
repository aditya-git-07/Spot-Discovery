import test from 'node:test';
import assert from 'node:assert/strict';
import type { SpotWithDistance } from '../types/spot.ts';
import {
  ESRI_SATELLITE_STYLE,
  OPENFREEMAP_DARK_STYLE,
  OPENFREEMAP_STREET_STYLE,
  clusterProjectedSpots,
  computeMapBounds,
  getMapStyleForLayer,
  getSpotPinIconKind,
  getSpotPinVisual,
  resolveCustomStyleUrl,
} from './mapStyle.ts';

function makeSpot(overrides: Partial<SpotWithDistance> & { id: string }): SpotWithDistance {
  return {
    slug: overrides.id,
    name: overrides.id,
    summary: 'test',
    description: 'test',
    regionId: '1',
    locality: 'SRM KTR',
    lat: 12.823,
    lng: 80.0444,
    distanceKm: 4,
    categorySlugs: ['viewpoints'],
    vibeTags: [],
    budgetTier: 'free',
    estimatedSpendText: 'Free',
    bestTimeToVisit: 'Evening',
    recommendedModes: ['bike'],
    transitNote: 'Bike',
    accessibilityNote: 'Easy',
    safetyWarning: null,
    entryFeeText: null,
    openingHoursText: null,
    verificationStatus: 'unverified',
    source: 'campus_scout',
    isPlaceholder: false,
    publishStatus: 'published',
    lastConfirmedOpenAt: null,
    googlePlaceId: null,
    googleRatingLive: null,
    googleReviewCountLive: null,
    isGoldenHour: false,
    isTrending: false,
    photos: [],
    reviews: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

test('getMapStyleForLayer returns crisp verified Dark, Street, and Satellite styles', () => {
  assert.equal(getMapStyleForLayer('dark'), OPENFREEMAP_DARK_STYLE);
  assert.equal(getMapStyleForLayer('street'), OPENFREEMAP_STREET_STYLE);
  assert.equal(getMapStyleForLayer('satellite'), ESRI_SATELLITE_STYLE);
  assert.equal(
    getMapStyleForLayer('dark', 'https://tiles.openfreemap.org/styles/dark'),
    'https://tiles.openfreemap.org/styles/dark',
  );
  assert.equal(
    resolveCustomStyleUrl('[https://example.com/s](https://example.com/s)'),
    'https://example.com/s',
  );
  assert.equal(resolveCustomStyleUrl('not-a-url'), null);
});

test('getSpotPinIconKind and getSpotPinVisual assign accurate icons and editorial borders', () => {
  assert.equal(getSpotPinIconKind(['lakes', 'viewpoints']), 'water');
  assert.equal(getSpotPinIconKind(['cafes']), 'coffee');
  assert.equal(getSpotPinIconKind(['viewpoints']), 'mountain');
  assert.equal(getSpotPinIconKind(['heritage']), 'landmark');
  assert.equal(getSpotPinIconKind(['photography']), 'camera');
  assert.equal(getSpotPinIconKind(['weekend']), 'compass');
  assert.equal(getSpotPinIconKind([]), 'pin');

  assert.equal(
    getSpotPinVisual({ verificationStatus: 'unverified', isGoldenHour: false }, true).borderHex,
    '#B8FF2C',
  );
  assert.equal(
    getSpotPinVisual({ verificationStatus: 'scout_verified', isGoldenHour: true }, false).borderHex,
    '#B8FF2C',
  );
  assert.equal(
    getSpotPinVisual({ verificationStatus: 'unverified', isGoldenHour: true }, false).borderHex,
    '#FF5E3A',
  );
  assert.equal(
    getSpotPinVisual({ verificationStatus: 'unverified', isGoldenHour: false }, false).borderHex,
    '#CBD5E1',
  );
});

test('clusterProjectedSpots merges overlapping pins when zoomed out and splits when zoomed in', () => {
  const s1 = makeSpot({ id: 'a', lat: 12.805, lng: 80.110, isGoldenHour: true });
  const s2 = makeSpot({ id: 'b', lat: 12.806, lng: 80.116, verificationStatus: 'scout_verified' });
  const s3 = makeSpot({ id: 'c', lat: 12.752, lng: 80.090 });

  const pts = [
    { spot: s1, x: 100, y: 100 },
    { spot: s2, x: 120, y: 108 },
    { spot: s3, x: 300, y: 260 },
  ];

  const zoomedOut = clusterProjectedSpots(pts, 'b', 11);
  assert.equal(zoomedOut.length, 2);
  const merged = zoomedOut.find((c) => c.spots.length === 2);
  assert.ok(merged);
  assert.equal(merged.hasSelected, true);
  assert.equal(merged.hasGoldenHour, true);
  assert.equal(merged.hasVerified, true);

  const zoomedIn = clusterProjectedSpots(pts, 'b', 14.5);
  assert.equal(zoomedIn.length, 3);
});

test('computeMapBounds wraps spots and anchor cleanly with minimum padding', () => {
  const bounds = computeMapBounds(
    [{ lat: 12.805, lng: 80.11 }],
    { lat: 12.823, lng: 80.0444 },
    true,
  );
  assert.equal(bounds[0][0], 80.0444);
  assert.equal(bounds[1][0], 80.11);
  assert.ok(bounds[0][1] < bounds[1][1]);

  const singlePad = computeMapBounds([], { lat: 12.823, lng: 80.0444 }, true);
  assert.ok(singlePad[1][0] - singlePad[0][0] >= 0.029);
});
