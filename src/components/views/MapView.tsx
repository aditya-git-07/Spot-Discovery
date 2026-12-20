import { useEffect, useState } from 'react';
import { ArrowUpRight, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import { getCategoryName } from '../../data/categories';
import {
  BUDGET_LABELS,
  type RegionAnchor,
  type SpotFilters,
  type SpotWithDistance,
  type TransitStationLink,
} from '../../types/spot';
import { countActiveFilters } from '../../utils/filters';
import { formatDistance } from '../../utils/geo';
import {
  formatDistanceWithContext,
  getLocationScopeLabel,
  type LocationScope,
} from '../../utils/location';
import { TRIP_INTENT_OPTIONS } from '../../utils/survival';
import { UnlaunchedCityState } from '../discovery/UnlaunchedCityState';
import { SpotMap } from '../map/SpotMap';
import { LocationSwitcher } from '../shared/LocationSwitcher';
import { SpotImage } from '../shared/SpotImage';

interface MapViewProps {
  anchor: RegionAnchor;
  locationScope: LocationScope;
  regions: RegionAnchor[];
  spots: SpotWithDistance[];
  scopedSpotsCount: number;
  filters: SpotFilters;
  detectingGps: boolean;
  gpsError: string | null;
  onChangeAnchor: (regionId: string) => void;
  onSelectAllCities: () => void;
  onDetectGps: () => void;
  onResetLocation: () => void;
  onAddFirstSpot: () => void;
  onBrowseChennai: () => void;
  onOpenFilterDrawer: () => void;
  onSelectIntent?: (intent: SpotFilters['intent']) => void;
  onClearStation?: () => void;
  onOpenSpot: (slug: string) => void;
}

export function MapView({
  anchor,
  locationScope,
  regions,
  spots,
  scopedSpotsCount,
  filters,
  detectingGps,
  gpsError,
  onChangeAnchor,
  onSelectAllCities,
  onDetectGps,
  onResetLocation,
  onAddFirstSpot,
  onBrowseChennai,
  onOpenFilterDrawer,
  onSelectIntent,
  onClearStation,
  onOpenSpot,
}: MapViewProps) {
  const [selectedSpotId, setSelectedSpotId] = useState<string | null>(spots[0]?.id ?? null);
  const [transitStations, setTransitStations] = useState<TransitStationLink[]>([]);
  const [selectedStationId, setSelectedStationId] = useState<string | null>(null);
  const activeFilterCount = countActiveFilters(filters);
  const usingGps = locationScope.mode === 'gps';
  const isAllCities = locationScope.mode === 'all';
  const locationLabel = getLocationScopeLabel(locationScope, anchor);
  const isUnlaunchedZone = scopedSpotsCount === 0;

  useEffect(() => {
    if (spots.length === 0) {
      setSelectedSpotId(null);
      return;
    }
    if (!spots.some((s) => s.id === selectedSpotId)) {
      setSelectedSpotId(spots[0].id);
    }
  }, [spots, selectedSpotId]);

  // Load cached/live public transport stations for the active map spot
  useEffect(() => {
    if (!selectedSpotId) {
      setTransitStations([]);
      setSelectedStationId(null);
      return;
    }
    const controller = new AbortController();
    fetch(`/api/spots/${encodeURIComponent(selectedSpotId)}/transit?radius=3500`, {
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((payload: { stations?: TransitStationLink[] } | null) => {
        if (payload && Array.isArray(payload.stations)) {
          setTransitStations(payload.stations);
          setSelectedStationId(null);
        } else {
          setTransitStations([]);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setTransitStations([]);
      });
    return () => controller.abort();
  }, [selectedSpotId]);

  const selectedSpot = spots.find((s) => s.id === selectedSpotId) ?? null;

  const floatingPreviewCard = selectedSpot ? (
    <div
      data-testid="map-floating-card"
      className="flex items-center gap-2.5 rounded-xl border border-[#323942]/90 bg-[#0B0D0E]/92 p-2 shadow-2xl backdrop-blur-md sm:gap-3 sm:p-3"
    >
      <button
        type="button"
        onClick={() => onOpenSpot(selectedSpot.slug)}
        aria-label={`Open ${selectedSpot.name}`}
        className="relative aspect-[16/10] w-20 shrink-0 overflow-hidden rounded-lg bg-[#15181B] cursor-pointer sm:aspect-[16/9] sm:w-28"
      >
        <SpotImage
          src={selectedSpot.photos[0]?.url}
          alt={selectedSpot.photos[0]?.alt ?? selectedSpot.name}
          title={selectedSpot.name}
          className="h-full w-full object-cover"
        />
      </button>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <p className="truncate text-[11px] font-medium text-[#848E9A]">
            {getCategoryName(selectedSpot.categorySlugs[0] ?? 'viewpoints')}
          </p>
          {selectedSpot.verificationStatus === 'scout_verified' && (
            <span className="inline-flex items-center gap-0.5 rounded-md border border-[#B8FF2C]/45 bg-[#B8FF2C]/12 px-1.5 py-0.5 text-[10px] font-semibold text-[#B8FF2C]">
              <ShieldCheck className="h-2.5 w-2.5" aria-hidden="true" />
              <span>TAR Verified ✓</span>
            </span>
          )}
        </div>
        <h2 className="mt-0.5 truncate text-sm font-semibold text-[#F3F5F7]">
          {selectedSpot.name}
        </h2>
        <p className="mt-0.5 truncate text-[11px] text-[#A8B1BC] font-mono-tabular">
          {formatDistanceWithContext(
            selectedSpot.distanceKm,
            formatDistance(selectedSpot.distanceKm),
            usingGps,
          )}{' '}
          · {BUDGET_LABELS[selectedSpot.budgetTier]}
        </p>
      </div>

      <button
        type="button"
        onClick={() => onOpenSpot(selectedSpot.slug)}
        className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg bg-[#B8FF2C] px-2.5 text-xs font-semibold text-[#0B0D0E] transition-colors hover:bg-[#C9FF59] cursor-pointer whitespace-nowrap sm:min-h-[38px] sm:px-3"
      >
        <span className="sm:hidden">Open</span>
        <span className="hidden sm:inline">Open Spot</span>
        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  ) : null;

  const boundsScopeKey = `${isAllCities ? 'all' : `${locationScope.mode}:${anchor.id}`}:${spots
    .map((s) => s.id)
    .join(',')}`;

  return (
    <div className="mx-auto max-w-7xl px-4 pb-24 pt-6 sm:px-6 lg:px-8 lg:pb-12">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-[#F3F5F7]">Explore Map</h1>
          <p className="mt-1 text-sm text-[#A8B1BC]">
            {isAllCities
              ? 'Showing spots across all launched cities.'
              : `Curated spots within 60 km of ${locationLabel}. Switch to Satellite to scout lakes & trails.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <LocationSwitcher
            scope={locationScope}
            activeRegion={anchor}
            regions={regions}
            detectingGps={detectingGps}
            gpsError={gpsError}
            onSelectRegion={onChangeAnchor}
            onSelectAllCities={onSelectAllCities}
            onDetectGps={onDetectGps}
            onResetLocation={onResetLocation}
          />

          {filters.stationId && onClearStation && (
            <button
              type="button"
              onClick={onClearStation}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#38BDF8] bg-[#38BDF8]/15 px-3 py-1.5 text-xs font-semibold text-[#38BDF8] hover:bg-[#38BDF8]/25 whitespace-nowrap cursor-pointer"
            >
              <span>Near Station active</span>
              <span aria-hidden="true">×</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenFilterDrawer}
            className="inline-flex min-h-[38px] items-center gap-2 rounded-lg border border-[#23282E] bg-[#15181B] px-3.5 py-1.5 text-xs font-medium text-[#F3F5F7] hover:border-[#323942] whitespace-nowrap cursor-pointer"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-[#A8B1BC]" aria-hidden="true" />
            <span>{activeFilterCount > 0 ? `Filters (${activeFilterCount})` : 'Filters'}</span>
          </button>
        </div>
      </div>

      {!isUnlaunchedZone && onSelectIntent && (
        <div
          className="mb-4 flex items-center gap-2 overflow-x-auto pb-1"
          role="group"
          aria-label="Trip intent filters"
        >
          <span className="shrink-0 font-mono text-[10px] font-semibold tracking-wider text-[#64707D] uppercase">
            Quick plan
          </span>
          {TRIP_INTENT_OPTIONS.map((option) => {
            const active = filters.intent === option.id;
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={active}
                onClick={() => onSelectIntent(active ? null : option.id)}
                className={`min-h-[34px] shrink-0 rounded-lg border px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'border-[#FF5E3A] bg-[#FF5E3A]/15 text-[#FF5E3A]'
                    : 'border-[#23282E] bg-[#15181B] text-[#A8B1BC] hover:border-[#323942] hover:text-[#F3F5F7]'
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      )}

      {isUnlaunchedZone ? (
        <UnlaunchedCityState
          cityLabel={locationLabel}
          onAddFirstSpot={onAddFirstSpot}
          onBrowseChennai={onBrowseChennai}
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Clean Discover-style side list (no numbered prefixes) */}
          <aside className="order-2 flex flex-col gap-3 lg:order-1 lg:col-span-4 lg:max-h-[620px] lg:overflow-y-auto lg:pr-1">
            {spots.length === 0 ? (
              <div className="rounded-xl border border-[#23282E] bg-[#15181B] p-6 text-sm text-[#A8B1BC]">
                No spots match the current filters. Open Filters to widen your range.
              </div>
            ) : (
              spots.map((spot) => {
                const isSelected = spot.id === selectedSpotId;
                const isVerified = spot.verificationStatus === 'scout_verified';
                return (
                  <article
                    key={spot.id}
                    className={`flex gap-3 rounded-xl border p-3 transition-colors ${
                      isSelected
                        ? 'border-[#B8FF2C]/80 bg-[#1C2024]'
                        : 'border-[#23282E] bg-[#15181B] hover:border-[#323942]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedSpotId(spot.id)}
                      className="aspect-[16/10] w-24 shrink-0 overflow-hidden rounded-lg bg-[#0B0D0E] cursor-pointer"
                      aria-label={`Highlight ${spot.name} on map`}
                    >
                      <SpotImage
                        src={spot.photos[0]?.url}
                        alt={spot.photos[0]?.alt ?? spot.name}
                        title={spot.name}
                        className="h-full w-full object-cover"
                      />
                    </button>
                    <div className="flex min-w-0 flex-1 flex-col justify-between">
                      <div>
                        <p className="flex items-center gap-1.5 text-[11px] text-[#848E9A]">
                          <span className="truncate">
                            {getCategoryName(spot.categorySlugs[0] ?? 'viewpoints')}
                          </span>
                          {spot.isGoldenHour && (
                            <span className="shrink-0 font-medium text-[#FF5E3A]">
                              · Golden Hour
                            </span>
                          )}
                        </p>
                        <button
                          type="button"
                          onClick={() => setSelectedSpotId(spot.id)}
                          className="mt-0.5 text-left text-sm font-semibold text-[#F3F5F7] line-clamp-1 cursor-pointer hover:text-[#B8FF2C]"
                        >
                          {spot.name}
                        </button>
                        <p className="mt-0.5 text-xs text-[#A8B1BC] font-mono-tabular">
                          {formatDistanceWithContext(
                            spot.distanceKm,
                            formatDistance(spot.distanceKm),
                            usingGps,
                          )}{' '}
                          · {BUDGET_LABELS[spot.budgetTier]}
                        </p>
                      </div>
                      <div className="mt-1.5 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenSpot(spot.slug)}
                          className="text-xs font-semibold text-[#B8FF2C] hover:underline cursor-pointer"
                        >
                          Open details
                        </button>
                        {isVerified && (
                          <span className="inline-flex items-center gap-0.5 rounded-md border border-[#B8FF2C]/40 bg-[#B8FF2C]/10 px-1.5 py-0.5 text-[10px] font-semibold text-[#B8FF2C]">
                            <ShieldCheck className="h-2.5 w-2.5" aria-hidden="true" />
                            <span>TAR</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })
            )}
          </aside>

          {/* Interactive Map canvas with integrated floating bottom preview card */}
          <div className="order-1 lg:order-2 lg:col-span-8">
            <SpotMap
              spots={spots}
              anchor={anchor}
              selectedSpotId={selectedSpotId}
              onSelectSpot={(id) => {
                setSelectedStationId(null);
                setSelectedSpotId(id);
              }}
              transitStations={transitStations}
              selectedStationId={selectedStationId}
              onSelectStation={setSelectedStationId}
              showAnchorMarker={!isAllCities}
              includeAnchorInBounds={!isAllCities}
              boundsKey={boundsScopeKey}
              overlayBottom={floatingPreviewCard}
              className="h-[460px] sm:h-[520px] lg:h-[620px] w-full"
            />
          </div>
        </div>
      )}
    </div>
  );
}
