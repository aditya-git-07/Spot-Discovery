import { LocateFixed, MapPin, X } from 'lucide-react';

interface LocationPromptBannerProps {
  detecting: boolean;
  error: string | null;
  onDetect: () => void;
  onChooseManually: () => void;
  onDismiss: () => void;
}

/**
 * Sleek, non-blocking opt-in location banner shown after Google Sign-In
 * only when the user has not yet chosen or dismissed a location.
 */
export function LocationPromptBanner({
  detecting,
  error,
  onDetect,
  onChooseManually,
  onDismiss,
}: LocationPromptBannerProps) {
  return (
    <div
      role="region"
      aria-label="Choose your location"
      className="border-b border-[#23282E] bg-[#15181B]"
    >
      <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-3.5 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
        <div className="flex min-w-0 items-start gap-3">
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#B8FF2C]/40 bg-[#B8FF2C]/10 text-[#B8FF2C]">
            <MapPin className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-medium text-[#F3F5F7]">
              Discover spots near you — share your location so we only show places and transit around your city.
            </p>
            {error && (
              <p role="alert" className="mt-1 text-xs font-medium text-[#FF5E3A]">
                {error}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 pl-11 lg:pl-0">
          <button
            type="button"
            disabled={detecting}
            onClick={onDetect}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#B8FF2C] px-3.5 text-xs font-semibold text-[#0B0D0E] hover:bg-[#C9FF59] disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{detecting ? 'Detecting...' : 'Detect My Location'}</span>
          </button>

          <button
            type="button"
            disabled={detecting}
            onClick={onChooseManually}
            className="inline-flex min-h-[38px] items-center rounded-lg border border-[#323942] bg-[#0B0D0E] px-3.5 text-xs font-medium text-[#F3F5F7] hover:border-[#B8FF2C]/60 disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            Choose Manually
          </button>

          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss location prompt"
            className="flex h-[38px] w-[38px] items-center justify-center rounded-lg border border-transparent text-[#848E9A] hover:border-[#23282E] hover:text-[#F3F5F7] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
