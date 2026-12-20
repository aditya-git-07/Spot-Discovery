/**
 * Contributor badges computed purely from real PostgreSQL activity (₹0 API cost).
 */

export const SPOTTER_BADGE_IDS = [
  'pioneer',
  'scout',
  'critic',
  'on_the_ground',
] as const;

export type SpotterBadgeId = (typeof SPOTTER_BADGE_IDS)[number];

export interface SpotterBadge {
  id: SpotterBadgeId;
  label: string;
  description: string;
  accent: 'lime' | 'coral' | 'sky' | 'amber';
}

export const SPOTTER_BADGE_CATALOG: Record<SpotterBadgeId, SpotterBadge> = {
  pioneer: {
    id: 'pioneer',
    label: 'Pioneer',
    description: 'Submitted the first published spot in a city',
    accent: 'lime',
  },
  scout: {
    id: 'scout',
    label: 'Scout',
    description: '3+ published spots added to the map',
    accent: 'sky',
  },
  critic: {
    id: 'critic',
    label: 'Critic',
    description: '3+ student reviews posted',
    accent: 'coral',
  },
  on_the_ground: {
    id: 'on_the_ground',
    label: 'On the Ground',
    description: '2+ live condition check-ins posted',
    accent: 'amber',
  },
};

export interface BadgeEligibilityInput {
  isPioneer: boolean;
  approvedSubmissions: number;
  reviewsCount: number;
  checkinsCount: number;
}

export function computeSpotterBadges(input: BadgeEligibilityInput): SpotterBadge[] {
  const badges: SpotterBadge[] = [];
  const subs = Math.max(0, Math.floor(Number(input.approvedSubmissions) || 0));
  const revs = Math.max(0, Math.floor(Number(input.reviewsCount) || 0));
  const checkins = Math.max(0, Math.floor(Number(input.checkinsCount) || 0));

  if (input.isPioneer) {
    badges.push(SPOTTER_BADGE_CATALOG.pioneer);
  }
  if (subs >= 3) {
    badges.push(SPOTTER_BADGE_CATALOG.scout);
  }
  if (revs >= 3) {
    badges.push(SPOTTER_BADGE_CATALOG.critic);
  }
  if (checkins >= 2) {
    badges.push(SPOTTER_BADGE_CATALOG.on_the_ground);
  }

  return badges;
}
