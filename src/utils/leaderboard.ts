import { resolveAvatarId } from './avatars.ts';
import { computeSpotterBadges, type SpotterBadge } from './badges.ts';

export interface RawLeaderboardRow {
  id: number | string;
  displayName: string;
  avatarId: string | null;
  approvedSubmissions: number;
  reviewsCount: number;
  checkinsCount?: number;
  isPioneer?: boolean;
}

export interface LeaderboardEntry {
  id: string;
  display_name: string;
  avatar_id: string;
  approved_submissions: number;
  reviews_count: number;
  total_score: number;
  rank: number;
  badges: SpotterBadge[];
}

export const SUBMISSION_SCORE_WEIGHT = 3;
export const REVIEW_SCORE_WEIGHT = 1;

export function computeSpotterScore(approvedSubmissions: number, reviewsCount: number): number {
  const safeSubs = Number.isFinite(approvedSubmissions) && approvedSubmissions > 0 ? Math.floor(approvedSubmissions) : 0;
  const safeRevs = Number.isFinite(reviewsCount) && reviewsCount > 0 ? Math.floor(reviewsCount) : 0;
  return safeSubs * SUBMISSION_SCORE_WEIGHT + safeRevs * REVIEW_SCORE_WEIGHT;
}

/**
 * Pure public leaderboard ranker:
 * - Filters out zero-activity users
 * - Scores by (approved_submissions * 3) + reviews_count
 * - Sorts by total_score desc, reviews_count desc, approved_submissions desc, display_name asc
 * - Assigns sequential 1-based ranks and caps to `limit` (default 10)
 * - Emits strictly public-safe fields (never emails or internal secrets)
 */
export function buildLeaderboardEntries(
  rows: RawLeaderboardRow[],
  limit = 10,
): LeaderboardEntry[] {
  const normalized = rows
    .map((row) => {
      const approved = Math.max(0, Math.floor(Number(row.approvedSubmissions) || 0));
      const reviews = Math.max(0, Math.floor(Number(row.reviewsCount) || 0));
      const checkins = Math.max(0, Math.floor(Number(row.checkinsCount) || 0));
      const id = String(row.id);
      const displayName = row.displayName.trim() || 'Spotter';
      return {
        id,
        display_name: displayName,
        avatar_id: resolveAvatarId(row.avatarId, id),
        approved_submissions: approved,
        reviews_count: reviews,
        total_score: computeSpotterScore(approved, reviews),
        badges: computeSpotterBadges({
          isPioneer: Boolean(row.isPioneer),
          approvedSubmissions: approved,
          reviewsCount: reviews,
          checkinsCount: checkins,
        }),
      };
    })
    .filter((entry) => entry.approved_submissions > 0 || entry.reviews_count > 0);

  normalized.sort((a, b) => {
    if (b.total_score !== a.total_score) return b.total_score - a.total_score;
    if (b.reviews_count !== a.reviews_count) return b.reviews_count - a.reviews_count;
    if (b.approved_submissions !== a.approved_submissions) {
      return b.approved_submissions - a.approved_submissions;
    }
    return a.display_name.localeCompare(b.display_name);
  });

  const safeLimit = Math.max(1, Math.min(50, Math.floor(limit)));
  return normalized.slice(0, safeLimit).map((entry, idx) => ({
    ...entry,
    rank: idx + 1,
  }));
}
