import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeCheckinConsensus, formatRelativeTime, isValidCheckinStatus } from './checkins.ts';

describe('crowd and condition check-ins', () => {
  const NOW = Date.parse('2026-12-19T12:00:00.000Z');

  it('validates allowed check-in statuses strictly', () => {
    assert.equal(isValidCheckinStatus('open_chill'), true);
    assert.equal(isValidCheckinStatus('crowded'), true);
    assert.equal(isValidCheckinStatus('gate_closed'), true);
    assert.equal(isValidCheckinStatus('road_rough'), true);
    assert.equal(isValidCheckinStatus('unknown'), false);
  });

  it('formats short relative times accurately', () => {
    assert.equal(formatRelativeTime(NOW - 20_000, NOW), 'just now');
    assert.equal(formatRelativeTime(NOW - 12 * 60_000, NOW), '12m ago');
    assert.equal(formatRelativeTime(NOW - 2 * 60 * 60_000, NOW), '2h ago');
    assert.equal(formatRelativeTime(NOW - 4 * 24 * 60 * 60_000, NOW), '4d ago');
  });

  it('returns null when there are no valid check-ins', () => {
    assert.equal(computeCheckinConsensus([], NOW), null);
    assert.equal(computeCheckinConsensus([{ status: 'bad', createdAt: new Date(NOW) }], NOW), null);
  });

  it('prefers majority consensus within the recent window and breaks ties by recency', () => {
    const summary = computeCheckinConsensus(
      [
        { status: 'crowded', createdAt: new Date(NOW - 1 * 60 * 60_000) },
        { status: 'open_chill', createdAt: new Date(NOW - 2 * 60 * 60_000) },
        { status: 'open_chill', createdAt: new Date(NOW - 5 * 60 * 60_000) },
      ],
      NOW,
    );
    assert.ok(summary);
    assert.equal(summary.status, 'open_chill');
    assert.equal(summary.count, 2);
    assert.equal(summary.summaryText, 'Open & Chill · Confirmed by 2 students 2h ago');

    // Tie broken by latest check-in
    const tied = computeCheckinConsensus(
      [
        { status: 'gate_closed', createdAt: new Date(NOW - 30 * 60_000) },
        { status: 'open_chill', createdAt: new Date(NOW - 90 * 60_000) },
      ],
      NOW,
    );
    assert.ok(tied);
    assert.equal(tied.status, 'gate_closed');
    assert.equal(tied.summaryText, 'Gate Closed · Confirmed by a student 30m ago');
  });

  it('falls back to the latest check-in when all records are older than the window', () => {
    const older = computeCheckinConsensus(
      [
        { status: 'road_rough', createdAt: new Date(NOW - 5 * 24 * 60 * 60_000) },
        { status: 'open_chill', createdAt: new Date(NOW - 12 * 24 * 60 * 60_000) },
      ],
      NOW,
    );
    assert.ok(older);
    assert.equal(older.status, 'road_rough');
    assert.equal(older.recentWindowCount, 0);
    assert.equal(older.relativeTime, '5d ago');
  });
});
