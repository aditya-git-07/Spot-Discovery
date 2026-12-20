import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bookmark,
  ExternalLink,
  Flag,
  Share2,
} from 'lucide-react';
import { getCategoryName } from '../../data/categories';
import {
  BUDGET_LABELS,
  TRAVEL_MODE_LABELS,
  type CheckinStatus,
  type RegionAnchor,
  type SpotCheckinSummary,
  type SpotWithDistance,
} from '../../types/spot';
import { CHECKIN_STATUSES, CHECKIN_STATUS_META } from '../../utils/checkins';
import { buildDirectionsUrl, formatCoordinates, formatDistance } from '../../utils/geo';
import { formatDistanceWithContext, formatRegionLabel } from '../../utils/location';
import { buildSpotShareText } from '../../utils/share';
import {
  formatVerifiedMonthYear,
  getQuickTagTone,
  hasSurvivalDetails,
} from '../../utils/survival';
import { buildTrustSignals } from '../../utils/trust';
import { useAuth } from '../../contexts/AuthContext';
import { SpotCard } from '../discovery/SpotCard';
import { GuestTipWidget } from '../detail/GuestTipWidget';
import { LightboxModal } from '../detail/LightboxModal';
import { ReportModal } from '../detail/ReportModal';
import { RouteCheckpointsSection } from '../detail/RouteCheckpointsSection';
import { SurvivalSheetCard } from '../detail/SurvivalSheetCard';
import { TransitConnectivitySection } from '../detail/TransitConnectivitySection';
import { SpotImage } from '../shared/SpotImage';

const CHECKIN_PILL_STYLES: Record<SpotCheckinSummary['tone'], string> = {
  lime: 'border-[#B8FF2C]/45 bg-[#B8FF2C]/10 text-[#B8FF2C]',
  amber: 'border-[#F59E0B]/45 bg-[#F59E0B]/10 text-[#FBBF24]',
  coral: 'border-[#FF5E3A]/45 bg-[#FF5E3A]/10 text-[#FF5E3A]',
  slate: 'border-[#323942] bg-[#0B0D0E] text-[#D4DAE2]',
};

interface SpotDetailViewProps {
  spot: SpotWithDistance;
  nearbySpots: SpotWithDistance[];
  anchor: RegionAnchor;
  usingGps?: boolean;
  isSaved: boolean;
  savedIds: string[];
  onBack: () => void;
  onToggleSave: (spotId: string) => void;
  onOpenSpot: (slug: string) => void;
  onAddReview: (
    spotId: string,
    payload: { rating: number; body: string; stillOpenVote: boolean },
  ) => Promise<{ ok: boolean; error?: string }>;
  onCheckin: (
    spotId: string,
    status: CheckinStatus,
  ) => Promise<{ ok: boolean; latestCheckin?: SpotCheckinSummary | null; error?: string }>;
}

