import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, RefreshCw, TrainFront, TrainTrack, TramFront } from 'lucide-react';
import type {
  RegionAnchor,
  SpotWithDistance,
  StationType,
  TransitStationLink,
} from '../../types/spot';
import { estimateAutoMinutes } from '../../utils/geo';
import {
  OVERPASS_FETCH_RADIUS_METERS,
  STATION_TYPE_LABELS,
  formatTransitDistance,
} from '../../utils/transit';
import { SpotMap } from '../map/SpotMap';

interface TransitApiResponse {
  spotId: string;
  radiusMeters: number;
  stations: TransitStationLink[];
  cached: boolean;
  stale: boolean;
  fallbackUsed?: boolean;
  unavailable?: boolean;
  lastFetchedAt: string | null;
  attribution: string;
  isEstimated: boolean;
}

interface TransitConnectivitySectionProps {
  spot: SpotWithDistance;
  anchor: RegionAnchor;
}

const CLIENT_TIMEOUT_MS = 10_000;

const TYPE_COLOR: Record<StationType, string> = {
  metro: 'text-[#38BDF8]',
  suburban_train: 'text-[#A78BFA]',
  railway: 'text-[#F59E0B]',
};

function TransitIcon({ type }: { type: StationType }) {
  const color = TYPE_COLOR[type];
  if (type === 'metro') return <TrainFront className={`h-4 w-4 shrink-0 ${color}`} aria-hidden="true" />;
  if (type === 'suburban_train') return <TramFront className={`h-4 w-4 shrink-0 ${color}`} aria-hidden="true" />;
  return <TrainTrack className={`h-4 w-4 shrink-0 ${color}`} aria-hidden="true" />;
}

