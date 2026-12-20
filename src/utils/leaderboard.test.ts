import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLeaderboardEntries,
  computeSpotterScore,
} from './leaderboard.ts';

describe('leaderboard scoring and ranking', () => {
  it('computes score using approved_submissions * 3 + reviews_count', () => {
    assert.equal(computeSpotterScore(0, 0), 0);
    assert.equal(computeSpotterScore(2, 5), 11);
    assert.equal(computeSpotterScore(1, 0), 3);
    assert.equal(computeSpotterScore(-2, 3), 3);
  });

  it('ranks by score desc, then reviews desc, then submissions desc, then display_name asc', () => {
    const ranked = buildLeaderboardEntries([
      { id: 1, displayName: 'Riya', avatarId: 'prism_lens', approvedSubmissions: 2, reviewsCount: 1 }, // 7
      { id: 2, displayName: 'Arjun', avatarId: 'night_rider', approvedSubmissions: 1, reviewsCount: 4 }, // 7 (more reviews wins tie!)
      { id: 3, displayName: 'Kabir', avatarId: 'sunset_compass', approvedSubmissions: 3, reviewsCount: 2 }, // 11
      { id: 4, displayName: 'Inactive User', avatarId: null, approvedSubmissions: 0, reviewsCount: 0 }, // excluded
      { id: 5, displayName: 'Meera', avatarId: null, approvedSubmissions: 0, reviewsCount: 3 }, // 3
      { id: 6, displayName: 'Dev', avatarId: 'wave_crest', approvedSubmissions: 1, reviewsCount: 0 }, // 3 (0 reviews < 3 reviews)
    ]);

    assert.equal(ranked.length, 5);
    assert.deepEqual(
      ranked.map((r) => [r.rank, r.display_name, r.total_score]),
      [
        [1, 'Kabir', 11],
        [2, 'Arjun', 7],
        [3, 'Riya', 7],
        [4, 'Meera', 3],
        [5, 'Dev', 3],
      ],
    );
  });

  it('caps output to limit and emits strictly public-safe fields including badges', () => {
    const many = Array.from({ length: 14 }, (_, i) => ({
      id: i + 1,
      displayName: `Spotter ${i + 1}`,
      avatarId: 'drift_bolt',
      approvedSubmissions: i === 0 ? 3 : 1,
      reviewsCount: i,
      checkinsCount: i === 0 ? 2 : 0,
      isPioneer: i === 0,
    }));

    const top10 = buildLeaderboardEntries(many, 10);
    assert.equal(top10.length, 10);
    assert.equal(top10[0].rank, 1);
    assert.equal(top10[9].rank, 10);

    const keys = Object.keys(top10[0]).sort();
    assert.deepEqual(keys, [
      'approved_submissions',
      'avatar_id',
      'badges',
      'display_name',
      'id',
      'rank',
      'reviews_count',
      'total_score',
    ]);
    const pioneerEntry = top10.find((item) => item.display_name === 'Spotter 1');
    assert.ok(pioneerEntry);
    assert.deepEqual(
      pioneerEntry.badges.map((b) => b.id),
      ['pioneer', 'scout', 'on_the_ground'],
    );
  });
});