export function SpotDetailView({
  spot,
  nearbySpots,
  anchor,
  usingGps = false,
  isSaved,
  savedIds,
  onBack,
  onToggleSave,
  onOpenSpot,
  onAddReview,
  onCheckin,
}: SpotDetailViewProps) {
  const { profile, openAuthPrompt } = useAuth();
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [shareNote, setShareNote] = useState<string | null>(null);
  const [checkinBusy, setCheckinBusy] = useState<CheckinStatus | null>(null);
  const [checkinFeedback, setCheckinFeedback] = useState<{ text: string; tone: 'lime' | 'coral' } | null>(null);
  const [localCheckin, setLocalCheckin] = useState<SpotCheckinSummary | null>(spot.latestCheckin ?? null);

  // Community review composer state
  const [reviewRating, setReviewRating] = useState(4);
  const [reviewBody, setReviewBody] = useState('');
  const [stillOpenVote, setStillOpenVote] = useState(true);
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewSuccess, setReviewSuccess] = useState<string | null>(null);

  const trust = buildTrustSignals(spot);
  const directionsUrl = buildDirectionsUrl(spot.lat, spot.lng, spot.name);
  const activeCheckin = localCheckin ?? spot.latestCheckin ?? null;

  useEffect(() => {
    setLocalCheckin(spot.latestCheckin ?? null);
    setCheckinFeedback(null);
  }, [spot.id, spot.latestCheckin]);

  async function handleShare() {
    const url = `${window.location.origin}/spots/${encodeURIComponent(spot.slug)}`;
    const shareText = buildSpotShareText({
      spot: { ...spot, latestCheckin: activeCheckin },
      regionLabel: formatRegionLabel(anchor),
      url,
    });
    try {
      if (navigator.share) {
        await navigator.share({ title: spot.name, text: shareText });
        return;
      }
      await navigator.clipboard.writeText(shareText);
      setShareNote('Plan copied!');
      window.setTimeout(() => setShareNote(null), 2200);
    } catch {
      try {
        await navigator.clipboard.writeText(url);
        setShareNote('Link copied!');
        window.setTimeout(() => setShareNote(null), 2200);
      } catch {
        setShareNote('Copy URL from address bar');
        window.setTimeout(() => setShareNote(null), 2500);
      }
    }
  }

  async function handleQuickCheckin(status: CheckinStatus) {
    if (!profile) {
      openAuthPrompt('Sign in with Google to share a live crowd or condition check-in.');
      return;
    }
    setCheckinBusy(status);
    setCheckinFeedback(null);
    try {
      const result = await onCheckin(spot.id, status);
      if (!result.ok) {
        setCheckinFeedback({
          text: result.error ?? 'Could not record your check-in right now.',
          tone: 'coral',
        });
        return;
      }
      if (result.latestCheckin) {
        setLocalCheckin(result.latestCheckin);
      }
      setCheckinFeedback({
        text: `Checked in as ${CHECKIN_STATUS_META[status].label}. Thanks for updating fellow students!`,
        tone: 'lime',
      });
    } finally {
      setCheckinBusy(null);
    }
  }

  async function handleReviewSubmit(event: FormEvent) {
    event.preventDefault();
    setReviewSuccess(null);

    if (!profile) {
      openAuthPrompt('Sign in with Google to share a visit note and confirm if this spot is open.');
      return;
    }

    const trimmed = reviewBody.trim();
    if (trimmed.length < 10) {
      setReviewError('Write at least 10 characters about your visit.');
      return;
    }
    setReviewError(null);
    setReviewSubmitting(true);
    try {
      const result = await onAddReview(spot.id, {
        rating: reviewRating,
        body: trimmed,
        stillOpenVote,
      });
      if (!result.ok) {
        setReviewError(result.error ?? 'Could not save your note right now.');
        return;
      }
      setReviewBody('');
      setReviewSuccess('Your note is saved. Posting again updates your existing note for this spot.');
    } finally {
      setReviewSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-7xl px-4 pb-24 pt-6 sm:px-6 lg:px-8 lg:pb-16">
      {/* Top Action Bar */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[40px] items-center gap-2 text-sm font-medium text-[#A8B1BC] hover:text-[#F3F5F7] cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Discover</span>
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onToggleSave(spot.id)}
            aria-pressed={isSaved}
            className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors cursor-pointer ${
              isSaved
                ? 'bg-[#B8FF2C] text-[#0B0D0E]'
                : 'border border-[#23282E] bg-[#15181B] text-[#F3F5F7] hover:border-[#323942]'
            }`}
          >
            <Bookmark className="h-4 w-4" fill={isSaved ? 'currentColor' : 'none'} aria-hidden="true" />
            <span>{isSaved ? 'Saved' : 'Save'}</span>
          </button>

          <button
            type="button"
            onClick={handleShare}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[#23282E] bg-[#15181B] px-3.5 py-2 text-sm font-medium text-[#F3F5F7] hover:border-[#323942] cursor-pointer"
          >
            <Share2 className="h-4 w-4" aria-hidden="true" />
            <span>{shareNote ?? 'Share'}</span>
          </button>
        </div>
      </div>

      {/* Editorial Photo Frame (opens fullscreen Lightbox when photos exist) */}
      <section className="mb-10 overflow-hidden rounded-2xl border border-[#23282E] bg-[#15181B]">
        {spot.photos.length > 0 ? (
          <button
            type="button"
            onClick={() => setLightboxIndex(0)}
            aria-label={`Open ${spot.name} photo viewer`}
            className="group relative block aspect-[16/9] w-full overflow-hidden bg-[#1C2024] sm:max-h-[500px] cursor-pointer"
          >
            <SpotImage
              src={spot.photos[0]?.url}
              alt={spot.photos[0]?.alt ?? spot.name}
              title={spot.name}
              loading="eager"
              className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.02]"
            />
            <span className="absolute bottom-4 right-4 rounded-lg bg-[#0B0D0E]/82 px-3 py-1.5 text-xs font-medium text-[#F3F5F7] backdrop-blur-sm">
              View fullscreen
            </span>
          </button>
        ) : (
          <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#1C2024] sm:max-h-[500px]">
            <SpotImage
              alt={spot.name}
              title={spot.name}
              loading="eager"
              className="h-full w-full object-cover"
            />
          </div>
        )}
      </section>

      {/* 2-Column Editorial Layout: 65% Story / 35% Quick Facts */}
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
        <div className="space-y-10 lg:col-span-8">
          {/* Header & Story */}
          <section>
            <p className="text-sm text-[#848E9A]">
              {spot.categorySlugs.map(getCategoryName).join(' · ')} · {spot.locality}
              {spot.isGoldenHour && (
                <span className="text-[#FF5E3A] font-medium"> · Golden Hour</span>
              )}
            </p>
            <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-[#F3F5F7] sm:text-5xl leading-[1.08]">
              {spot.name}
            </h1>
            <p className="mt-4 max-w-[66ch] text-lg leading-relaxed text-[#A8B1BC] dark-copy">
              {spot.summary}
            </p>
            <p className="mt-5 max-w-[66ch] text-[15px] leading-relaxed text-[#D4DAE2] dark-copy">
              {spot.description}
            </p>
          </section>

          {/* Conditional Safety Warning */}
          {spot.safetyWarning && (
            <section className="rounded-xl border border-[#FF5E3A]/40 bg-[#FF5E3A]/10 p-5">
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#FF5E3A]" aria-hidden="true" />
                <div>
                  <h2 className="text-sm font-semibold text-[#F3F5F7]">Safety &amp; Access Notice</h2>
                  <p className="mt-1 text-sm leading-relaxed text-[#E7CFC8]">{spot.safetyWarning}</p>
                </div>
              </div>
            </section>
          )}

          {/* TAR (Team Approved Recommendation) & Freshness Signals */}
          <section className="rounded-xl border border-[#23282E] bg-[#15181B] p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#23282E] pb-4">
              <div>
                <h2 className="font-display text-xl font-semibold text-[#F3F5F7]">
                  Team Approved Recommendation &amp; Freshness
                </h2>
                <p className="mt-0.5 text-xs text-[#848E9A]">
                  TAR verification status, source transparency, and last confirmed visit.
                </p>
              </div>
              <span
                title={trust.badgeTooltip}
                className={`text-sm font-semibold cursor-help ${
                  trust.isLimeHighlighted ? 'text-[#B8FF2C]' : 'text-[#A8B1BC]'
                }`}
              >
                {trust.badgeLabel}
              </span>
            </div>

            <dl className="mt-5 grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-[#848E9A]">Data Source</dt>
                <dd className="mt-1 font-medium text-[#F3F5F7]">{trust.sourceLabel}</dd>
              </div>
              <div>
                <dt className="text-[#848E9A]">Last Verified</dt>
                <dd
                  className={`mt-1 font-medium ${
                    formatVerifiedMonthYear(spot.lastVerifiedAt)
                      ? 'text-[#B8FF2C]'
                      : 'text-[#F3F5F7]'
                  }`}
                >
                  {formatVerifiedMonthYear(spot.lastVerifiedAt)
                    ? `Verified: ${formatVerifiedMonthYear(spot.lastVerifiedAt)}`
                    : trust.freshnessLabel}
                </dd>
              </div>
              <div>
                <dt className="text-[#848E9A]">Student Community Rating</dt>
                <dd className="mt-1 font-medium text-[#F3F5F7] font-mono-tabular">
                  {trust.studentRatingAvg !== null
                    ? `${trust.studentRatingAvg} / 5 (${trust.studentReviewCount})`
                    : 'No reviews yet'}
                </dd>
              </div>
              <div>
                <dt className="text-[#848E9A]">
                  {spot.googleRating !== null && spot.googleRating !== undefined
                    ? 'Google Rating'
                    : 'Google Rating (Live)'}
                </dt>
                <dd className="mt-1 font-medium text-[#F3F5F7] font-mono-tabular">
                  {spot.googleRating !== null && spot.googleRating !== undefined
                    ? `★ ${spot.googleRating.toFixed(1)} / 5${
                        spot.googleReviewCount !== null && spot.googleReviewCount !== undefined
                          ? ` (${spot.googleReviewCount.toLocaleString()})`
                          : ''
                      }`
                    : spot.googleRatingLive !== null
                      ? `${spot.googleRatingLive} / 5`
                      : 'Not linked'}
                </dd>
              </div>
            </dl>

            {spot.quickTags && spot.quickTags.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-2" aria-label="Quick field tags">
                {spot.quickTags.map((tag) => {
                  const tone = getQuickTagTone(tag);
                  return (
                    <span
                      key={tag}
                      className={`inline-flex items-center rounded-md border px-2.5 py-1 text-[11px] font-semibold ${CHECKIN_PILL_STYLES[tone]}`}
                    >
                      {tag}
                    </span>
                  );
                })}
              </div>
            )}

            {spot.seasonStatusNote?.trim() && (
              <div className="mt-4 rounded-lg border border-[#B8FF2C]/30 bg-[#B8FF2C]/8 px-3.5 py-2.5 text-xs leading-relaxed text-[#E4F0D0]">
                <span className="font-semibold text-[#B8FF2C]">Right now: </span>
                <span>{spot.seasonStatusNote.trim()}</span>
              </div>
            )}

            <p className="mt-5 border-t border-[#23282E] pt-4 text-xs leading-relaxed text-[#848E9A]">
              Spot Discovery separates community facts, team checks, and live external data.
              We never average or invent missing ratings.
            </p>
          </section>

          {/* Live Crowd & Condition Check-In */}
          <section className="rounded-xl border border-[#23282E] bg-[#15181B] p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-semibold text-[#F3F5F7]">
                  Live Condition Check-In
                </h2>
                <p className="mt-0.5 text-xs text-[#848E9A]">
                  One-tap status updates from students who visited recently.
                </p>
              </div>
              {activeCheckin ? (
                <span
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${CHECKIN_PILL_STYLES[activeCheckin.tone]}`}
                >
                  <span aria-hidden="true">●</span>
                  <span>{activeCheckin.summaryText}</span>
                </span>
              ) : (
                <span className="text-xs text-[#848E9A]">No check-ins yet</span>
              )}
            </div>

            <div
              className="mt-4 flex flex-wrap gap-2"
              role="group"
              aria-label="Submit current spot condition"
            >
              {CHECKIN_STATUSES.map((status) => {
                const meta = CHECKIN_STATUS_META[status];
                const isBusy = checkinBusy === status;
                return (
                  <button
                    key={status}
                    type="button"
                    disabled={checkinBusy !== null}
                    onClick={() => void handleQuickCheckin(status)}
                    className={`min-h-[40px] rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors disabled:opacity-60 cursor-pointer ${
                      activeCheckin?.status === status
                        ? CHECKIN_PILL_STYLES[meta.tone]
                        : 'border-[#23282E] bg-[#0B0D0E] text-[#D4DAE2] hover:border-[#B8FF2C]/60 hover:text-[#F3F5F7]'
                    }`}
                  >
                    {isBusy ? 'Saving...' : meta.label}
                  </button>
                );
              })}
            </div>

            {checkinFeedback && (
              <p
                role={checkinFeedback.tone === 'coral' ? 'alert' : 'status'}
                className={`mt-3 text-xs font-medium ${
                  checkinFeedback.tone === 'lime' ? 'text-[#B8FF2C]' : 'text-[#FF5E3A]'
                }`}
              >
                {checkinFeedback.text}
              </p>
            )}

            <GuestTipWidget spotId={spot.id} />
          </section>

          {/* Route Checkpoints / Waypoints (hidden when empty) */}
          <RouteCheckpointsSection checkpoints={spot.checkpoints} />

          {/* Public Transport Connectivity & Survival Sheet */}
          {hasSurvivalDetails(spot) ? (
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 xl:items-start">
              <div className="xl:col-span-7">
                <TransitConnectivitySection spot={spot} anchor={anchor} />
              </div>
              <div className="xl:col-span-5">
                <SurvivalSheetCard spot={spot} />
              </div>
            </div>
          ) : (
            <TransitConnectivitySection spot={spot} anchor={anchor} />
          )}

          {/* Community Reviews */}
          <section className="space-y-5">
            <div className="flex items-baseline justify-between gap-4">
              <h2 className="font-display text-2xl font-semibold text-[#F3F5F7]">
                Student Reviews
              </h2>
              <span className="text-xs text-[#848E9A] font-mono-tabular">
                {spot.reviews.length} {spot.reviews.length === 1 ? 'review' : 'reviews'}
              </span>
            </div>

            {spot.reviews.length === 0 ? (
              <p className="rounded-xl border border-[#23282E] bg-[#15181B] p-6 text-sm text-[#A8B1BC]">
                No student notes yet for this spot. Visit it and share honest spend, crowd, or timing tips below.
              </p>
            ) : (
              <div className="space-y-3">
                {spot.reviews.map((review) => (
                  <article
                    key={review.id}
                    className="rounded-xl border border-[#23282E] bg-[#15181B] p-5"
                  >
                    <div className="flex items-baseline justify-between gap-3 text-xs text-[#848E9A]">
                      <span className="font-semibold text-[#F3F5F7]">{review.authorHandle}</span>
                      <span className="font-mono-tabular">
                        {review.rating}/5 · {review.visitDate}
                      </span>
                    </div>
                    <p className="mt-2.5 text-sm leading-relaxed text-[#D4DAE2] dark-copy">
                      {review.body}
                    </p>
                  </article>
                ))}
              </div>
            )}

            <form
              onSubmit={handleReviewSubmit}
              className="rounded-xl border border-[#23282E] bg-[#15181B] p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label htmlFor="review-body" className="text-sm font-semibold text-[#F3F5F7]">
                  Add or update your visit note
                </label>
                <div className="flex items-center gap-1.5" role="group" aria-label="Rating out of 5">
                  {[1, 2, 3, 4, 5].map((num) => (
                    <button
                      key={num}
                      type="button"
                      onClick={() => setReviewRating(num)}
                      className={`h-8 w-8 rounded-md text-xs font-semibold font-mono-tabular transition-colors cursor-pointer ${
                        reviewRating >= num
                          ? 'bg-[#B8FF2C] text-[#0B0D0E]'
                          : 'bg-[#0B0D0E] text-[#848E9A] border border-[#23282E]'
                      }`}
                    >
                      {num}
                    </button>
                  ))}
                </div>
              </div>
              <textarea
                id="review-body"
                rows={3}
                value={reviewBody}
                onChange={(e) => setReviewBody(e.target.value)}
                placeholder="Share real spend, best timing, or crowd notes..."
                className="w-full rounded-lg border border-[#23282E] bg-[#0B0D0E] p-3 text-sm text-[#F3F5F7] placeholder:text-[#64707D]"
              />
              <label className="flex items-center gap-2.5 text-xs text-[#A8B1BC] cursor-pointer">
                <input
                  type="checkbox"
                  checked={stillOpenVote}
                  onChange={(e) => setStillOpenVote(e.target.checked)}
                  className="h-4 w-4 accent-[#B8FF2C] cursor-pointer"
                />
                <span>Confirm this spot is still open and publicly accessible</span>
              </label>
              {reviewError && <p role="alert" className="text-xs text-[#FF5E3A]">{reviewError}</p>}
              {reviewSuccess && <p className="text-xs text-[#B8FF2C]">{reviewSuccess}</p>}
              <button
                type="submit"
                disabled={reviewSubmitting}
                className="min-h-[40px] rounded-lg bg-[#B8FF2C] px-4 py-2 text-sm font-semibold text-[#0B0D0E] hover:bg-[#C9FF59] disabled:opacity-60 cursor-pointer"
              >
                {reviewSubmitting
                  ? 'Saving...'
                  : profile
                    ? 'Post Note'
                    : 'Sign in to Post Note'}
              </button>
            </form>
          </section>
        </div>

        {/* Sticky Quick Facts Sidebar */}
        <aside className="lg:col-span-4">
          <div className="sticky top-24 space-y-5 rounded-2xl border border-[#23282E] bg-[#15181B] p-6">
            <h2 className="font-display text-xl font-semibold text-[#F3F5F7]">Quick Facts</h2>

            <dl className="space-y-3.5 text-sm">
              <div className="flex justify-between gap-4 border-b border-[#23282E] pb-3">
                <dt className="text-[#848E9A]">Est. spend</dt>
                <dd className="text-right font-medium text-[#F3F5F7] font-mono-tabular">
                  {spot.estimatedSpendText}
                </dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-[#23282E] pb-3">
                <dt className="text-[#848E9A]">Budget tier</dt>
                <dd className="text-right font-medium text-[#F3F5F7]">
                  {BUDGET_LABELS[spot.budgetTier]}
                </dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-[#23282E] pb-3">
                <dt className="text-[#848E9A]">
                  {usingGps ? 'From your location' : `From ${anchor.shortLabel}`}
                </dt>
                <dd className="text-right font-medium text-[#F3F5F7] font-mono-tabular">
                  {formatDistanceWithContext(
                    spot.distanceKm,
                    formatDistance(spot.distanceKm),
                    usingGps,
                  )}
                </dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-[#23282E] pb-3">
                <dt className="text-[#848E9A]">Best time</dt>
                <dd className="text-right font-medium text-[#F3F5F7]">{spot.bestTimeToVisit}</dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-[#23282E] pb-3">
                <dt className="text-[#848E9A]">Transit</dt>
                <dd className="text-right font-medium text-[#F3F5F7]">
                  {spot.recommendedModes.map((m) => TRAVEL_MODE_LABELS[m]).join(', ')}
                </dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-[#23282E] pb-3">
                <dt className="text-[#848E9A]">Entry fee</dt>
                <dd className="text-right text-[#F3F5F7]">{spot.entryFeeText ?? 'Not listed'}</dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-[#23282E] pb-3">
                <dt className="text-[#848E9A]">Opening hours</dt>
                <dd className="text-right text-[#F3F5F7]">{spot.openingHoursText ?? 'Unknown'}</dd>
              </div>
              <div className="space-y-1">
                <dt className="text-[#848E9A]">Accessibility &amp; coordinates</dt>
                <dd className="text-xs leading-relaxed text-[#A8B1BC]">{spot.accessibilityNote}</dd>
                <dd className="text-xs text-[#848E9A] font-mono-tabular">
                  {formatCoordinates(spot.lat, spot.lng)}
                </dd>
              </div>
            </dl>

            <a
              href={directionsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#B8FF2C] px-4 py-2.5 text-sm font-semibold text-[#0B0D0E] hover:bg-[#C9FF59] transition-colors"
            >
              <span>Get Directions</span>
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </a>

            <button
              type="button"
              onClick={() => {
                if (!profile) {
                  openAuthPrompt('Sign in with Google to flag a closed spot or incorrect pin.');
                  return;
                }
                setReportOpen(true);
              }}
              className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-lg text-xs font-medium text-[#A8B1BC] hover:text-[#FF5E3A] transition-colors cursor-pointer"
            >
              <Flag className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Report closed or incorrect info</span>
            </button>
          </div>
        </aside>
      </div>

      {/* Nearby Spots Strip (bridges discovery without building itinerary planner yet) */}
      {nearbySpots.length > 0 && (
        <section className="mt-16 border-t border-[#23282E] pt-12">
          <h2 className="font-display text-2xl font-semibold text-[#F3F5F7] mb-5">
            Nearby Spots to Pair With This
          </h2>
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {nearbySpots.map((near) => (
              <SpotCard
                key={near.id}
                spot={near}
                usingGps={usingGps}
                isSaved={savedIds.includes(near.id)}
                onToggleSave={onToggleSave}
                onOpen={onOpenSpot}
              />
            ))}
          </div>
        </section>
      )}

      <LightboxModal
        photos={spot.photos}
        activeIndex={lightboxIndex}
        spotName={spot.name}
        onChangeIndex={setLightboxIndex}
        onClose={() => setLightboxIndex(null)}
      />

      <ReportModal
        open={reportOpen}
        spotId={spot.id}
        spotName={spot.name}
        onClose={() => setReportOpen(false)}
      />
    </div>
  );
}
