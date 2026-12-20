import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Globe,
  LocateFixed,
  MapPin,
  RotateCcw,
} from 'lucide-react';
import type { RegionAnchor } from '../../types/spot';
import {
  formatRegionLabel,
  getLocationScopeLabel,
  type LocationScope,
} from '../../utils/location';

interface LocationSwitcherProps {
  scope: LocationScope;
  activeRegion: RegionAnchor;
  regions: RegionAnchor[];
  detectingGps: boolean;
  gpsError: string | null;
  controlledOpen?: boolean;
  onControlledOpenChange?: (open: boolean) => void;
  onSelectRegion: (regionId: string) => void;
  onSelectAllCities: () => void;
  onDetectGps: () => void;
  onResetLocation: () => void;
}

export function LocationSwitcher({
  scope,
  activeRegion,
  regions,
  detectingGps,
  gpsError,
  controlledOpen,
  onControlledOpenChange,
  onSelectRegion,
  onSelectAllCities,
  onDetectGps,
  onResetLocation,
}: LocationSwitcherProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = (next: boolean) => {
    setInternalOpen(next);
    onControlledOpenChange?.(next);
  };

  const containerRef = useRef<HTMLDivElement | null>(null);
  const awaitingGpsRef = useRef(false);
  const prevDetectingRef = useRef(detectingGps);
  const label = getLocationScopeLabel(scope, activeRegion);
  const isUnlaunchedGps = scope.mode === 'gps' && scope.matchedRegionId === null;

  useEffect(() => {
    if (prevDetectingRef.current && !detectingGps && awaitingGpsRef.current) {
      awaitingGpsRef.current = false;
      if (!gpsError) {
        setOpen(false);
      }
    }
    prevDetectingRef.current = detectingGps;
  }, [detectingGps, gpsError]);

  useEffect(() => {
    if (!open) return;
    function handlePointerDown(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative inline-block text-left">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className={`inline-flex min-h-[38px] max-w-[260px] items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
          isUnlaunchedGps
            ? 'border-[#FF5E3A]/60 bg-[#FF5E3A]/10 text-[#F3F5F7] hover:border-[#FF5E3A]'
            : 'border-[#23282E] bg-[#15181B] text-[#F3F5F7] hover:border-[#B8FF2C]/60'
        }`}
      >
        <MapPin
          className={`h-3.5 w-3.5 shrink-0 ${
            isUnlaunchedGps ? 'text-[#FF5E3A]' : 'text-[#B8FF2C]'
          }`}
          aria-hidden="true"
        />
        <span className="truncate">{label}</span>
        {scope.mode === 'gps' && (
          <span className="hidden sm:inline text-[10px] font-medium uppercase tracking-wider text-[#848E9A]">
            GPS
          </span>
        )}
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-[#848E9A] transition-transform ${
            open ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {!open && gpsError && (
        <p role="alert" className="mt-1.5 max-w-[300px] text-xs leading-snug text-[#FF5E3A]">
          {gpsError}
        </p>
      )}

      {open && (
        <div
          role="dialog"
          aria-label="Select city or region"
          className="absolute left-0 z-50 mt-2 w-72 rounded-xl border border-[#23282E] bg-[#15181B] p-2 shadow-2xl"
        >
          <p className="px-2.5 py-1.5 text-[11px] font-medium uppercase tracking-wider text-[#848E9A]">
            Active City / Region
          </p>

          <button
            type="button"
            disabled={detectingGps}
            onClick={() => {
              awaitingGpsRef.current = true;
              onDetectGps();
            }}
            className="flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-[#B8FF2C] hover:bg-[#B8FF2C]/10 disabled:opacity-60 cursor-pointer"
          >
            <LocateFixed className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{detectingGps ? 'Detecting location...' : 'Detect My Location (GPS)'}</span>
          </button>

          {gpsError && (
            <p role="alert" className="px-2.5 py-1.5 text-xs text-[#FF5E3A]">
              {gpsError}
            </p>
          )}

          <div className="my-1.5 border-t border-[#23282E]" />

          <div role="listbox" aria-label="Launched regions" className="space-y-0.5">
            {regions.map((region) => {
              const active =
                (scope.mode === 'region' && scope.regionId === region.id) ||
                (scope.mode === 'gps' && scope.matchedRegionId === region.id);
              return (
                <button
                  key={region.id}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => {
                    onSelectRegion(region.id);
                    setOpen(false);
                  }}
                  className={`flex min-h-[40px] w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#0B0D0E] text-[#B8FF2C] font-semibold'
                      : 'text-[#D4DAE2] hover:bg-[#0B0D0E]/60 hover:text-[#F3F5F7]'
                  }`}
                >
                  <span className="truncate">{formatRegionLabel(region)}</span>
                  {active && <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                </button>
              );
            })}
          </div>

          <div className="my-1.5 border-t border-[#23282E]" />

          <button
            type="button"
            onClick={() => {
              onSelectAllCities();
              setOpen(false);
            }}
            className={`flex min-h-[38px] w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors cursor-pointer ${
              scope.mode === 'all'
                ? 'bg-[#0B0D0E] text-[#B8FF2C] font-semibold'
                : 'text-[#A8B1BC] hover:bg-[#0B0D0E]/60 hover:text-[#F3F5F7]'
            }`}
          >
            <span className="flex items-center gap-2">
              <Globe className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>All Cities</span>
            </span>
            {scope.mode === 'all' && <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
          </button>

          <button
            type="button"
            onClick={() => {
              onResetLocation();
              setOpen(false);
            }}
            className="mt-0.5 flex min-h-[36px] w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-[#848E9A] hover:bg-[#0B0D0E]/60 hover:text-[#F3F5F7] cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Reset Location</span>
          </button>
        </div>
      )}
    </div>
  );
}
