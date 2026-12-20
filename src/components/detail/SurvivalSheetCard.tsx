import {
  Clock,
  Droplets,
  IndianRupee,
  ShieldAlert,
  Signal,
  Sun,
} from 'lucide-react';
import type { Spot } from '../../types/spot';
import { hasSurvivalDetails } from '../../utils/survival';

interface SurvivalSheetCardProps {
  spot: Spot;
}

type BadgeTone = 'lime' | 'amber' | 'coral' | 'slate';

const TONE_CLASSES: Record<BadgeTone, string> = {
  lime: 'text-[#B8FF2C]',
  amber: 'text-[#FBBF24]',
  coral: 'text-[#FF5E3A]',
  slate: 'text-[#F3F5F7]',
};

function signalTone(value: string): BadgeTone {
  if (value === 'Strong') return 'lime';
  if (value === 'Patchy') return 'amber';
  if (value === 'None') return 'coral';
  return 'slate';
}

function shadeTone(value: string): BadgeTone {
  if (value === 'Good') return 'lime';
  if (value === 'Limited') return 'amber';
  if (value === 'None') return 'coral';
  return 'slate';
}

function waterTone(value: string): BadgeTone {
  if (value === 'Available') return 'lime';
  if (value === 'Nearby only') return 'amber';
  if (value === 'None') return 'coral';
  return 'slate';
}

function sunsetTone(value: string): BadgeTone {
  if (value === 'Safe after dusk') return 'lime';
  if (value === 'Leave by sunset') return 'amber';
  if (value === 'Group only') return 'coral';
  return 'slate';
}

export function SurvivalSheetCard({ spot }: SurvivalSheetCardProps) {
  if (!hasSurvivalDetails(spot)) {
    return null;
  }

  const returnDeadline = spot.returnDeadline?.trim() || null;
  const roundTripBudgetPp = spot.roundTripBudgetPp?.trim() || null;

  return (
    <section
      aria-label="Potheri to spot survival sheet"
      className="rounded-xl border border-[#23282E] bg-[#15181B] p-5 sm:p-6"
    >
      <div className="border-b border-[#23282E] pb-3.5">
        <p className="font-mono text-[11px] font-semibold tracking-wider text-[#B8FF2C] uppercase">
          Potheri → Spot → Back
        </p>
        <h2 className="mt-1 font-display text-lg font-semibold text-[#F3F5F7] sm:text-xl">
          Survival Sheet
        </h2>
        <p className="mt-0.5 text-xs text-[#848E9A]">
          Practical round-trip checks so you make it back cleanly.
        </p>
      </div>

      <dl className="mt-4 space-y-3 text-sm">
        {returnDeadline && (
          <div className="flex items-start gap-3 rounded-lg border border-[#23282E] bg-[#0B0D0E] px-3.5 py-2.5">
            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#FF5E3A]" aria-hidden="true" />
            <div className="min-w-0">
              <dt className="text-[11px] font-medium text-[#848E9A]">Return deadline</dt>
              <dd className="mt-0.5 font-medium text-[#F3F5F7] leading-snug">{returnDeadline}</dd>
            </div>
          </div>
        )}

        {roundTripBudgetPp && (
          <div className="flex items-start gap-3 rounded-lg border border-[#23282E] bg-[#0B0D0E] px-3.5 py-2.5">
            <IndianRupee className="mt-0.5 h-4 w-4 shrink-0 text-[#B8FF2C]" aria-hidden="true" />
            <div className="min-w-0">
              <dt className="text-[11px] font-medium text-[#848E9A]">Round-trip budget</dt>
              <dd className="mt-0.5 font-mono-tabular font-medium text-[#F3F5F7] leading-snug">
                {roundTripBudgetPp}
              </dd>
            </div>
          </div>
        )}

        {spot.mobileSignal && (
          <div className="flex items-center justify-between gap-3 border-b border-[#23282E] pb-2.5 last:border-b-0 last:pb-0">
            <dt className="inline-flex items-center gap-2 text-xs text-[#A8B1BC]">
              <Signal className="h-3.5 w-3.5 text-[#848E9A]" aria-hidden="true" />
              <span>Mobile signal</span>
            </dt>
            <dd className={`text-xs font-semibold ${TONE_CLASSES[signalTone(spot.mobileSignal)]}`}>
              {spot.mobileSignal}
            </dd>
          </div>
        )}

        {spot.shadeSeating && (
          <div className="flex items-center justify-between gap-3 border-b border-[#23282E] pb-2.5 last:border-b-0 last:pb-0">
            <dt className="inline-flex items-center gap-2 text-xs text-[#A8B1BC]">
              <Sun className="h-3.5 w-3.5 text-[#848E9A]" aria-hidden="true" />
              <span>Shade &amp; seating</span>
            </dt>
            <dd className={`text-xs font-semibold ${TONE_CLASSES[shadeTone(spot.shadeSeating)]}`}>
              {spot.shadeSeating}
            </dd>
          </div>
        )}

        {spot.waterWashroom && (
          <div className="flex items-center justify-between gap-3 border-b border-[#23282E] pb-2.5 last:border-b-0 last:pb-0">
            <dt className="inline-flex items-center gap-2 text-xs text-[#A8B1BC]">
              <Droplets className="h-3.5 w-3.5 text-[#848E9A]" aria-hidden="true" />
              <span>Water / washroom</span>
            </dt>
            <dd className={`text-xs font-semibold ${TONE_CLASSES[waterTone(spot.waterWashroom)]}`}>
              {spot.waterWashroom}
            </dd>
          </div>
        )}

        {spot.sunsetSafety && (
          <div className="flex items-center justify-between gap-3 border-b border-[#23282E] pb-2.5 last:border-b-0 last:pb-0">
            <dt className="inline-flex items-center gap-2 text-xs text-[#A8B1BC]">
              <ShieldAlert className="h-3.5 w-3.5 text-[#848E9A]" aria-hidden="true" />
              <span>After sunset</span>
            </dt>
            <dd className={`text-xs font-semibold ${TONE_CLASSES[sunsetTone(spot.sunsetSafety)]}`}>
              {spot.sunsetSafety}
            </dd>
          </div>
        )}
      </dl>
    </section>
  );
}
