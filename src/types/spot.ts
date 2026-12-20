/**
 * Core domain types for Spot Discovery.
 * Shared across the React frontend and Express API layer so schema changes
 * stay synchronized and easy to migrate to PostgreSQL / PostGIS later.
 */

export type BudgetTier =
  | 'free'
  | 'under_200'
  | '200_500'
  | '500_1500'
  | '1500_plus';

export type TravelMode =
  | 'walk'
  | 'bike'
  | 'metro'
  | 'train'
  | 'bus'
  | 'car';

/**
 * Transparent TAR (Team Approved Recommendation) verification tiers.
 * Never blended into an opaque numerical score.
 */
export type VerificationStatus =
  | 'placeholder'
  | 'unverified'
  | 'community_reviewed'
  | 'scout_verified';

export type DataSource =
  | 'placeholder_seed'
  | 'community_submitted'
  | 'campus_scout'
  | 'google_places_live';

export type PublishStatus = 'pending' | 'published' | 'rejected' | 'closed' | 'archived';

export type SpotSortOption = 'nearest' | 'trending' | 'newest' | 'budget';

export interface RegionAnchor {
  id: string;
  slug: string;
  name: string;
  shortLabel: string;
  city: string;
  lat: number;
  lng: number;
  isDefault: boolean;
  isActive: boolean;
}

export interface SpotCategory {
  id: string;
  slug: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
}

export interface SpotPhoto {
  id: string;
  /** Local asset path during UI build, or object storage URL in production. */
  url: string;
  alt: string;
  caption?: string;
  creditLabel: string;
  source: DataSource;
  isCover: boolean;
}

export interface SpotCheckpoint {
  step_order: number;
  title: string;
  instruction: string;
  maps_link?: string | null;
  lat?: number | null;
  lng?: number | null;
}

export interface SpotReview {
  id: string;
  spotId: string;
  authorHandle: string;
  rating: number;
  body: string;
  visitDate: string;
  tags: string[];
  hasPhoto: boolean;
  stillOpenVote: boolean;
  createdAt: string;
  isPlaceholder: boolean;
}

export interface Spot {
  id: string;
  slug: string;
  regionId: string;
  name: string;
  summary: string;
  description: string;
  categorySlugs: string[];
  vibeTags: string[];
  lat: number;
  lng: number;
  locality: string;
  /** Nullable Google Place ID only — safe to store per Google Maps ToS. */
  googlePlaceId: string | null;
  budgetTier: BudgetTier;
  estimatedSpendText: string;
  entryFeeText: string | null;
  openingHoursText: string | null;
  bestTimeToVisit: string;
  recommendedModes: TravelMode[];
  transitNote: string;
  accessibilityNote: string;
  safetyWarning: string | null;
  isTrending: boolean;
  isGoldenHour: boolean;
  verificationStatus: VerificationStatus;
  publishStatus: PublishStatus;
  source: DataSource;
  isPlaceholder: boolean;
  lastConfirmedOpenAt: string | null;
  createdAt: string;
  photos: SpotPhoto[];
  reviews: SpotReview[];
  /** Live third-party values are never permanently cached; kept null until fetched live. */
  googleRatingLive: number | null;
  googleReviewCountLive: number | null;
  /** Manually entered Google Maps rating (Option A — zero API cost). */
  googleRating?: number | null;
  googleReviewCount?: number | null;
  /** Nearest cached station within 2 km (never fetched via Overpass during feed loads). */
  nearestTransit?: NearestTransitSummary | null;
  /** All distinct cached station types within 2 km (for multi-select transit filtering). */
  transitTypesWithin2km?: StationType[];
  /** All cached stations linked within 2 km (powers dynamic Near Station dropdown). */
  linkedStationsWithin2km?: LinkedStationRef[];
  /** Live consensus summary from recent student condition check-ins. */
  latestCheckin?: SpotCheckinSummary | null;
  /** Ordered route waypoints / landmarks for hard-to-find spots. */
  checkpoints?: SpotCheckpoint[];
  /** Potheri → Spot → Back survival & freshness details (all optional/nullable). */
  returnDeadline?: string | null;
  roundTripBudgetPp?: string | null;
  mobileSignal?: MobileSignal | null;
  shadeSeating?: ShadeSeating | null;
  waterWashroom?: WaterWashroom | null;
  sunsetSafety?: SunsetSafety | null;
  lastVerifiedAt?: string | null;
  seasonStatusNote?: string | null;
  quickTags?: string[];
}

