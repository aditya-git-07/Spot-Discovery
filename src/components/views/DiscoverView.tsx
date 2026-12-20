import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Search, SlidersHorizontal, TrainFront } from 'lucide-react';
import type {
  RegionAnchor,
  SpotCategory,
  SpotFilters,
  SpotWithDistance,
} from '../../types/spot';
import { countActiveFilters, DEFAULT_FILTERS } from '../../utils/filters';
import { getSecretSearchEasterEgg } from '../../utils/easterEggs';
import { formatDistance } from '../../utils/geo';
import type { LeaderboardEntry } from '../../utils/leaderboard';
import {
  formatDistanceWithContext,
  getLocationScopeLabel,
  type LocationScope,
} from '../../utils/location';
import { TRIP_INTENT_OPTIONS } from '../../utils/survival';
import { STATION_TYPE_LABELS } from '../../utils/transit';
import { SpotCard } from '../discovery/SpotCard';
import { UnlaunchedCityState } from '../discovery/UnlaunchedCityState';
import { TopSpottersPodium } from '../leaderboard/TopSpottersPodium';
import { LocationSwitcher } from '../shared/LocationSwitcher';
import { SpotImage } from '../shared/SpotImage';

interface DiscoverViewProps {
  anchor: RegionAnchor;
  locationScope: LocationScope;
  regions: RegionAnchor[];
  categories: SpotCategory[];
  spots: SpotWithDistance[];
  allSpots: SpotWithDistance[];
  filters: SpotFilters;
  savedIds: string[];
  loading: boolean;
  loadError: string | null;
  detectingGps: boolean;
  gpsError: string | null;
  locationPickerOpen: boolean;
  onLocationPickerOpenChange: (open: boolean) => void;
  onChangeAnchor: (regionId: string) => void;
  onSelectAllCities: () => void;
  onDetectGps: () => void;
  onResetLocation: () => void;
  onAddFirstSpot: () => void;
  onBrowseChennai: () => void;
  onChangeFilters: (next: SpotFilters) => void;
  onOpenFilterDrawer: () => void;
  onOpenMapView: () => void;
  onOpenSpot: (slug: string) => void;
  onToggleSave: (spotId: string) => void;
  onOpenLeaderboard: () => void;
  onSubmitSpot: () => void;
  leaderboardRefreshKey?: number;
}