export function TransitConnectivitySection({ spot, anchor }: TransitConnectivitySectionProps) {
  const [data, setData] = useState<TransitApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedStationId, setSelectedStationId] = useState<string | null>(null);

  const fetchTransit = useCallback(
    async (outerSignal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      const controller = new AbortController();
      let timedOut = false;

      const onOuterAbort = () => controller.abort();
      outerSignal?.addEventListener('abort', onOuterAbort);

      const timer = window.setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, CLIENT_TIMEOUT_MS);

      try {
        const response = await fetch(
          `/api/spots/${encodeURIComponent(spot.id)}/transit?radius=${OVERPASS_FETCH_RADIUS_METERS}`,
          { signal: controller.signal },
        );
        if (!response.ok) {
          const body = (await response.json().catch(() => null)) as { error?: string } | null;
          throw new Error(body?.error ?? 'Could not load nearby stations right now.');
        }
        const payload = (await response.json()) as TransitApiResponse;
        if (!outerSignal?.aborted) {
          setData(payload);
          setSelectedStationId(null);
        }
      } catch (err) {
        if (outerSignal?.aborted) return;
        if (timedOut) {
          setData({
            spotId: spot.id,
            radiusMeters: OVERPASS_FETCH_RADIUS_METERS,
            stations: [],
            cached: false,
            stale: false,
            unavailable: true,
            lastFetchedAt: null,
            attribution: '© OpenStreetMap contributors',
            isEstimated: true,
          });
          setError(null);
          return;
        }
        if ((err as { name?: string }).name === 'AbortError') return;
        setError(
          err instanceof Error
            ? err.message
            : 'Public transport data is temporarily unavailable.',
        );
      } finally {
        window.clearTimeout(timer);
        outerSignal?.removeEventListener('abort', onOuterAbort);
        if (!outerSignal?.aborted) {
          setLoading(false);
        }
      }
    },
    [spot.id],
  );

  useEffect(() => {
    const controller = new AbortController();
    void fetchTransit(controller.signal);
    return () => controller.abort();
  }, [fetchTransit]);

  const stations = data?.stations ?? [];
  const radiusKm = ((data?.radiusMeters ?? OVERPASS_FETCH_RADIUS_METERS) / 1000).toFixed(1);

  const spotAnchor: RegionAnchor = {
    ...anchor,
    name: spot.name,
    shortLabel: spot.locality,
    lat: spot.lat,
    lng: spot.lng,
  };

  return (
    <section
      aria-label="Public transport connectivity"
      className="rounded-xl border border-[#23282E] bg-[#15181B] p-6 space-y-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#23282E] pb-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#F3F5F7]">
            Getting There – Public Transport
          </h2>
          <p className="mt-1 text-xs text-[#848E9A]">
            Metro, local train, and railway stations within {radiusKm} km of this spot.
          </p>
        </div>
        {data && stations.length > 0 && (
          <span className="text-xs font-medium text-[#38BDF8] font-mono-tabular">
            {stations.length} {stations.length === 1 ? 'station' : 'stations'} found
            {data.fallbackUsed ? ' (expanded to 5 km)' : ''}
          </span>
        )}
      </div>

      {loading ? (
        <div className="space-y-3" aria-live="polite" aria-label="Loading nearby transit stations">
          {[1, 2].map((n) => (
            <div
              key={n}
              className="h-[76px] rounded-xl border border-[#23282E] bg-[#0B0D0E] animate-pulse"
            />
          ))}
        </div>
      ) : error ? (
        <div className="rounded-xl border border-[#FF5E3A]/35 bg-[#FF5E3A]/10 p-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-[#E7CFC8]">{error}</p>
          <button
            type="button"
            onClick={() => void fetchTransit()}
            className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[#323942] bg-[#15181B] px-3.5 text-xs font-semibold text-[#F3F5F7] hover:border-[#B8FF2C]/50 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      ) : stations.length === 0 ? (
        <div className="rounded-xl border border-[#23282E] bg-[#0B0D0E] p-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm leading-relaxed text-[#A8B1BC]">
            {data?.unavailable
              ? 'Nearby station lookup timed out right now — check Google Maps for bus, metro, or auto routes.'
              : `No metro or railway stations cached within ${radiusKm} km — check Google Maps for bus/auto routes.`}
          </p>
          <button
            type="button"
            onClick={() => void fetchTransit()}
            className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[#323942] bg-[#15181B] px-3.5 text-xs font-semibold text-[#F3F5F7] hover:border-[#B8FF2C]/50 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Interactive Spot + Station Map */}
          <SpotMap
            spots={[spot]}
            anchor={spotAnchor}
            selectedSpotId={spot.id}
            onSelectSpot={() => setSelectedStationId(null)}
            transitStations={stations}
            selectedStationId={selectedStationId}
            onSelectStation={setSelectedStationId}
            showAnchorMarker={false}
            defaultZoom={13}
            className="h-[280px] sm:h-[320px] w-full"
          />

          {/* Station list sorted nearest-first */}
          <ul className="space-y-3">
            {stations.map((station) => {
              const isSelected = station.stationId === selectedStationId;
              const autoMin = estimateAutoMinutes(station.distanceMeters);
              const showAuto = station.distanceMeters >= 1000;
              return (
                <li
                  key={station.stationId}
                  className={`flex flex-col gap-3 rounded-xl border p-4 transition-colors sm:flex-row sm:items-center sm:justify-between ${
                    isSelected
                      ? 'border-[#38BDF8] bg-[#1C2024]'
                      : 'border-[#23282E] bg-[#0B0D0E] hover:border-[#323942]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedStationId(station.stationId)}
                    className="flex min-w-0 flex-1 items-start gap-3 text-left cursor-pointer"
                  >
                    <span className="mt-0.5">
                      <TransitIcon type={station.stationType} />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#F3F5F7] truncate">
                        {station.name}
                      </p>
                      <p className="mt-0.5 text-xs text-[#A8B1BC] font-mono-tabular">
                        <span className={TYPE_COLOR[station.stationType]}>
                          {STATION_TYPE_LABELS[station.stationType]}
                        </span>
                        {station.proximityLabel ? ` · ${station.proximityLabel}` : ''} ·{' '}
                        {formatTransitDistance(station.distanceMeters)} · ~{station.walkMinutesEst}{' '}
                        min walk
                        {showAuto ? ` · ~${autoMin} min auto` : ''}
                      </p>
                      {(station.locality || station.operator || station.network) && (
                        <p className="mt-0.5 text-[11px] text-[#848E9A] truncate">
                          {[station.locality, station.network ?? station.operator]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      )}
                    </div>
                  </button>

                  <a
                    href={station.directionsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[#323942] bg-[#15181B] px-3.5 text-xs font-semibold text-[#F3F5F7] hover:border-[#B8FF2C] hover:text-[#B8FF2C] transition-colors whitespace-nowrap"
                  >
                    <span>Directions</span>
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <p className="border-t border-[#23282E] pt-3 text-[11px] leading-relaxed text-[#848E9A]">
        Estimated straight-line distance, walk (~4.8 km/h), and auto (~20 km/h) times ·{' '}
        {data?.attribution ?? '© OpenStreetMap contributors'}
        {data?.stale ? ' · Showing cached snapshot while live refresh is unavailable.' : ''}
      </p>
    </section>
  );
}