export type MobileSignal = 'Strong' | 'Patchy' | 'None';
export type ShadeSeating = 'Good' | 'Limited' | 'None';
export type WaterWashroom = 'Available' | 'Nearby only' | 'None';
export type SunsetSafety = 'Safe after dusk' | 'Leave by sunset' | 'Group only';
export type GuestTipType = 'still_good' | 'dry_closed' | 'crowded' | 'outdated_fare';
export type TripIntentFilter = 'under_200' | 'easy_transit' | 'sunset' | 'sunrise';

export type StationType = 'metro' | 'suburban_train' | 'railway';

export type TransitFilterValue = 'any' | StationType;

export type ProximityTier = 'very_close' | 'nearby' | 'accessible' | 'far';

export type TransitDistanceSource = 'haversine_est' | 'osrm_walk' | 'google_walk';

export interface NearestTransitSummary {
  stationId: string;
  name: string;
  stationType: StationType;
  distanceMeters: number;
  walkMinutesEst: number;
  proximityTier: Exclude<ProximityTier, 'far'>;
  proximityLabel: string;
}

export interface LinkedStationRef {
  stationId: string;
  name: string;
  stationType: StationType;
  distanceMeters: number;
}

export type CheckinStatus = 'open_chill' | 'crowded' | 'gate_closed' | 'road_rough';

export interface SpotCheckinSummary {
  status: CheckinStatus;
  label: string;
  tone: 'lime' | 'amber' | 'coral' | 'slate';
  count: number;
  recentWindowCount: number;
  latestAt: string;
  relativeTime: string;
  summaryText: string;
}

export interface TransitStationLink {
  stationId: string;
  osmId: string;
  name: string;
  stationType: StationType;
  lat: number;
  lng: number;
  locality: string | null;
  operator: string | null;
  network: string | null;
  source: string;
  distanceMeters: number;
  walkMinutesEst: number;
  distanceSource: TransitDistanceSource;
  proximityTier: ProximityTier;
  proximityLabel: string | null;
  lastFetchedAt: string;
  directionsUrl: string;
}

export interface NearbyTransitCandidate {
  osmId: string;
  name: string;
  stationType: StationType;
  lat: number;
  lng: number;
  locality: string | null;
  operator: string | null;
  network: string | null;
  distanceMeters: number;
  walkMinutesEst: number;
  autoMinutesEst: number;
  proximityTier: ProximityTier;
  proximityLabel: string | null;
  directionsUrl: string;
}

export interface SpotWithDistance extends Spot {
  distanceKm: number;
}

export interface SpotFilters {
  query: string;
  categorySlug: string;
  budgetTier: BudgetTier | 'all';
  maxDistanceKm: number | null;
  travelMode: TravelMode | 'all';
  verifiedOnly: boolean;
  goldenHourOnly: boolean;
  /** Empty array = no transit filter; ['any'] = any station <= 2 km; or specific station types. */
  transitTypes: TransitFilterValue[];
  /** Optional specific cached transit station ID to filter Discover & Map spots strictly. */
  stationId: string | null;
  /** Optional quick trip-intent chip filter for Feed & Map views. */
  intent: TripIntentFilter | null;
  sortBy: SpotSortOption;
}

export const BUDGET_LABELS: Record<BudgetTier, string> = {
  free: 'Free',
  under_200: 'Under ₹200',
  '200_500': '₹200–₹500',
  '500_1500': '₹500–₹1,500',
  '1500_plus': '₹1,500+',
};

export const BUDGET_ORDER: Record<BudgetTier, number> = {
  free: 0,
  under_200: 1,
  '200_500': 2,
  '500_1500': 3,
  '1500_plus': 4,
};

export const TRAVEL_MODE_LABELS: Record<TravelMode, string> = {
  walk: 'Walk',
  bike: 'Bike',
  metro: 'Metro',
  train: 'Suburban Train',
  bus: 'Bus',
  car: 'Auto / Cab',
};
