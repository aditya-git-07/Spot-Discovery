import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  auditLogs,
  bookmarks,
  categories,
  regions,
  reports,
  reviews,
  spotCheckins,
  spotGuestTips,
  spotPhotos,
  spots,
  spotTransitLinks,
  transitStations,
  users,
} from './schema.ts';
import type {
  BudgetTier,
  DataSource,
  GuestTipType,
  LinkedStationRef,
  MobileSignal,
  NearestTransitSummary,
  ProximityTier,
  PublishStatus,
  RegionAnchor,
  ShadeSeating,
  Spot,
  SpotCategory,
  SpotCheckinSummary,
  SpotCheckpoint,
  SpotFilters,
  SpotPhoto,
  SpotReview,
  SpotWithDistance,
  StationType,
  SunsetSafety,
  TransitDistanceSource,
  TransitStationLink,
  TravelMode,
  VerificationStatus,
  WaterWashroom,
} from '../types/spot.ts';
import { BUDGET_LABELS } from '../types/spot.ts';
import { computeSpotterBadges, type SpotterBadge } from '../utils/badges.ts';
import { computeCheckinConsensus } from '../utils/checkins.ts';
import { normalizeCheckpoints } from '../utils/checkpoints.ts';
import { findPotentialDuplicates } from '../utils/duplicates.ts';
import { attachDistance, DEFAULT_FILTERS, filterAndSortSpots } from '../utils/filters.ts';
import {
  buildWalkingDirectionsUrl,
  calculateDistanceMeters,
  estimateWalkMinutes,
} from '../utils/geo.ts';
import {
  OVERPASS_FALLBACK_RADIUS_METERS,
  OVERPASS_FETCH_RADIUS_METERS,
  PROXIMITY_LABELS,
  TRANSIT_CACHE_TTL_MS,
  TRANSIT_THRESHOLDS_METERS,
  getProximityLabel,
  getProximityTier,
} from '../utils/transit.ts';
import { fetchNearbyStationsWithFallback } from '../services/overpass.ts';
import { normalizeQuickTags, parseOptionalDate } from '../utils/survival.ts';
import type {
  AdminPhotoUploadInput,
  AdminUpdateSpotInput,
  GuestTipSubmissionInput,
  ModerateSpotInput,
  ProfileUpdateInput,
  ReportSubmissionInput,
  ResolveGuestTipInput,
  ResolveReportInput,
  ReviewSubmissionInput,
  SpotCheckinInput,
  SpotSubmissionInput,
} from '../utils/validation.ts';
import {
  ensureAssignedAvatarId,
  pickRandomAvatarId,
  resolveAvatarId,
  type AvatarId,
} from '../utils/avatars.ts';
import {
  buildLeaderboardEntries,
  type LeaderboardEntry,
} from '../utils/leaderboard.ts';

import {
  isVerifiedInitialAdmin,
  resolveSyncedRole,
  type AppUserRole,
} from '../utils/authRole.ts';

export type UserRole = AppUserRole;

export interface AppUser {
  id: number;
  uid: string;
  email: string;
  handle: string;
  displayName: string;
  avatarUrl: string | null;
  avatarId: AvatarId;
  role: UserRole;
  isCampusVerified: boolean;
}

export interface AuthTokenClaims {
  uid: string;
  email?: string;
  email_verified?: boolean;
  signInProvider?: string;
  name?: string;
  picture?: string;
}

export class AppError extends Error {
  readonly status: number;

  constructor(status: number, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'AppError';
    this.status = status;
  }
}


function parsePositiveInt(raw: string, label: string): number {
  if (!/^\d+$/.test(raw)) {
    throw new AppError(400, `Invalid ${label}.`);
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new AppError(400, `Invalid ${label}.`);
  }
  return value;
}

function slugifyName(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const suffix = Math.random().toString(36).slice(2, 8);
  return `${base || 'spot'}-${suffix}`;
}

function deriveHandle(email: string, uid: string): string {
  const prefix = email
    .split('@')[0]
    ?.toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 18);
  const suffix = uid.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'user';
  return `${prefix || 'explorer'}_${suffix}`;
}

function mapRegionRow(row: typeof regions.$inferSelect): RegionAnchor {
  return {
    id: String(row.id),
    slug: row.slug,
    name: row.name,
    shortLabel: row.shortLabel,
    city: row.city,
    lat: row.lat,
    lng: row.lng,
    isDefault: row.isDefault,
    isActive: row.isActive,
  };
}

function mapCategoryRow(row: typeof categories.$inferSelect): SpotCategory {
  return {
    id: String(row.id),
    slug: row.slug,
    name: row.name,
    sortOrder: row.sortOrder,
    isActive: row.isActive,
  };
}

function mapPhotoRow(row: typeof spotPhotos.$inferSelect): SpotPhoto {
  return {
    id: String(row.id),
    url: row.url,
    alt: row.alt,
    caption: row.caption ?? undefined,
    creditLabel: row.creditLabel,
    source: row.source as DataSource,
    isCover: row.isCover,
  };
}

function mapReviewRow(row: typeof reviews.$inferSelect): SpotReview {
  return {
    id: String(row.id),
    spotId: String(row.spotId),
    authorHandle: row.authorHandle,
    rating: row.rating,
    body: row.body,
    visitDate: row.visitDate,
    tags: Array.isArray(row.tags) ? row.tags : [],
    hasPhoto: row.hasPhoto,
    stillOpenVote: row.stillOpenVote,
    createdAt: row.createdAt.toISOString(),
    isPlaceholder: false,
  };
}

function mapSpotRow(
  row: typeof spots.$inferSelect,
  photos: SpotPhoto[],
  spotReviews: SpotReview[],
): Spot {
  return {
    id: String(row.id),
    slug: row.slug,
    regionId: String(row.regionId),
    name: row.name,
    summary: row.summary,
    description: row.description,
    categorySlugs: Array.isArray(row.categorySlugs) ? row.categorySlugs : [],
    vibeTags: Array.isArray(row.vibeTags) ? row.vibeTags : [],
    lat: row.lat,
    lng: row.lng,
    locality: row.locality,
    googlePlaceId: row.googlePlaceId,
    budgetTier: row.budgetTier as BudgetTier,
    estimatedSpendText: row.estimatedSpendText,
    entryFeeText: row.entryFeeText,
    openingHoursText: row.openingHoursText,
    bestTimeToVisit: row.bestTimeToVisit,
    recommendedModes: (Array.isArray(row.recommendedModes)
      ? row.recommendedModes
      : ['bike']) as TravelMode[],
    transitNote: row.transitNote,
    accessibilityNote: row.accessibilityNote,
    safetyWarning: row.safetyWarning,
    checkpoints: Array.isArray(row.checkpoints) ? (row.checkpoints as SpotCheckpoint[]) : [],
    isTrending: row.isTrending,
    isGoldenHour: row.isGoldenHour,
    verificationStatus: row.verificationStatus as VerificationStatus,
    publishStatus: row.publishStatus as PublishStatus,
    source: row.source as DataSource,
    isPlaceholder: row.isPlaceholder,
    lastConfirmedOpenAt: row.lastConfirmedOpenAt ? row.lastConfirmedOpenAt.toISOString() : null,
    lastVerifiedAt: row.lastVerifiedAt ? row.lastVerifiedAt.toISOString() : null,
    returnDeadline: row.returnDeadline ?? null,
    roundTripBudgetPp: row.roundTripBudgetPp ?? null,
    mobileSignal: (row.mobileSignal as MobileSignal | null) ?? null,
    shadeSeating: (row.shadeSeating as ShadeSeating | null) ?? null,
    waterWashroom: (row.waterWashroom as WaterWashroom | null) ?? null,
    sunsetSafety: (row.sunsetSafety as SunsetSafety | null) ?? null,
    seasonStatusNote: row.seasonStatusNote ?? null,
    quickTags: Array.isArray(row.quickTags) ? row.quickTags : [],
    createdAt: row.createdAt.toISOString(),
    photos,
    reviews: spotReviews,
    googleRatingLive: null,
    googleReviewCountLive: null,
    googleRating: row.googleRating !== null ? Math.round(row.googleRating * 10) / 10 : null,
    googleReviewCount: row.googleReviewCount ?? null,
  };
}

function mapUserRow(row: typeof users.$inferSelect): AppUser {
  return {
    id: row.id,
    uid: row.uid,
    email: row.email,
    handle: row.handle,
    displayName: row.displayName,
    avatarUrl: row.avatarUrl,
    avatarId: resolveAvatarId(row.avatarId, String(row.id)),
    role: row.role as UserRole,
    isCampusVerified: row.isCampusVerified,
  };
}

export async function upsertUserFromAuth(claims: AuthTokenClaims): Promise<AppUser> {
  try {
    const email = (claims.email ?? `${claims.uid}@unknown.local`).trim().toLowerCase();
    const roleClaims = {
      email,
      email_verified: claims.email_verified,
      signInProvider: claims.signInProvider,
    };
    const isVerified = claims.email_verified === true || claims.signInProvider === 'google.com';
    const initialAdminEnv = process.env['INITIAL_ADMIN_EMAIL'];
    const isInitialAdmin = isVerifiedInitialAdmin(roleClaims, initialAdminEnv);
    const defaultDisplayName = (claims.name?.trim() || email.split('@')[0] || 'Student Explorer').slice(
      0,
      40,
    );
    const avatarUrl =
      typeof claims.picture === 'string' && claims.picture.startsWith('https://')
        ? claims.picture
        : null;

    const [existing] = await db.select().from(users).where(eq(users.uid, claims.uid)).limit(1);

    if (existing) {
      const nextRole = resolveSyncedRole(existing.role as UserRole, roleClaims, initialAdminEnv);
      const nextAvatarId = ensureAssignedAvatarId(existing.avatarId);
      const preservedDisplayName = existing.displayName?.trim() || defaultDisplayName;
      const [updated] = await db
        .update(users)
        .set({
          email,
          displayName: preservedDisplayName,
          avatarUrl,
          avatarId: nextAvatarId,
          role: nextRole,
          updatedAt: new Date(),
        })
        .where(eq(users.id, existing.id))
        .returning();
      return mapUserRow(updated);
    }

    const defaultRegionRows = await db
      .select({ id: regions.id })
      .from(regions)
      .where(eq(regions.isDefault, true))
      .limit(1);

    const handle = deriveHandle(email, claims.uid);
    const isCampusVerified = isVerified && email.endsWith('@srmist.edu.in');
    const assignedAvatarId = pickRandomAvatarId();

    await db
      .insert(users)
      .values({
        uid: claims.uid,
        email,
        handle,
        displayName: defaultDisplayName,
        avatarUrl,
        avatarId: assignedAvatarId,
        role: resolveSyncedRole(null, roleClaims, initialAdminEnv),
        isCampusVerified,
        homeRegionId: defaultRegionRows[0]?.id ?? null,
      })
      .onConflictDoNothing();

    const [created] = await db.select().from(users).where(eq(users.uid, claims.uid)).limit(1);
    if (!created) {
      throw new AppError(500, 'Could not initialize user profile.');
    }

    // Handle concurrent first-sign-in races where the winning insert missed admin promotion
    if (isInitialAdmin && created.role !== 'admin') {
      const [promoted] = await db
        .update(users)
        .set({ role: 'admin', updatedAt: new Date() })
        .where(eq(users.id, created.id))
        .returning();
      return mapUserRow(promoted ?? { ...created, role: 'admin' });
    }

    return mapUserRow(created);
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('[db error] upsertUserFromAuth:', error);
    throw new AppError(500, 'Could not load your account right now.', { cause: error });
  }
}

