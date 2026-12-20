import type {
  GuestTipType,
  MobileSignal,
  ShadeSeating,
  Spot,
  SunsetSafety,
  TripIntentFilter,
  WaterWashroom,
} from '../types/spot.ts';

export const MOBILE_SIGNAL_OPTIONS: readonly MobileSignal[] = ['Strong', 'Patchy', 'None'];
export const SHADE_SEATING_OPTIONS: readonly ShadeSeating[] = ['Good', 'Limited', 'None'];
export const WATER_WASHROOM_OPTIONS: readonly WaterWashroom[] = [
  'Available',
  'Nearby only',
  'None',
];
export const SUNSET_SAFETY_OPTIONS: readonly SunsetSafety[] = [
  'Safe after dusk',
  'Leave by sunset',
  'Group only',
];

export const SUGGESTED_QUICK_TAGS: readonly string[] = [
  'Worth the Commute',
  'Low Crowd',
  'Bring Water',
  'Dry Season Warning',
  'Hostel Curfew Friendly',
  'Shaded Hangout',
  'Rocky After Rain',
  'Cash Recommended',
];

export const GUEST_TIP_TYPES: readonly GuestTipType[] = [
  'still_good',
  'dry_closed',
  'crowded',
  'outdated_fare',
];

export interface GuestTipMeta {
  label: string;
  tone: 'lime' | 'coral' | 'amber' | 'slate';
}

export const GUEST_TIP_META: Record<GuestTipType, GuestTipMeta> = {
  still_good: { label: 'Still Good', tone: 'lime' },
  dry_closed: { label: 'Dry / Closed', tone: 'coral' },
  crowded: { label: 'Crowded', tone: 'amber' },
  outdated_fare: { label: 'Outdated Fare / Route', tone: 'slate' },
};

export interface TripIntentMeta {
  id: TripIntentFilter;
  label: string;
}

export const TRIP_INTENT_OPTIONS: readonly TripIntentMeta[] = [
  { id: 'under_200', label: 'Under ₹200' },
  { id: 'easy_transit', label: 'Easy Bus/Train' },
  { id: 'sunset', label: 'Sunset / Golden Hour' },
  { id: 'sunrise', label: 'Morning / Sunrise' },
];

/**
 * Formats an ISO timestamp / date string into a crisp "Dec 2026" freshness label.
 */
export function formatVerifiedMonthYear(value: string | null | undefined): string | null {
  if (!value || !value.trim()) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
}

/**
 * Converts a timestamp or ISO date into YYYY-MM-DD for HTML date inputs.
 */
export function toDateInputValue(value: string | null | undefined): string {
  if (!value || !value.trim()) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(value.trim())) return value.trim().slice(0, 10);
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toISOString().slice(0, 10);
}

/**
 * Checks whether a spot has at least one Survival Sheet field populated.
 */
export function hasSurvivalDetails(
  spot: Pick<
    Spot,
    | 'returnDeadline'
    | 'roundTripBudgetPp'
    | 'mobileSignal'
    | 'shadeSeating'
    | 'waterWashroom'
    | 'sunsetSafety'
  >,
): boolean {
  return Boolean(
    spot.returnDeadline?.trim() ||
      spot.roundTripBudgetPp?.trim() ||
      spot.mobileSignal ||
      spot.shadeSeating ||
      spot.waterWashroom ||
      spot.sunsetSafety,
  );
}

/**
 * Assigns an After-Hours Editorial semantic tone to a quick tag.
 */
export function getQuickTagTone(tag: string): 'lime' | 'coral' | 'amber' | 'slate' {
  const lower = tag.toLowerCase();
  if (/dry|closed|warning|unsafe|caution|slippery|rocky/.test(lower)) return 'coral';
  if (/crowd|group|cash|bring water|limited|patchy/.test(lower)) return 'amber';
  if (/worth|low crowd|shaded|friendly|quiet|safe|open|clean/.test(lower)) return 'lime';
  return 'slate';
}

/**
 * Normalizes comma-separated or array quick tags safely (deduped, trimmed, capped).
 */
export function normalizeQuickTags(input: string[] | string | null | undefined): string[] {
  const raw = Array.isArray(input)
    ? input
    : typeof input === 'string'
      ? input.split(',')
      : [];
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const item of raw) {
    const trimmed = item.trim().slice(0, 40);
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(trimmed);
    if (cleaned.length >= 10) break;
  }
  return cleaned;
}

/**
 * Safely parses a nullable date string (YYYY-MM-DD or ISO) into a JS Date or null.
 */
export function parseOptionalDate(raw: string | null | undefined): Date | null {
  if (!raw || !raw.trim()) return null;
  const trimmed = raw.trim();
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? `${trimmed}T00:00:00.000Z` : trimmed;
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}
