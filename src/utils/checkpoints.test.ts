import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getCheckpointOpenPinUrl,
  isSafeCheckpointUrl,
  moveCheckpoint,
  normalizeCheckpoints,
} from './checkpoints.ts';

test('normalizeCheckpoints sorts, trims, strips unsafe URLs, and re-indexes step_order', () => {
  const result = normalizeCheckpoints([
    {
      step_order: 3,
      title: '  Quarry Ridge  ',
      instruction: '  Park near the flat stones.  ',
      maps_link: 'javascript:alert(1)',
      lat: 12.97188,
      lng: 80.17497,
    },
    {
      step_order: 1,
      title: '  Entry Gate  ',
      instruction: '  Take the left dirt path.  ',
      maps_link: 'https://maps.app.goo.gl/abc123',
      lat: null,
      lng: null,
    },
    {
      step_order: 2,
      title: '   ',
      instruction: 'Should be dropped',
    },
  ]);

  assert.equal(result.length, 2);
  assert.deepEqual(result[0], {
    step_order: 1,
    title: 'Entry Gate',
    instruction: 'Take the left dirt path.',
    maps_link: 'https://maps.app.goo.gl/abc123',
    lat: null,
    lng: null,
  });
  assert.deepEqual(result[1], {
    step_order: 2,
    title: 'Quarry Ridge',
    instruction: 'Park near the flat stones.',
    maps_link: null,
    lat: 12.97188,
    lng: 80.17497,
  });
});

test('moveCheckpoint reorders cleanly and keeps step_order sequential', () => {
  const items = [
    { step_order: 1, title: 'A', instruction: 'First' },
    { step_order: 2, title: 'B', instruction: 'Second' },
    { step_order: 3, title: 'C', instruction: 'Third' },
  ];

  const movedUp = moveCheckpoint(items, 2, 'up');
  assert.deepEqual(
    movedUp.map((i) => [i.step_order, i.title]),
    [
      [1, 'A'],
      [2, 'C'],
      [3, 'B'],
    ],
  );

  const movedDown = moveCheckpoint(movedUp, 0, 'down');
  assert.deepEqual(
    movedDown.map((i) => [i.step_order, i.title]),
    [
      [1, 'C'],
      [2, 'A'],
      [3, 'B'],
    ],
  );

  // Out-of-bounds moves leave order intact
  assert.deepEqual(
    moveCheckpoint(items, 0, 'up').map((i) => i.title),
    ['A', 'B', 'C'],
  );
});

test('isSafeCheckpointUrl and getCheckpointOpenPinUrl validate schemes and prefer coords', () => {
  assert.equal(isSafeCheckpointUrl('https://www.google.com/maps?q=12.9,80.1'), true);
  assert.equal(isSafeCheckpointUrl('geo:12.9,80.1?q=Gate'), true);
  assert.equal(isSafeCheckpointUrl('javascript:alert(1)'), false);
  assert.equal(isSafeCheckpointUrl('data:text/html,<script>'), false);

  const withCoords = getCheckpointOpenPinUrl({
    step_order: 1,
    title: 'Gate',
    instruction: 'Turn left',
    maps_link: 'https://maps.app.goo.gl/xyz',
    lat: 12.97188,
    lng: 80.17497,
  });
  assert.ok(withCoords?.includes('12.971880%2C80.174970'));

  const withLinkOnly = getCheckpointOpenPinUrl({
    step_order: 2,
    title: 'Landmark',
    instruction: 'Walk past temple',
    maps_link: 'https://maps.app.goo.gl/xyz',
  });
  assert.equal(withLinkOnly, 'https://maps.app.goo.gl/xyz');

  const withoutPin = getCheckpointOpenPinUrl({
    step_order: 3,
    title: 'View',
    instruction: 'Face west for sunset',
  });
  assert.equal(withoutPin, null);
});
