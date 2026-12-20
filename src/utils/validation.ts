import { z } from 'zod';
import { isValidAvatarId } from './avatars.ts';
import { CHECKIN_STATUSES } from './checkins.ts';
import { isSafeCheckpointUrl } from './checkpoints.ts';
import {
  GUEST_TIP_TYPES,
  MOBILE_SIGNAL_OPTIONS,
  SHADE_SEATING_OPTIONS,
  SUNSET_SAFETY_OPTIONS,
  WATER_WASHROOM_OPTIONS,
} from './survival.ts';

const SAFE_PHOTO_DATA_URL_REGEX = /^data:image\/(webp|jpeg);base64,[A-Za-z0-9+/=]+$/;

/**
 * Validates photo URLs accepted by the server:
 * local `/src/assets/...`, `https://`, or bounded compressed WebP/JPEG data URLs.
 */
export function isSafePhotoUrl(url: string): boolean {
  if (url.startsWith('/src/assets/')) return true;
  if (SAFE_PHOTO_DATA_URL_REGEX.test(url) && url.length <= 750_000) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export const spotCheckpointSchema = z.object({
  step_order: z.number().int().min(1).max(50),
  title: z.string().trim().min(2, 'Each checkpoint needs a short title.').max(80),
  instruction: z.string().trim().min(2, 'Each checkpoint needs a 1-line instruction.').max(220),
  maps_link: z
    .string()
    .trim()
    .max(2048)
    .refine(
      (val) => val.length === 0 || isSafeCheckpointUrl(val),
      'Use a valid https:// or geo: link for the checkpoint.',
    )
    .nullable()
    .optional(),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
});

export const selectedTransitStationSchema = z.object({
  osmId: z
    .string()
    .trim()
    .regex(/^(node|way|relation)\/\d+$/, 'Invalid OpenStreetMap station ID.'),
  name: z.string().trim().min(1).max(120),
  stationType: z.enum(['metro', 'suburban_train', 'railway']),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  locality: z.string().trim().max(80).nullable().optional(),
  operator: z.string().trim().max(80).nullable().optional(),
  network: z.string().trim().max(80).nullable().optional(),
});

export const spotSubmissionSchema = z.object({
  name: z.string().trim().min(3, 'Enter a spot name (min 3 characters).').max(80),
  summary: z.string().trim().min(10, 'Add a short 1-line summary.').max(180),
  description: z.string().trim().min(20, 'Share a bit more detail about what makes this spot worth visiting.').max(1200),
  locality: z.string().trim().min(2, 'Enter the locality or landmark.').max(80),
  categorySlug: z.string().trim().min(1, 'Pick at least one category.'),
  regionSlug: z.string().trim().optional(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  budgetTier: z.enum(['free', 'under_200', '200_500', '500_1500', '1500_plus']),
  bestTimeToVisit: z.string().trim().min(2).max(80),
  recommendedModes: z.array(z.enum(['walk', 'bike', 'metro', 'train', 'bus', 'car'])).min(1).max(6).optional(),
  transitNote: z.string().trim().min(4).max(200),
  selectedStations: z.array(selectedTransitStationSchema).max(12).optional(),
  customTransitLandmark: z.string().trim().max(120).optional(),
  accessibilityNote: z.string().trim().max(200).optional(),
  safetyWarning: z.string().trim().max(300).optional(),
  returnDeadline: z.string().trim().max(120).nullable().optional(),
  roundTripBudgetPp: z.string().trim().max(80).nullable().optional(),
  mobileSignal: z.enum(MOBILE_SIGNAL_OPTIONS as [string, ...string[]]).nullable().optional(),
  shadeSeating: z.enum(SHADE_SEATING_OPTIONS as [string, ...string[]]).nullable().optional(),
  waterWashroom: z.enum(WATER_WASHROOM_OPTIONS as [string, ...string[]]).nullable().optional(),
  sunsetSafety: z.enum(SUNSET_SAFETY_OPTIONS as [string, ...string[]]).nullable().optional(),
  lastVerifiedAt: z.string().trim().max(40).nullable().optional(),
  seasonStatusNote: z.string().trim().max(220).nullable().optional(),
  quickTags: z.array(z.string().trim().min(1).max(40)).max(10).optional(),
  photo: z
    .object({
      dataUrl: z.string().refine(isSafePhotoUrl, 'Unsupported or oversized photo format.'),
      width: z.number().int().min(1).max(4096).optional(),
      height: z.number().int().min(1).max(4096).optional(),
    })
    .optional(),
  checkpoints: z.array(spotCheckpointSchema).max(20).optional(),
  confirmedNotTrespassing: z.literal(true, {
    message: 'Confirm this spot is publicly accessible and does not require trespassing.',
  }),
});

export const reviewSubmissionSchema = z.object({
  rating: z.number().int().min(1).max(5),
  body: z.string().trim().min(10, 'Write at least 10 characters about your visit.').max(800),
  stillOpenVote: z.boolean().default(true),
  visitDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format.')
    .optional(),
});

export const reportSubmissionSchema = z.object({
  targetType: z.enum(['spot', 'review', 'photo']),
  targetId: z.string().trim().min(1),
  reason: z.enum(['closed', 'wrong_location', 'unsafe_trespassing', 'fake_spam', 'inappropriate']),
  details: z.string().trim().max(500).optional(),
});

export const moderateSpotSchema = z.object({
  decision: z.enum(['approve', 'reject', 'verify_scout', 'unverify_scout', 'mark_closed']),
  notes: z.string().trim().max(300).optional(),
});

export const adminPhotoUploadSchema = z.object({
  dataUrl: z.string().refine(isSafePhotoUrl, 'Unsupported or oversized photo format.'),
  width: z.number().int().min(1).max(4096).optional(),
  height: z.number().int().min(1).max(4096).optional(),
  alt: z.string().trim().min(1).max(160).optional(),
  caption: z.string().trim().max(240).optional(),
  isCover: z.boolean().optional(),
});

export const resolveMapsLinkSchema = z.object({
  url: z.string().trim().min(1, 'Paste a Google Maps link.').max(2048),
});

export const adminUpdateSpotSchema = z.object({
  name: z.string().trim().min(3, 'Spot name must be at least 3 characters.').max(120),
  summary: z.string().trim().min(10, 'Summary must be at least 10 characters.').max(240),
  description: z.string().trim().min(10, 'Description must be at least 10 characters.').max(2000),
  locality: z.string().trim().min(2, 'Enter the locality or landmark.').max(120),
  categorySlugs: z.array(z.string().trim().min(1).max(60)).min(1, 'Select at least one category.').max(8),
  vibeTags: z.array(z.string().trim().min(1).max(40)).max(15).default([]),
  budgetTier: z.enum(['free', 'under_200', '200_500', '500_1500', '1500_plus']),
  estimatedSpendText: z.string().trim().min(2, 'Enter estimated spend text.').max(120),
  bestTimeToVisit: z.string().trim().min(2, 'Enter best time to visit.').max(120),
  openingHoursText: z.string().trim().max(160).nullable().optional(),
  transitNote: z.string().trim().min(2, 'Enter a transit note.').max(300),
  accessibilityNote: z.string().trim().max(300).default('Not specified yet.'),
  safetyWarning: z.string().trim().max(400).nullable().optional(),
  verificationStatus: z.enum(['unverified', 'community_reviewed', 'scout_verified']),
  publishStatus: z.enum(['published', 'closed', 'archived']).optional(),
  googleRating: z
    .number()
    .finite()
    .min(1, 'Google rating must be between 1.0 and 5.0.')
    .max(5, 'Google rating must be between 1.0 and 5.0.')
    .nullable()
    .optional(),
  googleReviewCount: z
    .number()
    .int('Google review count must be a whole number.')
    .min(0, 'Google review count cannot be negative.')
    .nullable()
    .optional(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  checkpoints: z.array(spotCheckpointSchema).max(20).default([]),
  returnDeadline: z.string().trim().max(120).nullable().optional(),
  roundTripBudgetPp: z.string().trim().max(80).nullable().optional(),
  mobileSignal: z.enum(MOBILE_SIGNAL_OPTIONS as [string, ...string[]]).nullable().optional(),
  shadeSeating: z.enum(SHADE_SEATING_OPTIONS as [string, ...string[]]).nullable().optional(),
  waterWashroom: z.enum(WATER_WASHROOM_OPTIONS as [string, ...string[]]).nullable().optional(),
  sunsetSafety: z.enum(SUNSET_SAFETY_OPTIONS as [string, ...string[]]).nullable().optional(),
  lastVerifiedAt: z.string().trim().max(40).nullable().optional(),
  seasonStatusNote: z.string().trim().max(220).nullable().optional(),
  quickTags: z.array(z.string().trim().min(1).max(40)).max(10).optional(),
});

export const adminSpotStatusSchema = z
  .object({
    publishStatus: z.enum(['published', 'closed', 'archived']),
  })
  .strict();

export const resolveReportSchema = z.object({
  decision: z.enum(['resolved', 'dismissed']),
  notes: z.string().trim().max(300).optional(),
});

export const profileUpdateSchema = z
  .object({
    displayName: z
      .string()
      .trim()
      .min(2, 'Display name must be at least 2 characters.')
      .max(40, 'Display name must be 40 characters or fewer.'),
    avatarId: z
      .string()
      .trim()
      .refine((val) => isValidAvatarId(val), 'Choose one of the 12 built-in avatars.'),
  })
  .strict();

export const spotCheckinSchema = z
  .object({
    status: z.enum(CHECKIN_STATUSES),
    note: z.string().trim().max(180, 'Keep your quick note under 180 characters.').optional(),
  })
  .strict();

export const guestTipSubmissionSchema = z
  .object({
    tipType: z.enum(GUEST_TIP_TYPES as [string, ...string[]]),
    note: z
      .string()
      .trim()
      .max(140, 'Keep your quick tip under 140 characters.')
      .optional(),
  })
  .strict();

export const resolveGuestTipSchema = z
  .object({
    decision: z.enum(['resolved', 'dismissed']),
    notes: z.string().trim().max(300).optional(),
  })
  .strict();

export type SpotSubmissionInput = z.infer<typeof spotSubmissionSchema>;
export type ReviewSubmissionInput = z.infer<typeof reviewSubmissionSchema>;
export type ReportSubmissionInput = z.infer<typeof reportSubmissionSchema>;
export type ModerateSpotInput = z.infer<typeof moderateSpotSchema>;
export type AdminPhotoUploadInput = z.infer<typeof adminPhotoUploadSchema>;
export type AdminUpdateSpotInput = z.infer<typeof adminUpdateSpotSchema>;
export type AdminSpotStatusInput = z.infer<typeof adminSpotStatusSchema>;
export type ResolveReportInput = z.infer<typeof resolveReportSchema>;
export type ProfileUpdateInput = z.infer<typeof profileUpdateSchema>;
export type SpotCheckinInput = z.infer<typeof spotCheckinSchema>;
export type GuestTipSubmissionInput = z.infer<typeof guestTipSubmissionSchema>;
export type ResolveGuestTipInput = z.infer<typeof resolveGuestTipSchema>;
