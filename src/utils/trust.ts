import type { DataSource, Spot, VerificationStatus } from '../types/spot';

export interface TrustSignalsSummary {
  status: VerificationStatus;
  badgeLabel: string;
  badgeTooltip: string;
  sourceLabel: string;
  freshnessLabel: string;
  isStale: boolean;
  isLimeHighlighted: boolean;
  studentRatingAvg: number | null;
  studentReviewCount: number;
}

const STALE_THRESHOLD_DAYS = 180;
const MS_PER_DAY = 1000 * 60 * 60 * 24;

export function getVerificationLabel(status: VerificationStatus): string {
  switch (status) {
    case 'scout_verified':
      return 'TAR Verified ✓';
    case 'community_reviewed':
      return 'Community Reviewed';
    case 'unverified':
      return 'Unverified';
    case 'placeholder':
      return 'Placeholder · Unverified';
  }
}

export function getVerificationTooltip(status: VerificationStatus): string {
  switch (status) {
    case 'scout_verified':
      return 'TAR (Team Approved Recommendation) — physically visited and photo-confirmed by the Spot Discovery team or a trusted campus scout.';
    case 'community_reviewed':
      return 'Backed by reviews from two or more distinct student accounts with visit dates.';
    case 'unverified':
      return 'Newly approved submission awaiting independent student or team confirmation.';
    case 'placeholder':
      return 'Sample placeholder entry used during development. Not yet verified by the team.';
  }
}

export function getDataSourceLabel(source: DataSource): string {
  switch (source) {
    case 'campus_scout':
      return 'Team / Campus Scout Check';
    case 'community_submitted':
      return 'Student Community Submission';
    case 'google_places_live':
      return 'Google Places (Live)';
    case 'placeholder_seed':
      return 'Sample Placeholder Seed';
  }
}

export function computeFreshness(
  lastConfirmedOpenAt: string | null,
  nowMs: number = Date.now(),
): { label: string; isStale: boolean } {
  if (!lastConfirmedOpenAt) {
    return { label: 'Not yet verified open', isStale: true };
  }
  const parsed = Date.parse(lastConfirmedOpenAt);
  if (Number.isNaN(parsed)) {
    return { label: 'Date unavailable', isStale: true };
  }
  const daysAgo = Math.max(0, Math.floor((nowMs - parsed) / MS_PER_DAY));
  if (daysAgo === 0) {
    return { label: 'Confirmed open today', isStale: false };
  }
  if (daysAgo === 1) {
    return { label: 'Confirmed open yesterday', isStale: false };
  }
  if (daysAgo > STALE_THRESHOLD_DAYS) {
    return { label: `Needs re-check (${daysAgo}d ago)`, isStale: true };
  }
  return { label: `Confirmed open ${daysAgo}d ago`, isStale: false };
}

/**
 * Computes transparent TAR (Team Approved Recommendation) and freshness signals from factual spot records.
 * Never fabricates scores, weights, or official quality claims.
 */
export function buildTrustSignals(spot: Spot, nowMs: number = Date.now()): TrustSignalsSummary {
  const freshness = computeFreshness(spot.lastConfirmedOpenAt, nowMs);
  const reviewCount = spot.reviews.length;
  const studentRatingAvg =
    reviewCount > 0
      ? Math.round((spot.reviews.reduce((sum, r) => sum + r.rating, 0) / reviewCount) * 10) / 10
      : null;

  return {
    status: spot.verificationStatus,
    badgeLabel: getVerificationLabel(spot.verificationStatus),
    badgeTooltip: getVerificationTooltip(spot.verificationStatus),
    sourceLabel: getDataSourceLabel(spot.source),
    freshnessLabel: freshness.label,
    isStale: freshness.isStale,
    isLimeHighlighted: spot.verificationStatus === 'scout_verified',
    studentRatingAvg,
    studentReviewCount: reviewCount,
  };
}
