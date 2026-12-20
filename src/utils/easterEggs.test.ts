import test from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceKonamiBuffer,
  getSecretSearchEasterEgg,
  KONAMI_SEQUENCE,
  pickExplorerMessage,
  registerTimedClick,
} from './easterEggs';

test('registerTimedClick triggers only when required clicks occur inside window', () => {
  let res = registerTimedClick([], 1000, 3000, 5);
  assert.equal(res.triggered, false);
  res = registerTimedClick(res.nextTimestamps, 1500, 3000, 5);
  res = registerTimedClick(res.nextTimestamps, 2000, 3000, 5);
  res = registerTimedClick(res.nextTimestamps, 2500, 3000, 5);
  assert.equal(res.triggered, false);
  assert.equal(res.nextTimestamps.length, 4);

  res = registerTimedClick(res.nextTimestamps, 3500, 3000, 5);
  assert.equal(res.triggered, true);
  assert.deepEqual(res.nextTimestamps, []);
});

test('registerTimedClick expires stale timestamps outside the time window', () => {
  let res = registerTimedClick([1000, 1100, 1200, 1300], 5000, 3000, 5);
  assert.equal(res.triggered, false);
  assert.deepEqual(res.nextTimestamps, [5000]);
});

test('getSecretSearchEasterEgg matches exact lowercase keywords only', () => {
  assert.equal(getSecretSearchEasterEgg('fafo')?.message, "You're already here. Go touch some grass.");
  assert.equal(
    getSecretSearchEasterEgg('3am')?.message,
    'No curated spots at 3 AM. Just Maggi, chai, and questionable decisions.',
  );
  assert.equal(
    getSecretSearchEasterEgg('bunk')?.message,
    'We legally cannot advise this. (Try a lakeside spot.)',
  );
  assert.equal(getSecretSearchEasterEgg('FAFO'), null);
  assert.equal(getSecretSearchEasterEgg('lake'), null);
  assert.equal(getSecretSearchEasterEgg(''), null);
});

test('advanceKonamiBuffer unlocks on exact sequence and handles uppercase keys', () => {
  let state = { nextBuffer: [] as string[], unlocked: false };
  for (let i = 0; i < KONAMI_SEQUENCE.length - 1; i += 1) {
    const key = KONAMI_SEQUENCE[i] === 'b' ? 'B' : KONAMI_SEQUENCE[i];
    state = advanceKonamiBuffer(state.nextBuffer, key);
    assert.equal(state.unlocked, false);
  }
  state = advanceKonamiBuffer(state.nextBuffer, 'A');
  assert.equal(state.unlocked, true);
  assert.deepEqual(state.nextBuffer, []);
});

test('advanceKonamiBuffer recovers when user presses extra leading ArrowUp', () => {
  let buf: string[] = [];
  for (const key of ['ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b']) {
    buf = advanceKonamiBuffer(buf, key).nextBuffer;
  }
  const done = advanceKonamiBuffer(buf, 'a');
  assert.equal(done.unlocked, true);
});

test('pickExplorerMessage returns valid non-empty explorer quotes', () => {
  assert.equal(pickExplorerMessage(0), 'Signal locked. Time to leave campus.');
  assert.ok(pickExplorerMessage(99).length > 10);
});
