import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  real,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import type { SpotCheckpoint } from '../types/spot.ts';

export const regions = pgTable('regions', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  shortLabel: text('short_label').notNull(),
  city: text('city').notNull(),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  isDefault: boolean('is_default').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(), // Firebase Auth UID
  email: text('email').notNull(),
  handle: text('handle').notNull().unique(),
  displayName: text('display_name').notNull(),
  avatarUrl: text('avatar_url'),
  avatarId: text('avatar_id'),
  role: text('role').notNull().default('user'), // 'user' | 'scout' | 'moderator' | 'admin'
  isCampusVerified: boolean('is_campus_verified').notNull().default(false),
  homeRegionId: integer('home_region_id').references(() => regions.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const categories = pgTable('categories', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
});

export const spots = pgTable('spots', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  regionId: integer('region_id')
    .references(() => regions.id, { onDelete: 'restrict' })
    .notNull(),
  name: text('name').notNull(),
  summary: text('summary').notNull(),
  description: text('description').notNull(),
  categorySlugs: jsonb('category_slugs').$type<string[]>().notNull().default([]),
  vibeTags: jsonb('vibe_tags').$type<string[]>().notNull().default([]),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  locality: text('locality').notNull(),
  googlePlaceId: text('google_place_id'), // Nullable — safe to store per Google Maps ToS
  googleRating: real('google_rating'), // Manual entry (1.0–5.0), no paid Places API
  googleReviewCount: integer('google_review_count'), // Manual review count (>= 0)
  budgetTier: text('budget_tier').notNull().default('under_200'),
  estimatedSpendText: text('estimated_spend_text').notNull(),
  entryFeeText: text('entry_fee_text'),
  openingHoursText: text('opening_hours_text'),
  bestTimeToVisit: text('best_time_to_visit').notNull(),
  recommendedModes: jsonb('recommended_modes').$type<string[]>().notNull().default(['bike']),
  transitNote: text('transit_note').notNull(),
  accessibilityNote: text('accessibility_note').notNull().default('Not specified yet.'),
  safetyWarning: text('safety_warning'),
  checkpoints: jsonb('checkpoints').$type<SpotCheckpoint[]>().notNull().default([]),
  isTrending: boolean('is_trending').notNull().default(false),
  isGoldenHour: boolean('is_golden_hour').notNull().default(false),
  verificationStatus: text('verification_status').notNull().default('unverified'),
  publishStatus: text('publish_status').notNull().default('pending'),
  source: text('source').notNull().default('community_submitted'),
  isPlaceholder: boolean('is_placeholder').notNull().default(false),
  lastConfirmedOpenAt: timestamp('last_confirmed_open_at'),
  lastVerifiedAt: timestamp('last_verified_at'),
  returnDeadline: text('return_deadline'),
  roundTripBudgetPp: text('round_trip_budget_pp'),
  mobileSignal: text('mobile_signal'), // 'Strong' | 'Patchy' | 'None'
  shadeSeating: text('shade_seating'), // 'Good' | 'Limited' | 'None'
  waterWashroom: text('water_washroom'), // 'Available' | 'Nearby only' | 'None'
  sunsetSafety: text('sunset_safety'), // 'Safe after dusk' | 'Leave by sunset' | 'Group only'
  seasonStatusNote: text('season_status_note'),
  quickTags: jsonb('quick_tags').$type<string[]>().default([]),
  transitLastFetchedAt: timestamp('transit_last_fetched_at'),
  createdByUserId: integer('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const spotPhotos = pgTable('spot_photos', {
  id: serial('id').primaryKey(),
  spotId: integer('spot_id')
    .references(() => spots.id, { onDelete: 'cascade' })
    .notNull(),
  uploadedByUserId: integer('uploaded_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  url: text('url').notNull(),
  alt: text('alt').notNull(),
  caption: text('caption'),
  creditLabel: text('credit_label').notNull(),
  source: text('source').notNull().default('community_submitted'),
  isCover: boolean('is_cover').notNull().default(false),
  status: text('status').notNull().default('approved'), // 'pending' | 'approved' | 'rejected'
  width: integer('width'),
  height: integer('height'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const reviews = pgTable(
  'reviews',
  {
    id: serial('id').primaryKey(),
    spotId: integer('spot_id')
      .references(() => spots.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    authorHandle: text('author_handle').notNull(),
    rating: integer('rating').notNull(),
    body: text('body').notNull(),
    visitDate: text('visit_date').notNull(),
    tags: jsonb('tags').$type<string[]>().notNull().default([]),
    hasPhoto: boolean('has_photo').notNull().default(false),
    stillOpenVote: boolean('still_open_vote').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('reviews_spot_user_idx').on(table.spotId, table.userId)],
);

export const spotCheckins = pgTable('spot_checkins', {
  id: serial('id').primaryKey(),
  spotId: integer('spot_id')
    .references(() => spots.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  status: text('status').notNull(), // 'open_chill' | 'crowded' | 'gate_closed' | 'road_rough'
  note: text('note'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const spotGuestTips = pgTable('spot_guest_tips', {
  id: serial('id').primaryKey(),
  spotId: integer('spot_id')
    .references(() => spots.id, { onDelete: 'cascade' })
    .notNull(),
  tipType: text('tip_type').notNull(), // 'still_good' | 'dry_closed' | 'crowded' | 'outdated_fare'
  note: text('note'),
  status: text('status').notNull().default('open'), // 'open' | 'resolved' | 'dismissed'
  resolvedByUserId: integer('resolved_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  resolvedAt: timestamp('resolved_at'),
});

export const bookmarks = pgTable(
  'bookmarks',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    spotId: integer('spot_id')
      .references(() => spots.id, { onDelete: 'cascade' })
      .notNull(),
    collectionName: text('collection_name').notNull().default('Saved'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('bookmarks_user_spot_idx').on(table.userId, table.spotId)],
);

export const reports = pgTable('reports', {
  id: serial('id').primaryKey(),
  targetType: text('target_type').notNull(), // 'spot' | 'review' | 'photo'
  targetId: text('target_id').notNull(),
  reportedByUserId: integer('reported_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  reason: text('reason').notNull(),
  details: text('details'),
  status: text('status').notNull().default('open'), // 'open' | 'resolved' | 'dismissed'
  resolvedByUserId: integer('resolved_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  resolvedAt: timestamp('resolved_at'),
});

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  actorUserId: integer('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
  actorEmail: text('actor_email').notNull(),
  action: text('action').notNull(),
  targetType: text('target_type').notNull(),
  targetId: text('target_id').notNull(),
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const transitStations = pgTable('transit_stations', {
  id: serial('id').primaryKey(),
  osmId: text('osm_id').notNull().unique(), // e.g. 'node/12345' or 'way/67890'
  name: text('name').notNull(),
  stationType: text('station_type').notNull(), // 'metro' | 'suburban_train' | 'railway'
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  locality: text('locality'),
  operator: text('operator'),
  network: text('network'),
  source: text('source').notNull().default('osm_overpass'),
  rawTags: jsonb('raw_tags').$type<Record<string, string>>().notNull().default({}),
  lastFetchedAt: timestamp('last_fetched_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const spotTransitLinks = pgTable(
  'spot_transit_links',
  {
    id: serial('id').primaryKey(),
    spotId: integer('spot_id')
      .references(() => spots.id, { onDelete: 'cascade' })
      .notNull(),
    stationId: integer('station_id')
      .references(() => transitStations.id, { onDelete: 'cascade' })
      .notNull(),
    distanceMeters: integer('distance_meters').notNull(),
    walkMinutesEst: integer('walk_minutes_est').notNull(),
    distanceSource: text('distance_source').notNull().default('haversine_est'),
    proximityTier: text('proximity_tier').notNull().default('far'),
    lastFetchedAt: timestamp('last_fetched_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('spot_transit_links_spot_station_idx').on(table.spotId, table.stationId)],
);

// Drizzle relations
export const spotsRelations = relations(spots, ({ one, many }) => ({
  region: one(regions, { fields: [spots.regionId], references: [regions.id] }),
  creator: one(users, { fields: [spots.createdByUserId], references: [users.id] }),
  photos: many(spotPhotos),
  reviews: many(reviews),
  checkins: many(spotCheckins),
  guestTips: many(spotGuestTips),
  bookmarks: many(bookmarks),
  transitLinks: many(spotTransitLinks),
}));

export const spotCheckinsRelations = relations(spotCheckins, ({ one }) => ({
  spot: one(spots, { fields: [spotCheckins.spotId], references: [spots.id] }),
  author: one(users, { fields: [spotCheckins.userId], references: [users.id] }),
}));

export const spotGuestTipsRelations = relations(spotGuestTips, ({ one }) => ({
  spot: one(spots, { fields: [spotGuestTips.spotId], references: [spots.id] }),
}));

export const transitStationsRelations = relations(transitStations, ({ many }) => ({
  spotLinks: many(spotTransitLinks),
}));

export const spotTransitLinksRelations = relations(spotTransitLinks, ({ one }) => ({
  spot: one(spots, { fields: [spotTransitLinks.spotId], references: [spots.id] }),
  station: one(transitStations, { fields: [spotTransitLinks.stationId], references: [transitStations.id] }),
}));

export const spotPhotosRelations = relations(spotPhotos, ({ one }) => ({
  spot: one(spots, { fields: [spotPhotos.spotId], references: [spots.id] }),
}));

export const reviewsRelations = relations(reviews, ({ one }) => ({
  spot: one(spots, { fields: [reviews.spotId], references: [spots.id] }),
  author: one(users, { fields: [reviews.userId], references: [users.id] }),
}));

export const bookmarksRelations = relations(bookmarks, ({ one }) => ({
  user: one(users, { fields: [bookmarks.userId], references: [users.id] }),
  spot: one(spots, { fields: [bookmarks.spotId], references: [spots.id] }),
}));
