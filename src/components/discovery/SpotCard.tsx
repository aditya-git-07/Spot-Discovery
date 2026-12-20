import { useState } from 'react';
import { Bookmark, Check, Share2, TrainFront, TrainTrack, TramFront } from 'lucide-react';
import {
  BUDGET_LABELS,
  TRAVEL_MODE_LABELS,
  type SpotCheckinSummary,
  type SpotWithDistance,
  type StationType,
} from '../../types/spot';
import { getCategoryName } from '../../data/categories';
import { formatDistance } from '../../utils/geo';
import { formatDistanceWithContext } from '../../utils/location';
import { buildSpotShareText } from '../../utils/share';
import {
  STATION_TYPE_LABELS,
  formatTransitDistance,
  isWithinBadgeRange,
} from '../../utils/transit';
import { buildTrustSignals } from '../../utils/trust';
import { SpotImage } from '../shared/SpotImage';

function StationIcon({ type }: { type: StationType }) {
  if (type === 'metro') return <TrainFront className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  if (type === 'suburban_train') return <TramFront className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  return <TrainTrack className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
}

const CHECKIN_TEXT_CLASSES: Record<SpotCheckinSummary['tone'], string> = {
  lime: 'text-[#B8FF2C]',
  amber: 'text-[#FBBF24]',
  coral: 'text-[#FF5E3A]',
  slate: 'text-[#A8B1BC]',
};

interface SpotCardProps {
  spot: SpotWithDistance;
  isSaved: boolean;
  onToggleSave: (spotId: string) => void;
  onOpen: (slug: string) => void;
  featured?: boolean;
  usingGps?: boolean;
}

/**
 * Editorial photography-first spot card.
 * Enforces zero-pill metadata discipline: unboxed text with `·` separators.
 */
export function SpotCard({
  spot,
  isSaved,
  onToggleSave,
  onOpen,
  featured = false,
  usingGps = false,
}: SpotCardProps) {
  const [copied, setCopied] = useState(false);
  const cover = spot.photos.find((p) => p.isCover) ?? spot.photos[0];
  const trust = buildTrustSignals(spot);
  const primaryCategory = spot.categorySlugs[0] ? getCategoryName(spot.categorySlugs[0]) : 'Spot';
  const primaryMode = spot.recommendedModes[0] ? TRAVEL_MODE_LABELS[spot.recommendedModes[0]] : 'Road';

  async function handleShare(e: React.MouseEvent) {
    e.stopPropagation();
    const url = `${window.location.origin}/spots/${encodeURIComponent(spot.slug)}`;
    const text = buildSpotShareText({ spot, url });
    try {
      if (navigator.share) {
        await navigator.share({ title: spot.name, text });
        return;
      }
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      try {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
      } catch {
        // User cancelled native share sheet or clipboard denied
      }
    }
  }

  return (
    <article
      className={`group flex flex-col overflow-hidden rounded-xl border border-[#23282E] bg-[#15181B] transition-colors duration-200 hover:border-[#323942] ${
        featured ? 'lg:col-span-2' : ''
      }`}
    >
      <div className="relative aspect-video w-full overflow-hidden bg-[#1C2024]">
        <button
          type="button"
          onClick={() => onOpen(spot.slug)}
          aria-label={`Open ${spot.name}`}
          className="block h-full w-full cursor-pointer text-left"
        >
          <SpotImage
            src={cover?.url}
            alt={cover?.alt ?? spot.name}
            title={spot.name}
            className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#0B0D0E]/75 via-[#0B0D0E]/20 to-transparent"
          />
        </button>

        {/* Clean floating action controls (Share + Bookmark) */}
        <div className="absolute right-3 top-3 flex items-center gap-1.5">
          <button
            type="button"
            onClick={(e) => void handleShare(e)}
            aria-label={copied ? `Copied ${spot.name} link` : `Share ${spot.name}`}
            title={copied ? 'Copied!' : 'Share spot'}
            className={`inline-flex h-10 w-10 items-center justify-center rounded-lg backdrop-blur-md transition-colors cursor-pointer ${
              copied
                ? 'bg-[#B8FF2C] text-[#0B0D0E]'
                : 'bg-[#0B0D0E]/70 text-[#F3F5F7] hover:bg-[#0B0D0E]/90'
            }`}
          >
            {copied ? (
              <Check className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Share2 className="h-4 w-4" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleSave(spot.id);
            }}
            aria-label={isSaved ? `Remove ${spot.name} from saved` : `Save ${spot.name}`}
            aria-pressed={isSaved}
            className={`inline-flex h-10 w-10 items-center justify-center rounded-lg backdrop-blur-md transition-colors cursor-pointer ${
              isSaved
                ? 'bg-[#B8FF2C] text-[#0B0D0E]'
                : 'bg-[#0B0D0E]/70 text-[#F3F5F7] hover:bg-[#0B0D0E]/90'
            }`}
          >
            <Bookmark className="h-4 w-4" fill={isSaved ? 'currentColor' : 'none'} aria-hidden="true" />
          </button>
        </div>

        {spot.isGoldenHour && (
          <span className="pointer-events-none absolute bottom-3 left-4 text-xs font-medium text-[#FF5E3A]">
            Golden Hour
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col justify-between gap-3 p-4">
        <div>
          <button
            type="button"
            onClick={() => onOpen(spot.slug)}
            className="text-left text-[17px] font-semibold leading-snug text-[#F3F5F7] transition-colors group-hover:text-[#B8FF2C] line-clamp-2 cursor-pointer"
          >
            {spot.name}
          </button>
          <p className="mt-1.5 text-sm leading-relaxed text-[#A8B1BC] line-clamp-2 dark-copy">
            {spot.summary}
          </p>
        </div>

        <div className="flex flex-col gap-1 border-t border-[#23282E] pt-3 text-xs">
          <p className="text-[#A8B1BC] font-mono-tabular">
            {primaryCategory} ·{' '}
            {formatDistanceWithContext(spot.distanceKm, formatDistance(spot.distanceKm), usingGps)} ·{' '}
            {BUDGET_LABELS[spot.budgetTier]}
          </p>
          <p
            title={trust.badgeTooltip}
            className={trust.isLimeHighlighted ? 'text-[#B8FF2C] font-medium' : 'text-[#848E9A]'}
          >
            {primaryMode} · {trust.badgeLabel}
          </p>
          {spot.nearestTransit && isWithinBadgeRange(spot.nearestTransit.distanceMeters) && (
            <p className="mt-0.5 flex items-center gap-1.5 text-[#38BDF8] font-medium font-mono-tabular truncate">
              <StationIcon type={spot.nearestTransit.stationType} />
              <span className="truncate">
                {STATION_TYPE_LABELS[spot.nearestTransit.stationType]} ·{' '}
                {formatTransitDistance(spot.nearestTransit.distanceMeters)}
              </span>
            </p>
          )}
          {spot.latestCheckin && (
            <p
              className={`mt-0.5 truncate text-[11px] font-medium ${CHECKIN_TEXT_CLASSES[spot.latestCheckin.tone]}`}
            >
              ● {spot.latestCheckin.label} · {spot.latestCheckin.relativeTime}
            </p>
          )}
        </div>
      </div>
    </article>
  );
}
