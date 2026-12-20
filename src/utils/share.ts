import { BUDGET_LABELS, type Spot } from '../types/spot.ts';
import { buildDirectionsUrl } from './geo.ts';
import { formatVerifiedMonthYear } from './survival.ts';

export interface ShareSpotInput {
  spot: Pick<
    Spot,
    | 'name'
    | 'slug'
    | 'locality'
    | 'lat'
    | 'lng'
    | 'verificationStatus'
    | 'budgetTier'
    | 'bestTimeToVisit'
    | 'transitNote'
    | 'nearestTransit'
    | 'latestCheckin'
    | 'returnDeadline'
    | 'roundTripBudgetPp'
    | 'lastVerifiedAt'
  >;
  regionLabel?: string;
  url: string;
}

/**
 * Builds a concise WhatsApp-ready weekend plan share message (zero API cost).
 */
export function buildSpotShareText({ spot, regionLabel, url }: ShareSpotInput): string {
  const verifiedDate = formatVerifiedMonthYear(spot.lastVerifiedAt);
  const statusTag = verifiedDate
    ? ` · Verified ${verifiedDate}`
    : spot.verificationStatus === 'scout_verified'
      ? ' · TAR Verified ✓'
      : '';
  const area = regionLabel?.trim() || spot.locality;
  const lines = [`📍 ${spot.name}${statusTag}`, `Area: ${area} · Best time: ${spot.bestTimeToVisit}`];

  const budgetLabel = spot.roundTripBudgetPp?.trim() || BUDGET_LABELS[spot.budgetTier] || 'Free';
  const planParts = [`💸 Round-trip: ${budgetLabel}`];
  if (spot.returnDeadline?.trim()) {
    planParts.push(`⏰ Return: ${spot.returnDeadline.trim()}`);
  }
  lines.push(planParts.join(' · '));

  if (spot.nearestTransit) {
    const dist =
      spot.nearestTransit.distanceMeters < 1000
        ? `${Math.round(spot.nearestTransit.distanceMeters)} m`
        : `${(spot.nearestTransit.distanceMeters / 1000).toFixed(1)} km`;
    lines.push(`🚆 Nearest station: ${spot.nearestTransit.name} (${dist})`);
  } else if (spot.transitNote?.trim()) {
    const shortNote = spot.transitNote.trim().slice(0, 90);
    lines.push(`🚌 Commute: ${shortNote}${spot.transitNote.trim().length > 90 ? '…' : ''}`);
  }

  if (spot.latestCheckin) {
    lines.push(`⚡ ${spot.latestCheckin.summaryText}`);
  }

  lines.push(`🔗 Spot: ${url}`);
  if (Number.isFinite(spot.lat) && Number.isFinite(spot.lng)) {
    lines.push(`🗺 Maps: ${buildDirectionsUrl(spot.lat, spot.lng, spot.name)}`);
  }

  return lines.join('\n');
}

export function escapeHtmlAttr(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