export function DiscoverView({
  anchor,
  locationScope,
  regions,
  categories,
  spots,
  allSpots,
  filters,
  savedIds,
  loading,
  loadError,
  detectingGps,
  gpsError,
  locationPickerOpen,
  onLocationPickerOpenChange,
  onChangeAnchor,
  onSelectAllCities,
  onDetectGps,
  onResetLocation,
  onAddFirstSpot,
  onBrowseChennai,
  onChangeFilters,
  onOpenFilterDrawer,
  onOpenMapView,
  onOpenSpot,
  onToggleSave,
  onOpenLeaderboard,
  onSubmitSpot,
  leaderboardRefreshKey = 0,
}: DiscoverViewProps) {
  const [topSpotters, setTopSpotters] = useState<LeaderboardEntry[]>([]);
  const activeFilterCount = countActiveFilters(filters);
  const hasTransitFilter = filters.transitTypes.length > 0;
  const usingGps = locationScope.mode === 'gps';
  const locationLabel = getLocationScopeLabel(locationScope, anchor);
  const isUnlaunchedZone = !loading && !loadError && allSpots.length === 0;

  // Dynamically populate Near Station dropdown from cached stations actually linked to spots in this zone
  const stationOptions = useMemo(() => {
    const byId = new Map<
      string,
      { stationId: string; name: string; stationType: keyof typeof STATION_TYPE_LABELS; count: number }
    >();
    for (const spot of allSpots) {
      const seenForSpot = new Set<string>();
      for (const st of spot.linkedStationsWithin2km ?? []) {
        if (seenForSpot.has(st.stationId)) continue;
        seenForSpot.add(st.stationId);
        const existing = byId.get(st.stationId);
        if (existing) {
          existing.count += 1;
        } else {
          byId.set(st.stationId, {
            stationId: st.stationId,
            name: st.name,
            stationType: st.stationType,
            count: 1,
          });
        }
      }
    }
    const items = [...byId.values()];
    const nameCounts = new Map<string, number>();
    for (const item of items) {
      const key = item.name.trim().toLowerCase();
      nameCounts.set(key, (nameCounts.get(key) ?? 0) + 1);
    }
    return items
      .map((item) => {
        const isDuplicateName = (nameCounts.get(item.name.trim().toLowerCase()) ?? 0) > 1;
        return {
          stationId: item.stationId,
          label: isDuplicateName
            ? `${item.name} · ${STATION_TYPE_LABELS[item.stationType]}`
            : item.name,
          count: item.count,
        };
      })
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  }, [allSpots]);

  useEffect(() => {
    if (isUnlaunchedZone) return;
    let cancelled = false;
    const isRegionScoped =
      locationScope.mode === 'region' ||
      (locationScope.mode === 'gps' && Boolean(locationScope.matchedRegionId));
    const scopeParam = isRegionScoped
      ? `?region=${encodeURIComponent(anchor.slug)}&limit=3`
      : '?limit=3';
    fetch(`/api/leaderboard${scopeParam}`, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : { items: [] }))
      .then((data: { items?: LeaderboardEntry[] }) => {
        if (!cancelled && Array.isArray(data.items)) {
          setTopSpotters(data.items);
        }
      })
      .catch(() => {
        if (!cancelled) setTopSpotters([]);
      });
    return () => {
      cancelled = true;
    };
  }, [isUnlaunchedZone, locationScope, anchor.slug, leaderboardRefreshKey]);

  const featuredHero = allSpots.find((s) => s.isGoldenHour && s.isTrending) ?? allSpots[0];
  const curatedShelf = allSpots
    .filter((s) => s.id !== featuredHero?.id)
    .slice(0, 3);
  const hasNarrowedResults =
    filters.query.trim().length > 0 || activeFilterCount > 0;

  const transitQuickLabel =
    filters.transitTypes.length === 1 && filters.transitTypes[0] === 'metro'
      ? 'Metro'
      : filters.transitTypes.length === 1 && filters.transitTypes[0] === 'suburban_train'
        ? 'Local Train'
        : filters.transitTypes.length === 1 && filters.transitTypes[0] === 'railway'
          ? 'Railway'
          : 'Transit Accessible';

  const secretEgg = getSecretSearchEasterEgg(filters.query);

  return (
    <div className="mx-auto max-w-7xl px-4 pb-12 pt-6 sm:px-6 lg:px-8 lg:pb-16 lg:pt-10">
      {/* Split Editorial Hero with subtle topographic contour & brand radial glow */}
      <section className="relative isolate py-2 sm:py-3">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-x-4 -inset-y-8 z-0 overflow-hidden hero-topo-overlay sm:-inset-x-6 lg:-inset-x-8 [mask-image:radial-gradient(ellipse_at_center,black_45%,transparent_98%)]"
        >
          <svg
            viewBox="0 0 1200 480"
            preserveAspectRatio="xMidYMid slice"
            className="h-full w-full opacity-[0.075]"
            fill="none"
          >
            <path d="M-40 120C160 60 280 180 480 130C680 80 820 190 1240 110" stroke="#B8FF2C" strokeWidth="1.2" />
            <path d="M-40 175C190 115 310 235 510 185C710 135 860 245 1240 165" stroke="#B8FF2C" strokeWidth="1" />
            <path d="M-40 235C220 170 350 285 550 235C750 185 900 295 1240 215" stroke="#A8B1BC" strokeWidth="0.9" />
            <path d="M-40 300C250 240 390 340 600 290C810 240 960 350 1240 275" stroke="#FF5E3A" strokeWidth="1" />
            <path d="M-40 365C260 310 420 395 640 350C860 305 1000 400 1240 335" stroke="#FF5E3A" strokeWidth="1.2" />
            <ellipse cx="920" cy="210" rx="220" ry="120" stroke="#FF5E3A" strokeWidth="0.8" />
            <ellipse cx="920" cy="210" rx="150" ry="78" stroke="#B8FF2C" strokeWidth="0.8" />
          </svg>
        </div>
        <div className="relative z-10 grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
        <div
          className={`flex flex-col justify-between gap-6 lg:py-2 ${
            featuredHero ? 'lg:col-span-6' : 'lg:col-span-8'
          }`}
        >
          <div>
            {/* Clear active city/region switcher */}
            <div className="mb-5 flex flex-wrap items-center gap-3">
              <LocationSwitcher
                scope={locationScope}
                activeRegion={anchor}
                regions={regions}
                detectingGps={detectingGps}
                gpsError={gpsError}
                controlledOpen={locationPickerOpen}
                onControlledOpenChange={onLocationPickerOpenChange}
                onSelectRegion={onChangeAnchor}
                onSelectAllCities={onSelectAllCities}
                onDetectGps={onDetectGps}
                onResetLocation={onResetLocation}
              />
              {isUnlaunchedZone && (
                <span className="text-xs text-[#848E9A]">
                  0 published spots in this zone
                </span>
              )}
            </div>

            <h1 className="font-display text-4xl font-bold tracking-tight text-[#F3F5F7] leading-[1.05] sm:text-5xl lg:text-[56px]">
              Find places worth leaving campus for.
            </h1>
            <p className="mt-4 max-w-[52ch] text-base leading-relaxed text-[#A8B1BC] dark-copy">
              Hidden viewpoints, quiet study cafes, lakes, and weekend escapes curated by students.
              Honest spend, transit modes, and clear verification signals—never scraped guesswork.
            </p>
          </div>

          {!isUnlaunchedZone && (
            <div className="space-y-3">
              {/* Search input */}
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#848E9A]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={filters.query}
                  onChange={(e) => onChangeFilters({ ...filters, query: e.target.value })}
                  placeholder="Search viewpoints, cafes, lakes, sunset..."
                  aria-label="Search spots"
                  className="h-12 w-full rounded-xl border border-[#23282E] bg-[#15181B] pl-11 pr-4 text-sm text-[#F3F5F7] placeholder:text-[#64707D] transition-colors focus:border-[#B8FF2C] focus:outline-none"
                />
              </div>

              {/* Quiet live-catalog status line */}
              <p className="text-xs text-[#848E9A]">
                {locationScope.mode === 'all'
                  ? 'Showing curated spots across all launched cities.'
                  : `Curated spots around ${locationLabel} · Original photos uploading soon.`}
              </p>
            </div>
          )}
        </div>

        {/* Right Hero Focal Photography */}
        {featuredHero && (
          <div className="lg:col-span-6">
            <button
              type="button"
              onClick={() => onOpenSpot(featuredHero.slug)}
              aria-label={`Explore featured spot ${featuredHero.name}`}
              className="group relative block aspect-video w-full overflow-hidden rounded-2xl border border-[#23282E] bg-[#15181B] text-left cursor-pointer lg:aspect-[16/9]"
            >
              <SpotImage
                src={featuredHero.photos[0]?.url}
                alt={featuredHero.photos[0]?.alt ?? featuredHero.name}
                title={featuredHero.name}
                loading="eager"
                className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
              />
              <div
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-[#0B0D0E]/92 via-[#0B0D0E]/50 to-transparent"
              />
              <div className="absolute inset-x-0 bottom-0 p-5 sm:p-6">
                <p className="text-xs font-medium text-[#FF5E3A]">
                  Golden Hour Spotlight
                </p>
                <p className="mt-1 font-display text-2xl font-bold text-[#F3F5F7] sm:text-3xl leading-tight">
                  {featuredHero.name}
                </p>
                <p className="mt-1.5 text-xs text-[#A8B1BC] font-mono-tabular">
                  {formatDistanceWithContext(
                    featuredHero.distanceKm,
                    formatDistance(featuredHero.distanceKm),
                    usingGps,
                  )}{' '}
                  {usingGps ? '' : `from ${anchor.shortLabel}`} · {featuredHero.estimatedSpendText}
                </p>
              </div>
            </button>
          </div>
        )}
        </div>
      </section>

      {isUnlaunchedZone ? (
        <section className="mt-10">
          <UnlaunchedCityState
            cityLabel={locationLabel}
            onAddFirstSpot={onAddFirstSpot}
            onBrowseChennai={onBrowseChennai}
          />
        </section>
      ) : (
        <>

      {/* Discovery Toolbar: Categories + Transit Quick Pill + Filters + Feed/Map Toggle */}
      <section
        aria-label="Discovery filters"
        className="sticky top-14 md:top-16 z-30 mt-10 border-y border-[#23282E] bg-[#0B0D0E]/95 py-4 backdrop-blur-md"
      >
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-2 overflow-x-auto pb-1 lg:pb-0">
            <button
              type="button"
              onClick={() => onChangeFilters({ ...filters, categorySlug: 'all' })}
              className={`min-h-[40px] shrink-0 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                filters.categorySlug === 'all'
                  ? 'bg-[#B8FF2C] text-[#0B0D0E]'
                  : 'bg-[#15181B] text-[#A8B1BC] border border-[#23282E] hover:text-[#F3F5F7]'
              }`}
            >
              All
            </button>
            {categories.map((category) => {
              const active = filters.categorySlug === category.slug;
              return (
                <button
                  key={category.id}
                  type="button"
                  onClick={() => onChangeFilters({ ...filters, categorySlug: category.slug })}
                  className={`min-h-[40px] shrink-0 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-[#B8FF2C] text-[#0B0D0E]'
                      : 'bg-[#15181B] text-[#A8B1BC] border border-[#23282E] hover:text-[#F3F5F7]'
                  }`}
                >
                  {category.name}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap sm:flex-nowrap">
            <button
              type="button"
              aria-pressed={hasTransitFilter}
              title="Show spots within 2 km of a cached Metro, Local Train, or Railway station"
              onClick={() =>
                onChangeFilters({
                  ...filters,
                  transitTypes: hasTransitFilter ? [] : ['any'],
                })
              }
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                hasTransitFilter
                  ? 'border-[#38BDF8] bg-[#38BDF8]/15 text-[#38BDF8]'
                  : 'border-[#23282E] bg-[#15181B] text-[#A8B1BC] hover:border-[#323942] hover:text-[#F3F5F7]'
              }`}
            >
              <TrainFront className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{transitQuickLabel}</span>
            </button>

            {stationOptions.length > 0 && (
              <label className="sr-only" htmlFor="discover-station-filter">
                Filter by nearby transit station
              </label>
            )}
            {stationOptions.length > 0 && (
              <select
                id="discover-station-filter"
                value={filters.stationId ?? ''}
                onChange={(e) =>
                  onChangeFilters({
                    ...filters,
                    stationId: e.target.value || null,
                  })
                }
                aria-label="Near Station"
                className={`h-[40px] max-w-[165px] rounded-lg border px-2.5 text-xs font-medium transition-colors cursor-pointer focus:outline-none ${
                  filters.stationId
                    ? 'border-[#38BDF8] bg-[#38BDF8]/15 text-[#38BDF8]'
                    : 'border-[#23282E] bg-[#15181B] text-[#A8B1BC] hover:border-[#323942] hover:text-[#F3F5F7]'
                }`}
              >
                <option value="" className="bg-[#15181B] text-[#F3F5F7]">
                  Near Station: Any
                </option>
                {stationOptions.map((st) => (
                  <option
                    key={st.stationId}
                    value={st.stationId}
                    className="bg-[#15181B] text-[#F3F5F7]"
                  >
                    {st.label} ({st.count})
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={onOpenFilterDrawer}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[#23282E] bg-[#15181B] px-3.5 py-2 text-sm font-medium text-[#F3F5F7] hover:border-[#323942] whitespace-nowrap cursor-pointer"
            >
              <SlidersHorizontal className="h-4 w-4 text-[#A8B1BC]" aria-hidden="true" />
              <span>{activeFilterCount > 0 ? `Filters (${activeFilterCount})` : 'Filters'}</span>
            </button>

            <div className="inline-flex items-center rounded-lg border border-[#23282E] bg-[#15181B] p-1">
              <button
                type="button"
                className="min-h-[32px] rounded-md bg-[#23282E] px-3 text-xs font-semibold text-[#F3F5F7] whitespace-nowrap cursor-pointer"
              >
                Feed
              </button>
              <button
                type="button"
                onClick={onOpenMapView}
                className="min-h-[32px] rounded-md px-3 text-xs font-medium text-[#A8B1BC] hover:text-[#F3F5F7] whitespace-nowrap cursor-pointer"
              >
                Map
              </button>
            </div>
          </div>
        </div>

        {/* Trip-Intent Quick Filters */}
        <div
          className="mt-3 flex items-center gap-2 overflow-x-auto border-t border-[#23282E]/80 pt-3"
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
                onClick={() =>
                  onChangeFilters({
                    ...filters,
                    intent: active ? null : option.id,
                  })
                }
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
      </section>

      {/* Curated Picks Shelf (distinct photos excluding hero spotlight) */}
      {!hasNarrowedResults && curatedShelf.length > 0 && (
        <section className="mt-12">
          <div className="mb-5 flex items-baseline justify-between gap-4">
            <h2 className="font-display text-2xl font-semibold text-[#F3F5F7]">
              Worth the Ride
            </h2>
            <button
              type="button"
              onClick={() => onChangeFilters({ ...filters, goldenHourOnly: true })}
              className="text-sm font-medium text-[#FF5E3A] hover:underline whitespace-nowrap cursor-pointer"
            >
              Filter golden hour
            </button>
          </div>
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {curatedShelf.map((spot) => (
              <SpotCard
                key={`pick-${spot.id}`}
                spot={spot}
                usingGps={usingGps}
                isSaved={savedIds.includes(spot.id)}
                onToggleSave={onToggleSave}
                onOpen={onOpenSpot}
              />
            ))}
          </div>
        </section>
      )}

      {/* Main Discovery Grid */}
      <section className="mt-12">
        <div className="mb-5 flex flex-wrap items-baseline justify-between gap-4">
          <h2 className="font-display text-2xl font-semibold text-[#F3F5F7]">
            {hasNarrowedResults
              ? 'Matching Spots'
              : locationScope.mode === 'all'
                ? 'All Published Spots'
                : `All Spots Near ${locationLabel}`}
          </h2>
          <p className="text-sm text-[#848E9A] font-mono-tabular">
            {spots.length} {spots.length === 1 ? 'spot' : 'spots'} · Sorted by {filters.sortBy}
          </p>
        </div>

        {secretEgg && (
          <div
            role="note"
            className={`mb-6 flex items-start justify-between gap-4 rounded-xl border bg-[#15181B] px-4 py-3.5 sm:px-5 ${
              secretEgg.accent === 'coral'
                ? 'border-[#FF5E3A]/45'
                : 'border-[#B8FF2C]/45'
            }`}
          >
            <div className="min-w-0">
              <p
                className={`font-mono text-[10px] font-semibold tracking-[0.14em] ${
                  secretEgg.accent === 'coral' ? 'text-[#FF5E3A]' : 'text-[#B8FF2C]'
                }`}
              >
                {secretEgg.tag} · "{secretEgg.keyword}"
              </p>
              <p className="mt-1 text-sm font-medium text-[#F3F5F7]">
                {secretEgg.message}
              </p>
            </div>
            <img
              src="/logo.png"
              alt=""
              width={28}
              height={28}
              className="h-7 w-7 shrink-0 rounded-md border border-[#23282E] bg-[#0B0D0E] object-cover opacity-90"
            />
          </div>
        )}

        {loadError && (
          <div className="mb-6 rounded-xl border border-[#FF5E3A]/40 bg-[#FF5E3A]/10 px-4 py-3 text-sm text-[#FF5E3A]">
            {loadError}
          </div>
        )}

        {loading && allSpots.length === 0 ? (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div
                key={n}
                className="h-[310px] rounded-2xl border border-[#23282E] bg-[#15181B] animate-pulse"
              />
            ))}
          </div>
        ) : spots.length === 0 ? (
          <div className="rounded-2xl border border-[#23282E] bg-[#15181B] px-6 py-14 text-center">
            <p className="font-display text-xl font-semibold text-[#F3F5F7]">
              No spots match those filters.
            </p>
            <p className="mt-2 text-sm text-[#A8B1BC]">
              Try widening your distance ring, switching budgets, or resetting filters to browse all spots.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              {hasTransitFilter && (
                <button
                  type="button"
                  onClick={() => onChangeFilters({ ...filters, transitTypes: [] })}
                  className="min-h-[44px] rounded-lg border border-[#38BDF8]/60 bg-[#38BDF8]/10 px-5 py-2.5 text-sm font-semibold text-[#38BDF8] hover:bg-[#38BDF8]/20 cursor-pointer"
                >
                  Clear transit filter
                </button>
              )}
              <button
                type="button"
                onClick={() => onChangeFilters(DEFAULT_FILTERS)}
                className="min-h-[44px] rounded-lg bg-[#B8FF2C] px-5 py-2.5 text-sm font-semibold text-[#0B0D0E] hover:bg-[#C9FF59] cursor-pointer"
              >
                Reset Filters
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {spots.map((spot) => (
              <SpotCard
                key={spot.id}
                spot={spot}
                usingGps={usingGps}
                isSaved={savedIds.includes(spot.id)}
                onToggleSave={onToggleSave}
                onOpen={onOpenSpot}
              />
            ))}
          </div>
        )}
      </section>

      {/* Featured Top Spotters Podium */}
      <section className="mt-16 border-t border-[#23282E] pt-12" aria-label="Top Spotters">
        <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-[#B8FF2C]">Community Contributors</p>
            <h2 className="mt-1 font-display text-2xl font-bold text-[#F3F5F7] sm:text-3xl">
              Top Spotters
            </h2>
            <p className="mt-1.5 text-sm text-[#A8B1BC]">
              Students mapping verified hidden gems and sharing honest visit notes.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenLeaderboard}
            className="inline-flex min-h-[40px] items-center gap-1.5 text-sm font-semibold text-[#B8FF2C] hover:underline whitespace-nowrap cursor-pointer"
          >
            <span>View full leaderboard</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <TopSpottersPodium entries={topSpotters} onSubmitSpot={onSubmitSpot} />
      </section>
        </>
      )}
    </div>
  );
}
