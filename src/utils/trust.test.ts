import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTrustSignals,
  computeFreshness,
  getVerificationLabel,
  getVerificationTooltip,
} from './trust';
import { PLACEHOLDER_SPOTS } from '../data/placeholderSpots';

test('getVerificationLabel returns exact TAR labels without opaque scores', () => {
  assert.equal(getVerificationLabel('scout_verified'), 'TAR Verified ✓');
  assert.equal(getVerificationLabel('community_reviewed'), 'Community Reviewed');
  assert.equal(getVerificationLabel('unverified'), 'Unverified');
  assert.equal(getVerificationLabel('placeholder'), 'Placeholder · Unverified');
  assert.match(getVerificationTooltip('scout_verified'), /Team Approved Recommendation/);
});

test('computeFreshness marks null or >180-day records as stale', () => {
  const now = Date.parse('2026-12-18T12:00:00Z');
  assert.deepEqual(computeFreshness(null, now), { label: 'Not yet verified open', isStale: true });

  const fresh = computeFreshness('2026-12-08T12:00:00Z', now);
  assert.equal(fresh.isStale, false);
  assert.equal(fresh.label, 'Confirmed open 10d ago');

  const stale = computeFreshness('2026-01-01T12:00:00Z', now);
  assert.equal(stale.isStale, true);
  assert.match(stale.label, /Needs re-check/);
});

test('buildTrustSignals highlights only scout_verified and keeps empty reviews null', () => {
  const placeholder = PLACEHOLDER_SPOTS[0];
  const signals = buildTrustSignals(placeholder);
  assert.equal(signals.status, 'placeholder');
  assert.equal(signals.isLimeHighlighted, false);
  assert.equal(signals.studentRatingAvg, null);
  assert.equal(signals.studentReviewCount, 0);

  const verified = {
    ...placeholder,
    verificationStatus: 'scout_verified' as const,
    lastConfirmedOpenAt: '2026-12-18T00:00:00Z',
    reviews: [
      {
        id: 'r1',
        spotId: placeholder.id,
        authorHandle: '@test',
        rating: 4,
        body: 'Solid sunset view',
        visitDate: '2026-12-15',
        tags: [],
        hasPhoto: true,
        stillOpenVote: true,
        createdAt: '2026-12-15T12:00:00Z',
        isPlaceholder: true,
      },
      {
        id: 'r2',
        spotId: placeholder.id,
        authorHandle: '@test2',
        rating: 5,
        body: 'Quiet on weekdays',
        visitDate: '2026-12-16',
        tags: [],
        hasPhoto: false,
        stillOpenVote: true,
        createdAt: '2026-12-16T12:00:00Z',
        isPlaceholder: true,
      },
    ],
  };
  const verifiedSignals = buildTrustSignals(verified, Date.parse('2026-12-18T12:00:00Z'));
  assert.equal(verifiedSignals.isLimeHighlighted, true);
  assert.match(verifiedSignals.badgeTooltip, /Team Approved Recommendation/);
  assert.equal(verifiedSignals.studentRatingAvg, 4.5);
  assert.equal(verifiedSignals.studentReviewCount, 2);
});