export async function updateUserProfile(
  userId: number,
  input: ProfileUpdateInput,
): Promise<AppUser> {
  try {
    const [updated] = await db
      .update(users)
      .set({
        displayName: input.displayName,
        avatarId: input.avatarId,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId))
      .returning();

    if (!updated) {
      throw new AppError(404, 'Account not found.');
    }
    return mapUserRow(updated);
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('[db error] updateUserProfile:', error);
    throw new AppError(500, 'Could not save your profile right now.', { cause: error });
  }
}

export async function getTopSpottersLeaderboard(
  regionSlug?: string,
  limit = 10,
): Promise<{
  items: LeaderboardEntry[];
  scope: string;
  region: RegionAnchor | null;
}> {
  try {
    const normalizedSlug =
      typeof regionSlug === 'string' && regionSlug.trim().length > 0
        ? regionSlug.trim().toLowerCase()
        : 'all';

    let targetRegion: RegionAnchor | null = null;
    if (normalizedSlug !== 'all') {
      const activeRegions = await listRegions();
      targetRegion =
        activeRegions.find(
          (r) => r.slug.toLowerCase() === normalizedSlug || r.id === normalizedSlug,
        ) ?? null;
      if (!targetRegion) {
        return { items: [], scope: normalizedSlug, region: null };
      }
    }

    const regionIdNum = targetRegion ? parsePositiveInt(targetRegion.id, 'region ID') : null;
    const regionCondition =
      regionIdNum !== null ? sql`AND s.region_id = ${regionIdNum}` : sql``;
    const spotRegionCondition =
      regionIdNum !== null ? sql`AND region_id = ${regionIdNum}` : sql``;

    const aggregatedQuery = db.execute<{
      id: number;
      display_name: string;
      avatar_id: string | null;
      approved_submissions: number;
      reviews_count: number;
      checkins_count: number;
      total_score: number;
    }>(sql`
      WITH spot_counts AS (
        SELECT
          created_by_user_id AS user_id,
          COUNT(*)::int AS approved_submissions
        FROM spots
        WHERE publish_status = 'published'
          AND created_by_user_id IS NOT NULL
          ${spotRegionCondition}
        GROUP BY created_by_user_id
      ),
      review_counts AS (
        SELECT
          r.user_id,
          COUNT(*)::int AS reviews_count
        FROM reviews r
        INNER JOIN spots s ON s.id = r.spot_id
        WHERE s.publish_status = 'published'
          ${regionCondition}
        GROUP BY r.user_id
      ),
      checkin_counts AS (
        SELECT
          c.user_id,
          COUNT(*)::int AS checkins_count
        FROM spot_checkins c
        INNER JOIN spots s ON s.id = c.spot_id
        WHERE s.publish_status = 'published'
          ${regionCondition}
        GROUP BY c.user_id
      )
      SELECT
        u.id,
        u.display_name,
        u.avatar_id,
        COALESCE(sc.approved_submissions, 0)::int AS approved_submissions,
        COALESCE(rc.reviews_count, 0)::int AS reviews_count,
        COALESCE(cc.checkins_count, 0)::int AS checkins_count,
        (COALESCE(sc.approved_submissions, 0) * 3 + COALESCE(rc.reviews_count, 0))::int AS total_score
      FROM users u
      LEFT JOIN spot_counts sc ON sc.user_id = u.id
      LEFT JOIN review_counts rc ON rc.user_id = u.id
      LEFT JOIN checkin_counts cc ON cc.user_id = u.id
      WHERE COALESCE(sc.approved_submissions, 0) > 0
         OR COALESCE(rc.reviews_count, 0) > 0
      ORDER BY
        total_score DESC,
        reviews_count DESC,
        approved_submissions DESC,
        u.display_name ASC
      LIMIT ${Math.max(1, Math.min(50, Math.floor(limit)))}
    `);

    const pioneerQuery = regionIdNum
      ? db
          .selectDistinctOn([spots.regionId], {
            regionId: spots.regionId,
            userId: spots.createdByUserId,
          })
          .from(spots)
          .where(
            and(
              eq(spots.publishStatus, 'published'),
              eq(spots.regionId, regionIdNum),
              sql`${spots.createdByUserId} IS NOT NULL`,
            ),
          )
          .orderBy(spots.regionId, asc(spots.createdAt), asc(spots.id))
      : db
          .selectDistinctOn([spots.regionId], {
            regionId: spots.regionId,
            userId: spots.createdByUserId,
          })
          .from(spots)
          .where(and(eq(spots.publishStatus, 'published'), sql`${spots.createdByUserId} IS NOT NULL`))
          .orderBy(spots.regionId, asc(spots.createdAt), asc(spots.id));

    const [aggregatedResult, pioneerRows] = await Promise.all([aggregatedQuery, pioneerQuery]);

    const pioneerUserIds = new Set<number>();
    for (const row of pioneerRows) {
      if (row.userId) pioneerUserIds.add(row.userId);
    }

    const rows = aggregatedResult.rows ?? [];
    const items = buildLeaderboardEntries(
      rows.map((u) => ({
        id: u.id,
        displayName: u.display_name,
        avatarId: u.avatar_id,
        approvedSubmissions: Number(u.approved_submissions) || 0,
        reviewsCount: Number(u.reviews_count) || 0,
        checkinsCount: Number(u.checkins_count) || 0,
        isPioneer: pioneerUserIds.has(Number(u.id)),
      })),
      limit,
    );

    return {
      items,
      scope: targetRegion ? targetRegion.slug : 'all',
      region: targetRegion,
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('[db error] getTopSpottersLeaderboard:', error);
    throw new AppError(500, 'Could not load Top Spotters right now.', { cause: error });
  }
}

export async function listRegions(): Promise<RegionAnchor[]> {
  try {
    const rows = await db
      .select()
      .from(regions)
      .where(eq(regions.isActive, true))
      .orderBy(desc(regions.isDefault), asc(regions.id));
    return rows.map(mapRegionRow);
  } catch (error) {
    console.error('[db error] listRegions:', error);
    throw new AppError(500, 'Could not load campus anchors.', { cause: error });
  }
}

export async function listCategories(): Promise<SpotCategory[]> {
  try {
    const rows = await db
      .select()
      .from(categories)
      .where(eq(categories.isActive, true))
      .orderBy(asc(categories.sortOrder), asc(categories.id));
    return rows.map(mapCategoryRow);
  } catch (error) {
    console.error('[db error] listCategories:', error);
    throw new AppError(500, 'Could not load categories.', { cause: error });
  }
}

async function hydrateSpots(
  spotRows: (typeof spots.$inferSelect)[],
  includeAllPhotos = false,
): Promise<Spot[]> {
  if (spotRows.length === 0) return [];
  const spotIds = spotRows.map((s) => s.id);

  const photoQuery = includeAllPhotos
    ? db
        .select()
        .from(spotPhotos)
        .where(inArray(spotPhotos.spotId, spotIds))
        .orderBy(desc(spotPhotos.isCover), asc(spotPhotos.id))
    : db
        .select()
        .from(spotPhotos)
        .where(and(inArray(spotPhotos.spotId, spotIds), eq(spotPhotos.status, 'approved')))
        .orderBy(desc(spotPhotos.isCover), asc(spotPhotos.id));

  const reviewQuery = db
    .select()
    .from(reviews)
    .where(inArray(reviews.spotId, spotIds))
    .orderBy(desc(reviews.createdAt));

  // Read-only nearest transit summary from PostgreSQL cache (never calls Overpass on feed loads)
  const transitQuery = db
    .select({
      spotId: spotTransitLinks.spotId,
      stationId: transitStations.id,
      name: transitStations.name,
      stationType: transitStations.stationType,
      distanceMeters: spotTransitLinks.distanceMeters,
      walkMinutesEst: spotTransitLinks.walkMinutesEst,
      proximityTier: spotTransitLinks.proximityTier,
    })
    .from(spotTransitLinks)
    .innerJoin(transitStations, eq(spotTransitLinks.stationId, transitStations.id))
    .where(
      and(
        inArray(spotTransitLinks.spotId, spotIds),
        sql`${spotTransitLinks.distanceMeters} <= ${TRANSIT_THRESHOLDS_METERS.accessible}`,
      ),
    )
    .orderBy(asc(spotTransitLinks.distanceMeters));

  const checkinQuery = db
    .select({
      spotId: spotCheckins.spotId,
      status: spotCheckins.status,
      createdAt: spotCheckins.createdAt,
    })
    .from(spotCheckins)
    .where(inArray(spotCheckins.spotId, spotIds))
    .orderBy(desc(spotCheckins.createdAt));

  const [photoRows, reviewRows, transitRows, checkinRows] = await Promise.all([
    photoQuery,
    reviewQuery,
    transitQuery,
    checkinQuery,
  ]);

  const photosBySpot = new Map<number, SpotPhoto[]>();
  for (const photo of photoRows) {
    const list = photosBySpot.get(photo.spotId) ?? [];
    list.push(mapPhotoRow(photo));
    photosBySpot.set(photo.spotId, list);
  }

  const reviewsBySpot = new Map<number, SpotReview[]>();
  for (const review of reviewRows) {
    const list = reviewsBySpot.get(review.spotId) ?? [];
    list.push(mapReviewRow(review));
    reviewsBySpot.set(review.spotId, list);
  }

  const checkinsBySpot = new Map<number, { status: string; createdAt: Date }[]>();
  for (const checkin of checkinRows) {
    const list = checkinsBySpot.get(checkin.spotId) ?? [];
    list.push({ status: checkin.status, createdAt: checkin.createdAt });
    checkinsBySpot.set(checkin.spotId, list);
  }

  const nearestBySpot = new Map<number, NearestTransitSummary>();
  const typesBySpot = new Map<number, Set<StationType>>();
  const linkedStationsBySpot = new Map<number, LinkedStationRef[]>();
  for (const row of transitRows) {
    const tier = getProximityTier(row.distanceMeters);
    if (tier === 'far') continue;
    const stationType = row.stationType as StationType;
    let typeSet = typesBySpot.get(row.spotId);
    if (!typeSet) {
      typeSet = new Set<StationType>();
      typesBySpot.set(row.spotId, typeSet);
    }
    typeSet.add(stationType);

    let linkedList = linkedStationsBySpot.get(row.spotId);
    if (!linkedList) {
      linkedList = [];
      linkedStationsBySpot.set(row.spotId, linkedList);
    }
    linkedList.push({
      stationId: String(row.stationId),
      name: row.name,
      stationType,
      distanceMeters: row.distanceMeters,
    });

    if (!nearestBySpot.has(row.spotId)) {
      nearestBySpot.set(row.spotId, {
        stationId: String(row.stationId),
        name: row.name,
        stationType,
        distanceMeters: row.distanceMeters,
        walkMinutesEst: row.walkMinutesEst,
        proximityTier: tier,
        proximityLabel: PROXIMITY_LABELS[tier],
      });
    }
  }

  return spotRows.map((row) => ({
    ...mapSpotRow(row, photosBySpot.get(row.id) ?? [], reviewsBySpot.get(row.id) ?? []),
    nearestTransit: nearestBySpot.get(row.id) ?? null,
    transitTypesWithin2km: [...(typesBySpot.get(row.id) ?? [])],
    linkedStationsWithin2km: linkedStationsBySpot.get(row.id) ?? [],
    latestCheckin: computeCheckinConsensus(checkinsBySpot.get(row.id) ?? []),
  }));
}

export async function listPublishedSpots(
  regionSlug?: string,
  filters: SpotFilters = DEFAULT_FILTERS,
): Promise<{ anchor: RegionAnchor | null; items: SpotWithDistance[]; isPlaceholderMix: boolean }> {
  try {
    const activeRegions = await listRegions();
    const anchor =
      activeRegions.find((r) => r.slug === regionSlug) ??
      activeRegions.find((r) => r.isDefault) ??
      activeRegions[0] ??
      null;

    // Filter strictly against cached PostgreSQL transit tables (never calls Overpass on feed loads).
    const conditions = [eq(spots.publishStatus, 'published')];
    if (filters.transitTypes.length > 0) {
      if (filters.transitTypes.includes('any')) {
        conditions.push(
          sql`EXISTS (
            SELECT 1 FROM spot_transit_links stl
            INNER JOIN transit_stations ts ON ts.id = stl.station_id
            WHERE stl.spot_id = ${spots.id}
              AND stl.distance_meters <= ${TRANSIT_THRESHOLDS_METERS.accessible}
          )`,
        );
      } else {
        const specificTypes = filters.transitTypes.filter((t): t is StationType => t !== 'any');
        if (specificTypes.length > 0) {
          conditions.push(
            sql`EXISTS (
              SELECT 1 FROM spot_transit_links stl
              INNER JOIN transit_stations ts ON ts.id = stl.station_id
              WHERE stl.spot_id = ${spots.id}
                AND stl.distance_meters <= ${TRANSIT_THRESHOLDS_METERS.accessible}
                AND ts.station_type IN (${sql.join(
                  specificTypes.map((t) => sql`${t}`),
                  sql`, `,
                )})
            )`,
          );
        }
      }
    }

    if (filters.stationId && /^\d+$/.test(filters.stationId)) {
      const stationIdNum = Number(filters.stationId);
      conditions.push(
        sql`EXISTS (
          SELECT 1 FROM spot_transit_links stl
          WHERE stl.spot_id = ${spots.id}
            AND stl.station_id = ${stationIdNum}
            AND stl.distance_meters <= ${TRANSIT_THRESHOLDS_METERS.accessible}
        )`,
      );
    }

    const spotRows = await db
      .select()
      .from(spots)
      .where(and(...conditions))
      .orderBy(desc(spots.createdAt));

    const hydrated = await hydrateSpots(spotRows, false);
    const isPlaceholderMix = hydrated.length > 0 && hydrated.every((s) => s.isPlaceholder);

    if (!anchor) {
      return {
        anchor: null,
        items: hydrated.map((s) => ({ ...s, distanceKm: 0 })),
        isPlaceholderMix,
      };
    }

    const withDistance = attachDistance(hydrated, anchor);
    const filtered = filterAndSortSpots(withDistance, filters);
    return { anchor, items: filtered, isPlaceholderMix };
  } catch (error) {
    console.error('[db error] listPublishedSpots:', error);
    throw new AppError(500, 'Could not load spots right now.', { cause: error });
  }
}

export async function getSpotBySlug(slug: string): Promise<SpotWithDistance | null> {
  try {
    const activeRegions = await listRegions();
    const anchor = activeRegions.find((r) => r.isDefault) ?? activeRegions[0] ?? null;

    const [row] = await db
      .select()
      .from(spots)
      .where(and(eq(spots.slug, slug), eq(spots.publishStatus, 'published')))
      .limit(1);

    if (!row) return null;

    const [hydrated] = await hydrateSpots([row], false);
    if (!anchor) return { ...hydrated, distanceKm: 0 };
    const [enriched] = attachDistance([hydrated], anchor);
    return enriched;
  } catch (error) {
    console.error('[db error] getSpotBySlug:', error);
    throw new AppError(500, 'Could not load spot details.', { cause: error });
  }
}

export async function getUserProfileBundle(userId: number): Promise<{
  savedSpotIds: string[];
  submittedSpots: Spot[];
  reviewCount: number;
  checkinCount: number;
  badges: SpotterBadge[];
}> {
  try {
    const [bookmarkRows, submittedRows, reviewCountRows, checkinCountRows, pioneerRows] =
      await Promise.all([
        db
          .select({ spotId: bookmarks.spotId })
          .from(bookmarks)
          .where(eq(bookmarks.userId, userId))
          .orderBy(desc(bookmarks.createdAt)),
        db
          .select()
          .from(spots)
          .where(eq(spots.createdByUserId, userId))
          .orderBy(desc(spots.createdAt)),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(reviews)
          .where(eq(reviews.userId, userId)),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(spotCheckins)
          .where(eq(spotCheckins.userId, userId)),
        db
          .selectDistinctOn([spots.regionId], {
            regionId: spots.regionId,
            userId: spots.createdByUserId,
          })
          .from(spots)
          .where(and(eq(spots.publishStatus, 'published'), sql`${spots.createdByUserId} IS NOT NULL`))
          .orderBy(spots.regionId, asc(spots.createdAt), asc(spots.id)),
      ]);

    const submittedSpots = await hydrateSpots(submittedRows, true);
    const approvedSubmissions = submittedSpots.filter((s) => s.publishStatus === 'published').length;
    const reviewCount = reviewCountRows[0]?.count ?? 0;
    const checkinCount = checkinCountRows[0]?.count ?? 0;
    const isPioneer = pioneerRows.some((row) => row.userId === userId);
    const badges = computeSpotterBadges({
      isPioneer,
      approvedSubmissions,
      reviewsCount: reviewCount,
      checkinsCount: checkinCount,
    });

    return {
      savedSpotIds: bookmarkRows.map((b) => String(b.spotId)),
      submittedSpots,
      reviewCount,
      checkinCount,
      badges,
    };
  } catch (error) {
    console.error('[db error] getUserProfileBundle:', error);
    throw new AppError(500, 'Could not load your saved items.', { cause: error });
  }
}

export async function toggleBookmark(
  userId: number,
  spotIdRaw: string,
): Promise<{ saved: boolean; savedSpotIds: string[] }> {
  const spotId = parsePositiveInt(spotIdRaw, 'spot ID');

  try {
    const [spot] = await db
      .select({ id: spots.id, publishStatus: spots.publishStatus, createdByUserId: spots.createdByUserId })
      .from(spots)
      .where(eq(spots.id, spotId))
      .limit(1);

    if (!spot || (spot.publishStatus !== 'published' && spot.createdByUserId !== userId)) {
      throw new AppError(404, 'Spot not found.');
    }

    const [existing] = await db
      .select({ id: bookmarks.id })
      .from(bookmarks)
      .where(and(eq(bookmarks.userId, userId), eq(bookmarks.spotId, spotId)))
      .limit(1);

    let saved: boolean;
    if (existing) {
      await db.delete(bookmarks).where(eq(bookmarks.id, existing.id));
      saved = false;
    } else {
      await db
        .insert(bookmarks)
        .values({ userId, spotId, collectionName: 'Saved' })
        .onConflictDoNothing();
      saved = true;
    }

    const allSaved = await db
      .select({ spotId: bookmarks.spotId })
      .from(bookmarks)
      .where(eq(bookmarks.userId, userId));

    return {
      saved,
      savedSpotIds: allSaved.map((row) => String(row.spotId)),
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('[db error] toggleBookmark:', error);
    throw new AppError(500, 'Could not update bookmark.', { cause: error });
  }
}

export async function createSpotSubmission(
  user: AppUser,
  input: SpotSubmissionInput,
): Promise<Spot> {
  try {
    const regionRows = await db.select().from(regions).where(eq(regions.isActive, true));
    const region =
      regionRows.find((r) => r.slug === input.regionSlug || String(r.id) === input.regionSlug) ??
      regionRows.find((r) => r.isDefault) ??
      regionRows[0];

    if (!region) {
      throw new AppError(500, 'No active campus anchor configured.');
    }

    const [category] = await db
      .select({ slug: categories.slug })
      .from(categories)
      .where(eq(categories.slug, input.categorySlug))
      .limit(1);

    if (!category) {
      throw new AppError(400, 'Choose a valid category.');
    }

    const customLandmark = input.customTransitLandmark?.trim() ?? '';
    const mergedTransitNote =
      customLandmark &&
      !input.transitNote.toLowerCase().includes(customLandmark.toLowerCase())
        ? `${input.transitNote.trim()} · Local stop: ${customLandmark}`.slice(0, 300)
        : input.transitNote.trim();
    const selectedStations = input.selectedStations ?? [];

    const slug = slugifyName(input.name);
    const createdSpot = await db.transaction(async (tx) => {
      const now = new Date();
      const [inserted] = await tx
        .insert(spots)
        .values({
          slug,
          regionId: region.id,
          name: input.name,
          summary: input.summary,
          description: input.description,
          categorySlugs: [category.slug],
          vibeTags: [],
          lat: input.lat,
          lng: input.lng,
          locality: input.locality,
          googlePlaceId: null,
          budgetTier: input.budgetTier,
          estimatedSpendText: BUDGET_LABELS[input.budgetTier],
          entryFeeText: null,
          openingHoursText: null,
          bestTimeToVisit: input.bestTimeToVisit,
          recommendedModes: input.recommendedModes ?? ['bike'],
          transitNote: mergedTransitNote,
          accessibilityNote: input.accessibilityNote || 'Not specified yet.',
          safetyWarning: input.safetyWarning || null,
          checkpoints: input.checkpoints ? normalizeCheckpoints(input.checkpoints) : [],
          isTrending: false,
          isGoldenHour: false,
          // Always enforce pending/unverified server-side
          verificationStatus: 'unverified',
          publishStatus: 'pending',
          source: 'community_submitted',
          isPlaceholder: false,
          lastConfirmedOpenAt: null,
          lastVerifiedAt: parseOptionalDate(input.lastVerifiedAt),
          returnDeadline: input.returnDeadline?.trim() || null,
          roundTripBudgetPp: input.roundTripBudgetPp?.trim() || null,
          mobileSignal: input.mobileSignal ?? null,
          shadeSeating: input.shadeSeating ?? null,
          waterWashroom: input.waterWashroom ?? null,
          sunsetSafety: input.sunsetSafety ?? null,
          seasonStatusNote: input.seasonStatusNote?.trim() || null,
          quickTags: normalizeQuickTags(input.quickTags),
          transitLastFetchedAt: selectedStations.length > 0 ? now : null,
          createdByUserId: user.id,
        })
        .returning();

      // Persist spotter-selected nearby OSM stations directly (zero extra Overpass call!)
      for (const station of selectedStations) {
        const distanceMeters = calculateDistanceMeters(
          inserted.lat,
          inserted.lng,
          station.lat,
          station.lng,
        );
        if (!Number.isFinite(distanceMeters) || distanceMeters > OVERPASS_FALLBACK_RADIUS_METERS + 500) {
          continue;
        }
        await tx
          .insert(transitStations)
          .values({
            osmId: station.osmId,
            name: station.name,
            stationType: station.stationType,
            lat: station.lat,
            lng: station.lng,
            locality: station.locality ?? null,
            operator: station.operator ?? null,
            network: station.network ?? null,
            source: 'osm_overpass',
            rawTags: {
              name: station.name,
              ...(station.stationType === 'metro' ? { station: 'subway' } : { railway: 'station' }),
            },
            lastFetchedAt: now,
          })
          .onConflictDoUpdate({
            target: transitStations.osmId,
            set: {
              name: station.name,
              stationType: station.stationType,
              lat: station.lat,
              lng: station.lng,
              locality: station.locality ?? null,
              operator: station.operator ?? null,
              network: station.network ?? null,
              lastFetchedAt: now,
            },
          });

        const [stationRow] = await tx
          .select({ id: transitStations.id })
          .from(transitStations)
          .where(eq(transitStations.osmId, station.osmId))
          .limit(1);

        if (!stationRow) continue;

        await tx
          .insert(spotTransitLinks)
          .values({
            spotId: inserted.id,
            stationId: stationRow.id,
            distanceMeters,
            walkMinutesEst: estimateWalkMinutes(distanceMeters),
            distanceSource: 'haversine_est',
            proximityTier: getProximityTier(distanceMeters),
            lastFetchedAt: now,
          })
          .onConflictDoUpdate({
            target: [spotTransitLinks.spotId, spotTransitLinks.stationId],
            set: {
              distanceMeters,
              walkMinutesEst: estimateWalkMinutes(distanceMeters),
              distanceSource: 'haversine_est',
              proximityTier: getProximityTier(distanceMeters),
              lastFetchedAt: now,
            },
          });
      }

      const photos: SpotPhoto[] = [];
      if (input.photo?.dataUrl) {
        const [photoRow] = await tx
          .insert(spotPhotos)
          .values({
            spotId: inserted.id,
            uploadedByUserId: user.id,
            url: input.photo.dataUrl,
            alt: input.name,
            caption: null,
            creditLabel: `Submitted by @${user.handle}`,
            source: 'community_submitted',
            isCover: true,
            status: 'pending',
            width: input.photo.width ?? null,
            height: input.photo.height ?? null,
          })
          .returning();
        photos.push(mapPhotoRow(photoRow));
      }

      return mapSpotRow(inserted, photos, []);
    });

    // If the spotter didn't pick stations explicitly, kick off a non-blocking Overpass lookup
    if (selectedStations.length === 0) {
      const numericId = Number(createdSpot.id);
      if (Number.isInteger(numericId) && numericId > 0) {
        void syncSpotTransitFromOverpass(numericId, createdSpot.lat, createdSpot.lng).catch((err) => {
          console.warn(
            '[transit auto-sync on create]',
            err instanceof Error ? err.message : err,
          );
        });
      }
    }

    return createdSpot;
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('[db error] createSpotSubmission:', error);
    throw new AppError(500, 'Could not submit this spot right now.', { cause: error });
  }
}

export async function upsertReview(
  user: AppUser,
  spotIdRaw: string,
  input: ReviewSubmissionInput,
): Promise<{ review: SpotReview; verificationStatus: VerificationStatus; lastConfirmedOpenAt: string | null }> {
  const spotId = parsePositiveInt(spotIdRaw, 'spot ID');

  try {
    const result = await db.transaction(async (tx) => {
      const [spot] = await tx
        .select()
        .from(spots)
        .where(and(eq(spots.id, spotId), eq(spots.publishStatus, 'published')))
        .limit(1);

      if (!spot) {
        throw new AppError(404, 'Spot not found.');
      }

      const visitDate = input.visitDate ?? new Date().toISOString().slice(0, 10);
      const now = new Date();

      const [savedReview] = await tx
        .insert(reviews)
        .values({
          spotId,
          userId: user.id,
          authorHandle: `@${user.handle}`,
          rating: input.rating,
          body: input.body,
          visitDate,
          tags: [],
          hasPhoto: false,
          stillOpenVote: input.stillOpenVote,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [reviews.spotId, reviews.userId],
          set: {
            authorHandle: `@${user.handle}`,
            rating: input.rating,
            body: input.body,
            visitDate,
            stillOpenVote: input.stillOpenVote,
            updatedAt: now,
          },
        })
        .returning();

      const [countRow] = await tx
        .select({ count: sql<number>`count(distinct ${reviews.userId})::int` })
        .from(reviews)
        .where(eq(reviews.spotId, spotId));

      const distinctCount = countRow?.count ?? 0;
      let nextStatus = spot.verificationStatus as VerificationStatus;
      let nextConfirmedOpen = spot.lastConfirmedOpenAt;

      if (distinctCount >= 2 && (nextStatus === 'unverified' || nextStatus === 'placeholder')) {
        nextStatus = 'community_reviewed';
      }
      if (input.stillOpenVote) {
        nextConfirmedOpen = now;
      }

      if (
        nextStatus !== spot.verificationStatus ||
        nextConfirmedOpen !== spot.lastConfirmedOpenAt
      ) {
        await tx
          .update(spots)
          .set({
            verificationStatus: nextStatus,
            lastConfirmedOpenAt: nextConfirmedOpen,
            updatedAt: now,
          })
          .where(eq(spots.id, spotId));
      }

      return {
        review: mapReviewRow(savedReview),
        verificationStatus: nextStatus,
        lastConfirmedOpenAt: nextConfirmedOpen ? nextConfirmedOpen.toISOString() : null,
      };
    });

    return result;
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('[db error] upsertReview:', error);
    throw new AppError(500, 'Could not save your note right now.', { cause: error });
  }
}

export async function createSpotCheckin(
  user: AppUser,
  spotIdRaw: string,
  input: SpotCheckinInput,
): Promise<{
  checkin: { id: string; status: string; note: string | null; createdAt: string };
  latestCheckin: SpotCheckinSummary | null;
}> {
  const spotId = parsePositiveInt(spotIdRaw, 'spot ID');

  try {
    const [spot] = await db
      .select({ id: spots.id, publishStatus: spots.publishStatus })
      .from(spots)
      .where(eq(spots.id, spotId))
      .limit(1);

    if (!spot || spot.publishStatus !== 'published') {
      throw new AppError(404, 'Spot not found.');
    }

    const [inserted] = await db
      .insert(spotCheckins)
      .values({
        spotId,
        userId: user.id,
        status: input.status,
        note: input.note?.trim() || null,
      })
      .returning();

    const recentRows = await db
      .select({ status: spotCheckins.status, createdAt: spotCheckins.createdAt })
      .from(spotCheckins)
      .where(eq(spotCheckins.spotId, spotId))
      .orderBy(desc(spotCheckins.createdAt))
      .limit(50);

    return {
      checkin: {
        id: String(inserted.id),
        status: inserted.status,
        note: inserted.note,
        createdAt: inserted.createdAt.toISOString(),
      },
      latestCheckin: computeCheckinConsensus(recentRows),
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('[db error] createSpotCheckin:', error);
    throw new AppError(500, 'Could not save your check-in right now.', { cause: error });
  }
}

export async function createReport(
  userId: number,
  input: ReportSubmissionInput,
): Promise<{ id: number; status: string }> {
  try {
    const [inserted] = await db
      .insert(reports)
      .values({
        targetType: input.targetType,
        targetId: input.targetId,
        reportedByUserId: userId,
        reason: input.reason,
        details: input.details || null,
        status: 'open',
      })
      .returning({ id: reports.id, status: reports.status });

    return inserted;
  } catch (error) {
    console.error('[db error] createReport:', error);
    throw new AppError(500, 'Could not submit your report right now.', { cause: error });
  }
}

export interface ModerationSpotItem extends Spot {
  submittedByEmail: string | null;
  submittedByHandle: string | null;
  possibleDuplicateOf: {
    id: string;
    name: string;
    slug: string;
    reason: 'distance' | 'name' | 'both';
    distanceMeters: number;
  } | null;
}

export interface ModerationReportItem {
  id: number;
  targetType: string;
  targetId: string;
  targetLabel: string;
  reason: string;
  details: string | null;
  status: string;
  reportedByEmail: string | null;
  createdAt: string;
}

export interface ModerationGuestTipItem {
  id: number;
  spotId: string;
  spotName: string;
  tipType: GuestTipType;
  note: string | null;
  status: string;
  createdAt: string;
}

export interface AuditLogItem {
  id: number;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  notes: string | null;
  createdAt: string;
}

export async function createGuestTip(
  spotIdRaw: string,
  input: GuestTipSubmissionInput,
): Promise<{ id: number; status: string; tipType: GuestTipType }> {
  const spotId = parsePositiveInt(spotIdRaw, 'spot ID');

  try {
    const [spot] = await db
      .select({ id: spots.id })
      .from(spots)
      .where(and(eq(spots.id, spotId), eq(spots.publishStatus, 'published')))
      .limit(1);

    if (!spot) {
      throw new AppError(404, 'Spot not found.');
    }

    const [inserted] = await db
      .insert(spotGuestTips)
      .values({
        spotId,
        tipType: input.tipType,
        note: input.note?.trim() || null,
        status: 'open',
      })
      .returning({ id: spotGuestTips.id, status: spotGuestTips.status, tipType: spotGuestTips.tipType });

    return {
      id: inserted.id,
      status: inserted.status,
      tipType: inserted.tipType as GuestTipType,
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('[db error] createGuestTip:', error);
    throw new AppError(500, 'Could not submit your tip right now.', { cause: error });
  }
}

export async function resolveGuestTip(
  actor: AppUser,
  tipIdRaw: string,
  input: ResolveGuestTipInput,
): Promise<{ id: number; status: string }> {
  const tipId = parsePositiveInt(tipIdRaw, 'guest tip ID');

  try {
    return await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(spotGuestTips)
        .where(eq(spotGuestTips.id, tipId))
        .limit(1);

      if (!existing) {
        throw new AppError(404, 'Guest tip not found.');
      }

      const now = new Date();
      await tx
        .update(spotGuestTips)
        .set({
          status: input.decision,
          resolvedByUserId: actor.id,
          resolvedAt: now,
        })
        .where(eq(spotGuestTips.id, tipId));

      await tx.insert(auditLogs).values({
        actorUserId: actor.id,
        actorEmail: actor.email,
        action: `guest_tip_${input.decision}`,
        targetType: 'guest_tip',
        targetId: String(tipId),
        notes: input.notes || `Spot #${existing.spotId} (${existing.tipType})`,
      });

      return { id: tipId, status: input.decision };
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('[db error] resolveGuestTip:', error);
    throw new AppError(500, 'Could not update guest tip right now.', { cause: error });
  }
}

export async function getModerationQueue(): Promise<{
  pendingSpots: ModerationSpotItem[];
  publishedSpots: Spot[];
  archivedSpots: Spot[];
  openReports: ModerationReportItem[];
  openGuestTips: ModerationGuestTipItem[];
  recentAuditLogs: AuditLogItem[];
}> {
  try {
    const [
      pendingSpotRows,
      publishedSpotRows,
      archivedSpotRows,
      openReportRows,
      openGuestTipRows,
      auditRows,
      allSpotsBrief,
      allUsersBrief,
    ] = await Promise.all([
      db
        .select()
        .from(spots)
        .where(eq(spots.publishStatus, 'pending'))
        .orderBy(asc(spots.createdAt)),
      db
        .select()
        .from(spots)
        .where(eq(spots.publishStatus, 'published'))
        .orderBy(asc(spots.name)),
      db
        .select()
        .from(spots)
        .where(inArray(spots.publishStatus, ['closed', 'archived']))
        .orderBy(desc(spots.updatedAt)),
      db
        .select()
        .from(reports)
        .where(eq(reports.status, 'open'))
        .orderBy(desc(reports.createdAt)),
      db
        .select()
        .from(spotGuestTips)
        .where(eq(spotGuestTips.status, 'open'))
        .orderBy(desc(spotGuestTips.createdAt)),
      db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(30),
      db.select({ id: spots.id, name: spots.name, slug: spots.slug }).from(spots),
      db.select({ id: users.id, email: users.email, handle: users.handle }).from(users),
    ]);

    const spotLookup = new Map(allSpotsBrief.map((s) => [String(s.id), s.name]));
    const userLookup = new Map(allUsersBrief.map((u) => [u.id, u]));

    const [hydratedPending, publishedSpots, archivedSpots] = await Promise.all([
      hydrateSpots(pendingSpotRows, true),
      hydrateSpots(publishedSpotRows, false),
      hydrateSpots(archivedSpotRows, false),
    ]);
    const publishedCandidates = publishedSpots.map((s) => ({
      id: s.id,
      name: s.name,
      slug: s.slug,
      lat: s.lat,
      lng: s.lng,
      regionId: s.regionId,
    }));

    const pendingSpots: ModerationSpotItem[] = hydratedPending.map((spot, idx) => {
      const creatorId = pendingSpotRows[idx]?.createdByUserId;
      const creator = creatorId ? userLookup.get(creatorId) : undefined;
      const dupeMatches = findPotentialDuplicates(
        {
          name: spot.name,
          lat: spot.lat,
          lng: spot.lng,
          regionId: spot.regionId,
          excludeSpotId: spot.id,
        },
        publishedCandidates,
      );
      const topDupe = dupeMatches[0];
      return {
        ...spot,
        submittedByEmail: creator?.email ?? null,
        submittedByHandle: creator ? `@${creator.handle}` : null,
        possibleDuplicateOf: topDupe
          ? {
              id: topDupe.spot.id,
              name: topDupe.spot.name,
              slug: topDupe.spot.slug,
              reason: topDupe.reason,
              distanceMeters: topDupe.distanceMeters,
            }
          : null,
      };
    });

    const openReports: ModerationReportItem[] = openReportRows.map((report) => {
      const reporter = report.reportedByUserId ? userLookup.get(report.reportedByUserId) : undefined;
      return {
        id: report.id,
        targetType: report.targetType,
        targetId: report.targetId,
        targetLabel:
          report.targetType === 'spot'
            ? (spotLookup.get(report.targetId) ?? `Spot #${report.targetId}`)
            : `${report.targetType} #${report.targetId}`,
        reason: report.reason,
        details: report.details,
        status: report.status,
        reportedByEmail: reporter?.email ?? null,
        createdAt: report.createdAt.toISOString(),
      };
    });

    const openGuestTips: ModerationGuestTipItem[] = openGuestTipRows.map((tip) => ({
      id: tip.id,
      spotId: String(tip.spotId),
      spotName: spotLookup.get(String(tip.spotId)) ?? `Spot #${tip.spotId}`,
      tipType: tip.tipType as GuestTipType,
      note: tip.note,
      status: tip.status,
      createdAt: tip.createdAt.toISOString(),
    }));

    const recentAuditLogs: AuditLogItem[] = auditRows.map((log) => ({
      id: log.id,
      actorEmail: log.actorEmail,
      action: log.action,
      targetType: log.targetType,
      targetId: log.targetId,
      notes: log.notes,
      createdAt: log.createdAt.toISOString(),
    }));

    return {
      pendingSpots,
      publishedSpots,
      archivedSpots,
      openReports,
      openGuestTips,
      recentAuditLogs,
    };
  } catch (error) {
    console.error('[db error] getModerationQueue:', error);
    throw new AppError(500, 'Could not load moderation queue.', { cause: error });
  }
}

export async function moderateSpot(
  actor: AppUser,
  spotIdRaw: string,
  input: ModerateSpotInput,
): Promise<{ spotId: string; publishStatus: PublishStatus; verificationStatus: VerificationStatus }> {
  const spotId = parsePositiveInt(spotIdRaw, 'spot ID');

  try {
    return await db.transaction(async (tx) => {
      const [existing] = await tx.select().from(spots).where(eq(spots.id, spotId)).limit(1);
      if (!existing) {
        throw new AppError(404, 'Spot not found.');
      }

      const now = new Date();
      let publishStatus = existing.publishStatus as PublishStatus;
      let verificationStatus = existing.verificationStatus as VerificationStatus;
      let source = existing.source as DataSource;
      let lastConfirmedOpenAt = existing.lastConfirmedOpenAt;

      if (input.decision === 'approve') {
        publishStatus = 'published';
        await tx
          .update(spotPhotos)
          .set({ status: 'approved' })
          .where(and(eq(spotPhotos.spotId, spotId), eq(spotPhotos.status, 'pending')));
      } else if (input.decision === 'verify_scout') {
        publishStatus = 'published';
        verificationStatus = 'scout_verified';
        source = 'campus_scout';
        lastConfirmedOpenAt = now;
        await tx
          .update(spotPhotos)
          .set({ status: 'approved' })
          .where(and(eq(spotPhotos.spotId, spotId), eq(spotPhotos.status, 'pending')));
      } else if (input.decision === 'unverify_scout') {
        verificationStatus = 'unverified';
      } else if (input.decision === 'reject') {
        publishStatus = 'rejected';
        await tx
          .update(spotPhotos)
          .set({ status: 'rejected' })
          .where(and(eq(spotPhotos.spotId, spotId), eq(spotPhotos.status, 'pending')));
      } else if (input.decision === 'mark_closed') {
        publishStatus = 'closed';
      }

      await tx
        .update(spots)
        .set({
          publishStatus,
          verificationStatus,
          source,
          lastConfirmedOpenAt,
          updatedAt: now,
        })
        .where(eq(spots.id, spotId));

      await tx.insert(auditLogs).values({
        actorUserId: actor.id,
        actorEmail: actor.email,
        action: `spot_${input.decision}`,
        targetType: 'spot',
        targetId: String(spotId),
        notes: input.notes || null,
      });

      return {
        spotId: String(spotId),
        publishStatus,
        verificationStatus,
        _shouldSyncTransit:
          (input.decision === 'approve' || input.decision === 'verify_scout') &&
          existing.transitLastFetchedAt === null,
        _lat: existing.lat,
        _lng: existing.lng,
      };
    }).then(({ _shouldSyncTransit, _lat, _lng, ...publicResult }) => {
      if (_shouldSyncTransit) {
        void syncSpotTransitFromOverpass(spotId, _lat, _lng).catch((err) => {
          console.warn(
            '[transit auto-sync on approve]',
            err instanceof Error ? err.message : err,
          );
        });
      }
      return publicResult;
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('[db error] moderateSpot:', error);
    throw new AppError(500, 'Could not update moderation status.', { cause: error });
  }
}

export async function addAdminSpotPhoto(
  actor: AppUser,
  spotIdRaw: string,
  input: AdminPhotoUploadInput,
): Promise<{ photo: SpotPhoto; spotId: string }> {
  const spotId = parsePositiveInt(spotIdRaw, 'spot ID');

  try {
    return await db.transaction(async (tx) => {
      const [spot] = await tx
        .select({ id: spots.id, name: spots.name })
        .from(spots)
        .where(eq(spots.id, spotId))
        .limit(1);

      if (!spot) {
        throw new AppError(404, 'Spot not found.');
      }

      const existingPhotos = await tx
        .select({ id: spotPhotos.id, isCover: spotPhotos.isCover })
        .from(spotPhotos)
        .where(and(eq(spotPhotos.spotId, spotId), eq(spotPhotos.status, 'approved')));

      const shouldBeCover = input.isCover === true || !existingPhotos.some((p) => p.isCover);

      if (shouldBeCover && existingPhotos.length > 0) {
        await tx
          .update(spotPhotos)
          .set({ isCover: false })
          .where(eq(spotPhotos.spotId, spotId));
      }

      const [inserted] = await tx
        .insert(spotPhotos)
        .values({
          spotId,
          uploadedByUserId: actor.id,
          url: input.dataUrl,
          alt: input.alt?.trim() || spot.name,
          caption: input.caption?.trim() || null,
          creditLabel: `Spot Discovery Team (@${actor.handle})`,
          source: 'campus_scout',
          isCover: shouldBeCover,
          status: 'approved',
          width: input.width ?? null,
          height: input.height ?? null,
        })
        .returning();

      await tx.insert(auditLogs).values({
        actorUserId: actor.id,
        actorEmail: actor.email,
        action: 'photo_added',
        targetType: 'spot',
        targetId: String(spotId),
        notes: shouldBeCover ? 'Added cover photo' : 'Added gallery photo',
      });

      return { photo: mapPhotoRow(inserted), spotId: String(spotId) };
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('[db error] addAdminSpotPhoto:', error);
    throw new AppError(500, 'Could not upload photo right now.', { cause: error });
  }
}

export async function deleteAdminSpotPhoto(
  actor: AppUser,
  spotIdRaw: string,
  photoIdRaw: string,
): Promise<{
  deletedPhotoId: string;
  promotedCoverPhotoId: string | null;
  photos: SpotPhoto[];
}> {
  const spotId = parsePositiveInt(spotIdRaw, 'spot ID');
  const photoId = parsePositiveInt(photoIdRaw, 'photo ID');

  try {
    return await db.transaction(async (tx) => {
      const [spot] = await tx
        .select({ id: spots.id, name: spots.name })
        .from(spots)
        .where(eq(spots.id, spotId))
        .limit(1);

      if (!spot) {
        throw new AppError(404, 'Spot not found.');
      }

      const [target] = await tx
        .select()
        .from(spotPhotos)
        .where(and(eq(spotPhotos.id, photoId), eq(spotPhotos.spotId, spotId)))
        .limit(1);

      if (!target) {
        throw new AppError(404, 'Photo not found for this spot.');
      }

      await tx
        .delete(spotPhotos)
        .where(and(eq(spotPhotos.id, photoId), eq(spotPhotos.spotId, spotId)));

      const remaining = await tx
        .select()
        .from(spotPhotos)
        .where(and(eq(spotPhotos.spotId, spotId), eq(spotPhotos.status, 'approved')))
        .orderBy(desc(spotPhotos.isCover), asc(spotPhotos.id));

      let promotedCoverPhotoId: string | null = null;
      if (target.isCover && remaining.length > 0 && !remaining.some((p) => p.isCover)) {
        const nextCover = remaining[0];
        await tx
          .update(spotPhotos)
          .set({ isCover: true })
          .where(eq(spotPhotos.id, nextCover.id));
        nextCover.isCover = true;
        promotedCoverPhotoId = String(nextCover.id);
      }

      const notes = promotedCoverPhotoId
        ? `Deleted cover photo #${photoId}; promoted photo #${promotedCoverPhotoId} as cover`
        : target.isCover
          ? `Deleted cover photo #${photoId}; no remaining photos`
          : `Deleted gallery photo #${photoId}`;

      await tx.insert(auditLogs).values({
        actorUserId: actor.id,
        actorEmail: actor.email,
        action: 'photo_deleted',
        targetType: 'spot',
        targetId: String(spotId),
        notes,
      });

      return {
        deletedPhotoId: String(photoId),
        promotedCoverPhotoId,
        photos: remaining.map(mapPhotoRow),
      };
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('[db error] deleteAdminSpotPhoto:', error);
    throw new AppError(500, 'Could not delete photo right now.', { cause: error });
  }
}

export async function setAdminSpotCoverPhoto(
  actor: AppUser,
  spotIdRaw: string,
  photoIdRaw: string,
): Promise<{ coverPhotoId: string; photos: SpotPhoto[] }> {
  const spotId = parsePositiveInt(spotIdRaw, 'spot ID');
  const photoId = parsePositiveInt(photoIdRaw, 'photo ID');

  try {
    return await db.transaction(async (tx) => {
      const [spot] = await tx
        .select({ id: spots.id, name: spots.name })
        .from(spots)
        .where(eq(spots.id, spotId))
        .limit(1);

      if (!spot) {
        throw new AppError(404, 'Spot not found.');
      }

      const [target] = await tx
        .select({ id: spotPhotos.id })
        .from(spotPhotos)
        .where(and(eq(spotPhotos.id, photoId), eq(spotPhotos.spotId, spotId)))
        .limit(1);

      if (!target) {
        throw new AppError(404, 'Photo not found for this spot.');
      }

      await tx
        .update(spotPhotos)
        .set({ isCover: false })
        .where(eq(spotPhotos.spotId, spotId));

      await tx
        .update(spotPhotos)
        .set({ isCover: true, status: 'approved' })
        .where(and(eq(spotPhotos.id, photoId), eq(spotPhotos.spotId, spotId)));

      const updated = await tx
        .select()
        .from(spotPhotos)
        .where(and(eq(spotPhotos.spotId, spotId), eq(spotPhotos.status, 'approved')))
        .orderBy(desc(spotPhotos.isCover), asc(spotPhotos.id));

      await tx.insert(auditLogs).values({
        actorUserId: actor.id,
        actorEmail: actor.email,
        action: 'photo_cover_changed',
        targetType: 'spot',
        targetId: String(spotId),
        notes: `Set photo #${photoId} as cover photo`,
      });

      return {
        coverPhotoId: String(photoId),
        photos: updated.map(mapPhotoRow),
      };
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('[db error] setAdminSpotCoverPhoto:', error);
    throw new AppError(500, 'Could not update cover photo right now.', { cause: error });
  }
}

export async function updateAdminSpot(
  actor: AppUser,
  spotIdRaw: string,
  input: AdminUpdateSpotInput,
): Promise<{ item: Spot; transitResynced: boolean; transitError?: string }> {
  const spotId = parsePositiveInt(spotIdRaw, 'spot ID');

  try {
    const normalizedCheckpoints = normalizeCheckpoints(input.checkpoints);
    const cleanedVibeTags = [
      ...new Set(input.vibeTags.map((t) => t.trim().toLowerCase()).filter(Boolean)),
    ];
    const cleanedCategories = [...new Set(input.categorySlugs.map((c) => c.trim()).filter(Boolean))];

    const { updatedRow, coordsChanged } = await db.transaction(async (tx) => {
      const [existing] = await tx.select().from(spots).where(eq(spots.id, spotId)).limit(1);
      if (!existing) {
        throw new AppError(404, 'Spot not found.');
      }

      const moved =
        Math.abs(input.lat - existing.lat) > 0.00001 ||
        Math.abs(input.lng - existing.lng) > 0.00001;

      const now = new Date();
      const nextLastConfirmedOpen =
        input.verificationStatus === 'scout_verified' &&
        existing.verificationStatus !== 'scout_verified'
          ? now
          : existing.lastConfirmedOpenAt;

      const nextGoogleRating =
        input.googleRating !== undefined ? input.googleRating : existing.googleRating;
      const nextGoogleReviewCount =
        input.googleReviewCount !== undefined
          ? input.googleReviewCount
          : existing.googleReviewCount;

      const nextPublishStatus = input.publishStatus ?? existing.publishStatus;
      const [updated] = await tx
        .update(spots)
        .set({
          name: input.name,
          summary: input.summary,
          description: input.description,
          locality: input.locality,
          categorySlugs: cleanedCategories,
          vibeTags: cleanedVibeTags,
          budgetTier: input.budgetTier,
          estimatedSpendText: input.estimatedSpendText,
          bestTimeToVisit: input.bestTimeToVisit,
          openingHoursText: input.openingHoursText?.trim() || null,
          transitNote: input.transitNote,
          accessibilityNote: input.accessibilityNote.trim() || 'Not specified yet.',
          safetyWarning: input.safetyWarning?.trim() || null,
          verificationStatus: input.verificationStatus,
          publishStatus: nextPublishStatus,
          googleRating: nextGoogleRating,
          googleReviewCount: nextGoogleReviewCount,
          lat: input.lat,
          lng: input.lng,
          checkpoints: normalizedCheckpoints,
          lastConfirmedOpenAt: nextLastConfirmedOpen,
          lastVerifiedAt:
            input.lastVerifiedAt !== undefined
              ? parseOptionalDate(input.lastVerifiedAt)
              : existing.lastVerifiedAt,
          returnDeadline:
            input.returnDeadline !== undefined
              ? input.returnDeadline?.trim() || null
              : existing.returnDeadline,
          roundTripBudgetPp:
            input.roundTripBudgetPp !== undefined
              ? input.roundTripBudgetPp?.trim() || null
              : existing.roundTripBudgetPp,
          mobileSignal:
            input.mobileSignal !== undefined ? input.mobileSignal : existing.mobileSignal,
          shadeSeating:
            input.shadeSeating !== undefined ? input.shadeSeating : existing.shadeSeating,
          waterWashroom:
            input.waterWashroom !== undefined ? input.waterWashroom : existing.waterWashroom,
          sunsetSafety:
            input.sunsetSafety !== undefined ? input.sunsetSafety : existing.sunsetSafety,
          seasonStatusNote:
            input.seasonStatusNote !== undefined
              ? input.seasonStatusNote?.trim() || null
              : existing.seasonStatusNote,
          quickTags:
            input.quickTags !== undefined
              ? normalizeQuickTags(input.quickTags)
              : (existing.quickTags ?? []),
          updatedAt: now,
        })
        .where(eq(spots.id, spotId))
        .returning();

      const noteParts = [`Updated details (${normalizedCheckpoints.length} checkpoints)`];
      if (moved) noteParts.push('coordinates changed');
      if (existing.publishStatus !== nextPublishStatus) {
        noteParts.push(`status: ${existing.publishStatus} -> ${nextPublishStatus}`);
      }
      if (existing.verificationStatus !== input.verificationStatus) {
        noteParts.push(`TAR: ${existing.verificationStatus} -> ${input.verificationStatus}`);
      }
      if (
        existing.googleRating !== nextGoogleRating ||
        existing.googleReviewCount !== nextGoogleReviewCount
      ) {
        noteParts.push(
          nextGoogleRating !== null
            ? `Google Rating: ${nextGoogleRating.toFixed(1)}${nextGoogleReviewCount !== null ? ` (${nextGoogleReviewCount})` : ''}`
            : 'Google Rating cleared',
        );
      }

      await tx.insert(auditLogs).values({
        actorUserId: actor.id,
        actorEmail: actor.email,
        action:
          existing.publishStatus !== nextPublishStatus
            ? nextPublishStatus === 'published'
              ? 'spot_restored'
              : 'spot_archived'
            : 'spot_updated',
        targetType: 'spot',
        targetId: String(spotId),
        notes: noteParts.join(' · '),
      });

      return { updatedRow: updated, coordsChanged: moved };
    });

    let transitResynced = false;
    let transitError: string | undefined;
    if (coordsChanged) {
      try {
        await syncSpotTransitFromOverpass(spotId, updatedRow.lat, updatedRow.lng);
        transitResynced = true;
      } catch (err) {
        console.warn('[admin edit transit resync]', err instanceof Error ? err.message : err);
        transitError =
          'Spot saved, but live Overpass transit refresh failed. It will retry automatically later.';
      }
    }

    const [hydrated] = await hydrateSpots([updatedRow], false);
    return { item: hydrated, transitResynced, transitError };
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('[db error] updateAdminSpot:', error);
    throw new AppError(500, 'Could not save spot changes right now.', { cause: error });
  }
}

export async function setAdminSpotPublishStatus(
  actor: AppUser,
  spotIdRaw: string,
  publishStatus: 'published' | 'closed' | 'archived',
): Promise<{ item: Spot; transitResynced: false }> {
  const spotId = parsePositiveInt(spotIdRaw, 'spot ID');

  try {
    const updatedRow = await db.transaction(async (tx) => {
      const [existing] = await tx.select().from(spots).where(eq(spots.id, spotId)).limit(1);
      if (!existing) {
        throw new AppError(404, 'Spot not found.');
      }

      const [updated] = await tx
        .update(spots)
        .set({ publishStatus, updatedAt: new Date() })
        .where(eq(spots.id, spotId))
        .returning();

      await tx.insert(auditLogs).values({
        actorUserId: actor.id,
        actorEmail: actor.email,
        action: publishStatus === 'published' ? 'spot_restored' : 'spot_archived',
        targetType: 'spot',
        targetId: String(spotId),
        notes: `${existing.name}: status ${existing.publishStatus} -> ${publishStatus}`,
      });

      return updated;
    });

    const [hydrated] = await hydrateSpots([updatedRow], false);
    return { item: hydrated, transitResynced: false };
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('[db error] setAdminSpotPublishStatus:', error);
    throw new AppError(500, 'Could not update spot status right now.', { cause: error });
  }
}

export async function deleteAdminSpot(
  actor: AppUser,
  spotIdRaw: string,
): Promise<{ deletedSpotId: string; name: string }> {
  const spotId = parsePositiveInt(spotIdRaw, 'spot ID');

  try {
    return await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: spots.id, name: spots.name, slug: spots.slug })
        .from(spots)
        .where(eq(spots.id, spotId))
        .limit(1);

      if (!existing) {
        throw new AppError(404, 'Spot not found.');
      }

      const [photoRows, reviewRows] = await Promise.all([
        tx.select({ id: spotPhotos.id }).from(spotPhotos).where(eq(spotPhotos.spotId, spotId)),
        tx.select({ id: reviews.id }).from(reviews).where(eq(reviews.spotId, spotId)),
      ]);

      const photoIds = photoRows.map((p) => String(p.id));
      const reviewIds = reviewRows.map((r) => String(r.id));

      const deletedSpotReports = await tx
        .delete(reports)
        .where(and(eq(reports.targetType, 'spot'), eq(reports.targetId, String(spotId))))
        .returning({ id: reports.id });

      let deletedRelatedReportsCount = deletedSpotReports.length;
      if (photoIds.length > 0) {
        const deletedPhotoReports = await tx
          .delete(reports)
          .where(and(eq(reports.targetType, 'photo'), inArray(reports.targetId, photoIds)))
          .returning({ id: reports.id });
        deletedRelatedReportsCount += deletedPhotoReports.length;
      }
      if (reviewIds.length > 0) {
        const deletedReviewReports = await tx
          .delete(reports)
          .where(and(eq(reports.targetType, 'review'), inArray(reports.targetId, reviewIds)))
          .returning({ id: reports.id });
        deletedRelatedReportsCount += deletedReviewReports.length;
      }

      // Explicitly remove spot-owned dependent records; never touch shared transit_stations,
      // regions, categories, or users.
      const [deletedTransitLinks, deletedBookmarks, deletedReviews, deletedPhotos] =
        await Promise.all([
          tx
            .delete(spotTransitLinks)
            .where(eq(spotTransitLinks.spotId, spotId))
            .returning({ id: spotTransitLinks.id }),
          tx
            .delete(bookmarks)
            .where(eq(bookmarks.spotId, spotId))
            .returning({ id: bookmarks.id }),
          tx.delete(reviews).where(eq(reviews.spotId, spotId)).returning({ id: reviews.id }),
          tx
            .delete(spotPhotos)
            .where(eq(spotPhotos.spotId, spotId))
            .returning({ id: spotPhotos.id }),
        ]);

      await tx.delete(spots).where(eq(spots.id, spotId));

      await tx.insert(auditLogs).values({
        actorUserId: actor.id,
        actorEmail: actor.email,
        action: 'spot_deleted',
        targetType: 'spot',
        targetId: String(spotId),
        notes: `Permanently deleted "${existing.name}" (slug: ${existing.slug}; photos: ${deletedPhotos.length}, reviews: ${deletedReviews.length}, bookmarks: ${deletedBookmarks.length}, transit links: ${deletedTransitLinks.length}, reports: ${deletedRelatedReportsCount})`,
      });

      return { deletedSpotId: String(spotId), name: existing.name };
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('[db error] deleteAdminSpot:', error);
    throw new AppError(500, 'Could not permanently delete spot right now.', { cause: error });
  }
}

export async function resolveReport(
  actor: AppUser,
  reportIdRaw: string,
  input: ResolveReportInput,
): Promise<{ reportId: number; status: string }> {
  const reportId = parsePositiveInt(reportIdRaw, 'report ID');

  try {
    return await db.transaction(async (tx) => {
      const [existing] = await tx.select().from(reports).where(eq(reports.id, reportId)).limit(1);
      if (!existing) {
        throw new AppError(404, 'Report not found.');
      }

      const now = new Date();
      await tx
        .update(reports)
        .set({
          status: input.decision,
          resolvedByUserId: actor.id,
          resolvedAt: now,
        })
        .where(eq(reports.id, reportId));

      await tx.insert(auditLogs).values({
        actorUserId: actor.id,
        actorEmail: actor.email,
        action: `report_${input.decision}`,
        targetType: 'report',
        targetId: String(reportId),
        notes: input.notes || null,
      });

      return { reportId, status: input.decision };
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('[db error] resolveReport:', error);
    throw new AppError(500, 'Could not update report status.', { cause: error });
  }
}

// --- Public Transport Connectivity Cache (Overpass API + PostgreSQL) ---

const inFlightTransitSyncs = new Map<number, Promise<TransitSyncResult>>();

interface TransitSyncResult {
  stationCount: number;
  radiusMeters: number;
  fallbackUsed: boolean;
}

export interface SpotTransitResponse {
  spotId: string;
  radiusMeters: number;
  stations: TransitStationLink[];
  cached: boolean;
  stale: boolean;
  fallbackUsed?: boolean;
  unavailable?: boolean;
  lastFetchedAt: string | null;
  attribution: string;
  isEstimated: boolean;
}

async function readCachedSpotTransit(
  spotId: number,
  spotLat: number,
  spotLng: number,
  maxRadiusMeters: number,
): Promise<TransitStationLink[]> {
  const rows = await db
    .select({
      stationId: transitStations.id,
      osmId: transitStations.osmId,
      name: transitStations.name,
      stationType: transitStations.stationType,
      lat: transitStations.lat,
      lng: transitStations.lng,
      locality: transitStations.locality,
      operator: transitStations.operator,
      network: transitStations.network,
      source: transitStations.source,
      distanceMeters: spotTransitLinks.distanceMeters,
      walkMinutesEst: spotTransitLinks.walkMinutesEst,
      distanceSource: spotTransitLinks.distanceSource,
      proximityTier: spotTransitLinks.proximityTier,
      lastFetchedAt: spotTransitLinks.lastFetchedAt,
    })
    .from(spotTransitLinks)
    .innerJoin(transitStations, eq(spotTransitLinks.stationId, transitStations.id))
    .where(
      and(
        eq(spotTransitLinks.spotId, spotId),
        sql`${spotTransitLinks.distanceMeters} <= ${maxRadiusMeters}`,
      ),
    )
    .orderBy(asc(spotTransitLinks.distanceMeters));

  return rows.map((row) => ({
    stationId: String(row.stationId),
    osmId: row.osmId,
    name: row.name,
    stationType: row.stationType as StationType,
    lat: row.lat,
    lng: row.lng,
    locality: row.locality,
    operator: row.operator,
    network: row.network,
    source: row.source,
    distanceMeters: row.distanceMeters,
    walkMinutesEst: row.walkMinutesEst,
    distanceSource: row.distanceSource as TransitDistanceSource,
    proximityTier: row.proximityTier as ProximityTier,
    proximityLabel: getProximityLabel(row.distanceMeters),
    lastFetchedAt: row.lastFetchedAt.toISOString(),
    directionsUrl: buildWalkingDirectionsUrl(row.lat, row.lng, spotLat, spotLng),
  }));
}

async function syncSpotTransitFromOverpass(
  spotId: number,
  spotLat: number,
  spotLng: number,
  bypassCache = false,
): Promise<TransitSyncResult> {
  const { candidates, radiusMeters, fallbackUsed } = await fetchNearbyStationsWithFallback(
    spotLat,
    spotLng,
    OVERPASS_FETCH_RADIUS_METERS,
    OVERPASS_FALLBACK_RADIUS_METERS,
    { bypassCache },
  );
  const now = new Date();

  await db.transaction(async (tx) => {
    const linkedStationIds: number[] = [];

    for (const candidate of candidates) {
      await tx
        .insert(transitStations)
        .values({
          osmId: candidate.osmId,
          name: candidate.name,
          stationType: candidate.stationType,
          lat: candidate.lat,
          lng: candidate.lng,
          locality: candidate.locality,
          operator: candidate.operator,
          network: candidate.network,
          source: 'osm_overpass',
          rawTags: candidate.rawTags,
          lastFetchedAt: now,
        })
        .onConflictDoUpdate({
          target: transitStations.osmId,
          set: {
            name: candidate.name,
            stationType: candidate.stationType,
            lat: candidate.lat,
            lng: candidate.lng,
            locality: candidate.locality,
            operator: candidate.operator,
            network: candidate.network,
            rawTags: candidate.rawTags,
            lastFetchedAt: now,
          },
        });

      const [stationRow] = await tx
        .select({ id: transitStations.id })
        .from(transitStations)
        .where(eq(transitStations.osmId, candidate.osmId))
        .limit(1);

      if (!stationRow) continue;
      linkedStationIds.push(stationRow.id);

      const walkMinutesEst = estimateWalkMinutes(candidate.distanceMeters);
      const proximityTier = getProximityTier(candidate.distanceMeters);

      await tx
        .insert(spotTransitLinks)
        .values({
          spotId,
          stationId: stationRow.id,
          distanceMeters: candidate.distanceMeters,
          walkMinutesEst,
          distanceSource: 'haversine_est',
          proximityTier,
          lastFetchedAt: now,
        })
        .onConflictDoUpdate({
          target: [spotTransitLinks.spotId, spotTransitLinks.stationId],
          set: {
            distanceMeters: candidate.distanceMeters,
            walkMinutesEst,
            distanceSource: 'haversine_est',
            proximityTier,
            lastFetchedAt: now,
          },
        });
    }

    // Remove stale links that no longer appear within the fetched radius
    if (linkedStationIds.length === 0) {
      await tx.delete(spotTransitLinks).where(eq(spotTransitLinks.spotId, spotId));
    } else {
      await tx
        .delete(spotTransitLinks)
        .where(
          and(
            eq(spotTransitLinks.spotId, spotId),
            sql`${spotTransitLinks.stationId} NOT IN (${sql.join(
              linkedStationIds.map((id) => sql`${id}`),
              sql`, `,
            )})`,
          ),
        );
    }

    await tx
      .update(spots)
      .set({ transitLastFetchedAt: now })
      .where(eq(spots.id, spotId));
  });

  return { stationCount: candidates.length, radiusMeters, fallbackUsed };
}

async function readStationsWithFallback(
  spotId: number,
  spotLat: number,
  spotLng: number,
  safeRadius: number,
): Promise<{ stations: TransitStationLink[]; radiusMeters: number; fallbackUsed: boolean }> {
  const primary = await readCachedSpotTransit(spotId, spotLat, spotLng, safeRadius);
  if (primary.length > 0 || safeRadius >= OVERPASS_FALLBACK_RADIUS_METERS) {
    return { stations: primary, radiusMeters: safeRadius, fallbackUsed: false };
  }
  const expanded = await readCachedSpotTransit(
    spotId,
    spotLat,
    spotLng,
    OVERPASS_FALLBACK_RADIUS_METERS,
  );
  if (expanded.length > 0) {
    return {
      stations: expanded,
      radiusMeters: OVERPASS_FALLBACK_RADIUS_METERS,
      fallbackUsed: true,
    };
  }
  return { stations: [], radiusMeters: safeRadius, fallbackUsed: false };
}

export async function getSpotTransit(
  spotIdRaw: string,
  maxRadiusMeters: number = OVERPASS_FETCH_RADIUS_METERS,
  forceRefresh = false,
): Promise<SpotTransitResponse> {
  const spotId = parsePositiveInt(spotIdRaw, 'spot ID');
  const safeRadius = Math.min(
    Math.max(Math.round(maxRadiusMeters), 200),
    OVERPASS_FALLBACK_RADIUS_METERS,
  );

  try {
    const [spot] = await db
      .select({
        id: spots.id,
        lat: spots.lat,
        lng: spots.lng,
        publishStatus: spots.publishStatus,
        transitLastFetchedAt: spots.transitLastFetchedAt,
      })
      .from(spots)
      .where(eq(spots.id, spotId))
      .limit(1);

    if (!spot || spot.publishStatus !== 'published') {
      throw new AppError(404, 'Spot not found.');
    }

    const cacheAgeMs = spot.transitLastFetchedAt
      ? Date.now() - spot.transitLastFetchedAt.getTime()
      : Number.POSITIVE_INFINITY;
    const isFresh = cacheAgeMs < TRANSIT_CACHE_TTL_MS && !forceRefresh;

    if (isFresh) {
      const { stations, radiusMeters, fallbackUsed } = await readStationsWithFallback(
        spotId,
        spot.lat,
        spot.lng,
        safeRadius,
      );
      return {
        spotId: String(spotId),
        radiusMeters,
        stations,
        cached: true,
        stale: false,
        fallbackUsed,
        lastFetchedAt: spot.transitLastFetchedAt ? spot.transitLastFetchedAt.toISOString() : null,
        attribution: '© OpenStreetMap contributors',
        isEstimated: true,
      };
    }

    // Coalesce concurrent requests for the same spot into 1 outbound Overpass call
    let syncPromise = inFlightTransitSyncs.get(spotId);
    if (!syncPromise) {
      syncPromise = syncSpotTransitFromOverpass(
        spotId,
        spot.lat,
        spot.lng,
        forceRefresh,
      ).finally(() => {
        inFlightTransitSyncs.delete(spotId);
      });
      inFlightTransitSyncs.set(spotId, syncPromise);
    }

    try {
      await syncPromise;
      const { stations, radiusMeters, fallbackUsed } = await readStationsWithFallback(
        spotId,
        spot.lat,
        spot.lng,
        safeRadius,
      );
      return {
        spotId: String(spotId),
        radiusMeters,
        stations,
        cached: false,
        stale: false,
        fallbackUsed,
        lastFetchedAt: new Date().toISOString(),
        attribution: '© OpenStreetMap contributors',
        isEstimated: true,
      };
    } catch (syncError) {
      console.warn('[transit sync fallback]', syncError instanceof Error ? syncError.message : syncError);
      // Graceful degradation: serve stale cache if available, otherwise return clean empty payload
      if (spot.transitLastFetchedAt) {
        const { stations: staleStations, radiusMeters, fallbackUsed } = await readStationsWithFallback(
          spotId,
          spot.lat,
          spot.lng,
          safeRadius,
        );
        return {
          spotId: String(spotId),
          radiusMeters,
          stations: staleStations,
          cached: true,
          stale: true,
          fallbackUsed,
          lastFetchedAt: spot.transitLastFetchedAt.toISOString(),
          attribution: '© OpenStreetMap contributors',
          isEstimated: true,
        };
      }
      return {
        spotId: String(spotId),
        radiusMeters: safeRadius,
        stations: [],
        cached: false,
        stale: false,
        unavailable: true,
        lastFetchedAt: null,
        attribution: '© OpenStreetMap contributors',
        isEstimated: true,
      };
    }
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('[db error] getSpotTransit:', error);
    throw new AppError(500, 'Could not load public transport connectivity.', { cause: error });
  }
}

export async function refreshAdminSpotTransit(
  actor: AppUser,
  spotIdRaw: string,
): Promise<SpotTransitResponse> {
  const spotId = parsePositiveInt(spotIdRaw, 'spot ID');

  const [spot] = await db
    .select({
      id: spots.id,
      name: spots.name,
      lat: spots.lat,
      lng: spots.lng,
    })
    .from(spots)
    .where(eq(spots.id, spotId))
    .limit(1);

  if (!spot) {
    throw new AppError(404, 'Spot not found.');
  }

  try {
    const syncResult = await syncSpotTransitFromOverpass(spotId, spot.lat, spot.lng, true);
    const { stations, radiusMeters, fallbackUsed } = await readStationsWithFallback(
      spotId,
      spot.lat,
      spot.lng,
      OVERPASS_FETCH_RADIUS_METERS,
    );

    await db.insert(auditLogs).values({
      actorUserId: actor.id,
      actorEmail: actor.email,
      action: 'transit_refreshed',
      targetType: 'spot',
      targetId: String(spotId),
      notes: `Refreshed ${syncResult.stationCount} station(s) within ${(syncResult.radiusMeters / 1000).toFixed(1)} km`,
    });

    return {
      spotId: String(spotId),
      radiusMeters,
      stations,
      cached: false,
      stale: false,
      fallbackUsed,
      lastFetchedAt: new Date().toISOString(),
      attribution: '© OpenStreetMap contributors',
      isEstimated: true,
    };
  } catch (err) {
    if (err instanceof AppError) throw err;
    console.error('[db error] refreshAdminSpotTransit:', err);
    throw new AppError(
      503,
      'Could not reach OpenStreetMap Overpass right now. Please try refreshing again in a moment.',
      { cause: err },
    );
  }
}
