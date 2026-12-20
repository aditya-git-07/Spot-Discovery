import { MapPinOff, Plus } from 'lucide-react';

interface UnlaunchedCityStateProps {
  cityLabel: string;
  onAddFirstSpot: () => void;
  onBrowseChennai: () => void;
}

/**
 * Clean empty state shown when the user's detected city/radius has 0 published spots.
 * Prevents cross-city leakage while inviting students to seed their local zone.
 */
export function UnlaunchedCityState({
  cityLabel,
  onAddFirstSpot,
  onBrowseChennai,
}: UnlaunchedCityStateProps) {
  return (
    <div className="rounded-2xl border border-[#23282E] bg-[#15181B] px-6 py-14 text-center sm:px-10 sm:py-16">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-[#FF5E3A]/40 bg-[#FF5E3A]/10 text-[#FF5E3A]">
        <MapPinOff className="h-6 w-6" aria-hidden="true" />
      </div>

      <h2 className="mt-5 font-display text-2xl font-bold text-[#F3F5F7] sm:text-3xl">
        Spot Discovery isn&apos;t live in {cityLabel} yet
      </h2>

      <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-[#A8B1BC]">
        We keep every city curated—help us kick off this zone by dropping your favorite local spots.
      </p>

      <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
        <button
          type="button"
          onClick={onAddFirstSpot}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#B8FF2C] px-5 py-2.5 text-sm font-semibold text-[#0B0D0E] hover:bg-[#C9FF59] transition-colors cursor-pointer"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Add the First Spot Here</span>
        </button>

        <button
          type="button"
          onClick={onBrowseChennai}
          className="min-h-[44px] px-4 py-2 text-sm font-medium text-[#A8B1BC] underline-offset-4 hover:text-[#F3F5F7] hover:underline transition-colors cursor-pointer"
        >
          Browse Chennai (SRM KTR) spots
        </button>
      </div>
    </div>
  );
}
