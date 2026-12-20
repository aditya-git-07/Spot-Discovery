import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeSpotterBadges } from './badges.ts';

describe('spotter badges', () => {
  it('returns empty array when thresholds are not met', () => {
    assert.deepEqual(
      computeSpotterBadges({
        isPioneer: false,
        approvedSubmissions: 2,
        reviewsCount: 2,
        checkinsCount: 1,
      }),
      [],
    );
  });

  it('awards each earned badge cleanly from real activity counts', () => {
    const badges = computeSpotterBadges({
      isPioneer: true,
      approvedSubmissions: 3,
      reviewsCount: 4,
      checkinsCount: 2,
    });
    assert.deepEqual(
      badges.map((b) => b.id),
      ['pioneer', 'scout', 'critic', 'on_the_ground'],
    );
  });

  it('awards individual badges independently', () => {
    assert.deepEqual(
      computeSpotterBadges({
        isPioneer: false,
        approvedSubmissions: 0,
        reviewsCount: 3,
        checkinsCount: 2,
      }).map((b) => b.id),
      ['critic', 'on_the_ground'],
    );
  });
});
