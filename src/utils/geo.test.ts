import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDirectionsUrl,
  calculateDistanceKm,
  findNearbyDuplicates,
  formatCoordinates,
  formatDistance,
} from './geo';

test('calculateDistanceKm returns 0 for identical coordinates', () => {
  assert.equal(calculateDistanceKm(12.823, 80.0444, 12.823, 80.0444), 0);
});

test('calculateDistanceKm computes SRM KTR to Tambaram accurately', () => {
  const km = calculateDistanceKm(12.823, 80.0444, 12.9249, 80.1);
  assert.ok(km > 12 && km < 14, `Expected ~12.8 km, got ${km}`);
});

test('formatDistance handles meters, decimals, and rounded kilometers', () => {
  assert.equal(formatDistance(0.42), '420 m');
  assert.equal(formatDistance(3.46), '3.5 km');
  assert.equal(formatDistance(18.2), '18 km');
  assert.equal(formatDistance(-1), '—');
});

test('findNearbyDuplicates flags spots within 150m threshold', () => {
  const existing = [
    { id: '1', name: 'Close Spot', lat: 12.8235, lng: 80.0446 },
    { id: '2', name: 'Far Spot', lat: 12.9249, lng: 80.1 },
  ];
  const dupes = findNearbyDuplicates(12.823, 80.0444, existing, 150);
  assert.deepEqual(
    dupes.map((s) => s.id),
    ['1'],
  );
});

test('buildDirectionsUrl returns a free Google Maps deep link', () => {
  const url = buildDirectionsUrl(12.823, 80.0444);
  assert.equal(url, 'https://www.google.com/maps/dir/?api=1&destination=12.823000%2C80.044400');
});

test('formatCoordinates formats N/E coordinates cleanly', () => {
  assert.equal(formatCoordinates(12.823, 80.0444), '12.8230° N, 80.0444° E');
});
