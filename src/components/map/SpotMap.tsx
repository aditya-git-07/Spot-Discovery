import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  Compass,
  ExternalLink,
  Layers,
  LocateFixed,
  Map as MapIcon,
  Mountain,
  Satellite,
  X,
} from 'lucide-react';
import type {
  RegionAnchor,
  SpotWithDistance,
  StationType,
  TransitStationLink,
} from '../../types/spot';
import { formatCoordinates, formatDistance } from '../../utils/geo';
import {
  MAP_LAYER_OPTIONS,
  clusterProjectedSpots,
  computeMapBounds,
  getMapStyleForLayer,
  getSpotPinIconKind,
  getSpotPinVisual,
  type MapLayerMode,
  type SpotPinIconKind,
} from '../../utils/mapStyle';
import { STATION_TYPE_LABELS, formatTransitDistance } from '../../utils/transit';

// Vite pre-bundles maplibre-gl into .vite/deps, where MapLibre's default relative
// worker lookup misses maplibre-gl-worker.mjs. Register the bundled asset explicitly.
maplibregl.setWorkerUrl(maplibreWorkerUrl);

interface SpotMapProps {
  spots: SpotWithDistance[];
  anchor: RegionAnchor;
  selectedSpotId: string | null;
  onSelectSpot: (spotId: string) => void;
  transitStations?: TransitStationLink[];
  selectedStationId?: string | null;
  onSelectStation?: (stationId: string | null) => void;
  showAnchorMarker?: boolean;
  includeAnchorInBounds?: boolean;
  defaultZoom?: number;
  className?: string;
  showLayerToggle?: boolean;
  overlayBottom?: ReactNode;
  boundsKey?: string;
}

const STATION_MARKER_STYLE: Record<StationType, { accent: string; letter: string }> = {
  metro: { accent: '#38BDF8', letter: 'M' },
  suburban_train: { accent: '#A78BFA', letter: 'L' },
  railway: { accent: '#F59E0B', letter: 'R' },
};

// Crisp lucide-style stroke SVG paths (14x14 viewBox 24x24) for custom teardrop pins
const PIN_ICON_PATHS: Record<SpotPinIconKind, string> = {
  water:
    '<path d="M2 6c.6.5 1.2 1 2.5 1C7 7 7 5 9.5 5c2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/><path d="M2 12c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/><path d="M2 18c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/>',
  mountain: '<path d="m8 3 4 8 5-5 5 15H2L8 3z"/>',
  coffee:
    '<path d="M10 2v2"/><path d="M14 2v2"/><path d="M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1"/>',
  landmark:
    '<line x1="3" x2="21" y1="22" y2="22"/><line x1="6" x2="6" y1="18" y2="11"/><line x1="10" x2="10" y1="18" y2="11"/><line x1="14" x2="14" y1="18" y2="11"/><line x1="18" x2="18" y1="18" y2="11"/><polygon points="12 2 20 7 4 7"/>',
  camera:
    '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>',
  compass:
    '<circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/>',
  pin: '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
};

function createTeardropPinElement(
  spot: SpotWithDistance,
  isSelected: boolean,
  onClick: () => void,
): HTMLDivElement {
  const iconKind = getSpotPinIconKind(spot.categorySlugs);
  const visual = getSpotPinVisual(spot, isSelected);
  const bg = isSelected ? '#B8FF2C' : '#15181B';
  const stroke = visual.iconHex;
  const ringShadow = isSelected
    ? '0 0 0 4px rgba(184,255,44,0.22), 0 8px 20px rgba(0,0,0,0.55)'
    : '0 6px 14px rgba(0,0,0,0.48)';

  // Root container handed to MapLibre — NEVER apply transition-transform here!
  const root = document.createElement('div');
  root.className = 'group relative flex items-center cursor-pointer';
  root.style.zIndex = isSelected ? '40' : spot.isGoldenHour ? '20' : '15';

  const button = document.createElement('button');
  button.type = 'button';
  button.setAttribute('aria-label', `${spot.name}, ${formatDistance(spot.distanceKm)}`);
  button.style.cssText = 'background:transparent;border:none;padding:0;cursor:pointer;display:flex;align-items:center;';

  // Inner animated teardrop (safe to scale on hover/active without dragging pin off GPS)
  const teardrop = document.createElement('span');
  teardrop.style.cssText = `
    display:inline-flex;
    align-items:center;
    justify-content:center;
    width:${isSelected ? 34 : 28}px;
    height:${isSelected ? 34 : 28}px;
    border-radius:9999px 9999px 9999px 4px;
    transform:rotate(-45deg) scale(${isSelected ? 1.04 : 1});
    background:${bg};
    border:1.75px solid ${visual.borderHex};
    box-shadow:${ringShadow};
    transition:transform 160ms ease, box-shadow 160ms ease;
  `;

  const iconWrap = document.createElement('span');
  iconWrap.style.cssText = `display:inline-flex;transform:rotate(45deg);color:${stroke};`;
  iconWrap.innerHTML = `<svg width="${isSelected ? 15 : 13}" height="${isSelected ? 15 : 13}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PIN_ICON_PATHS[iconKind]}</svg>`;

  teardrop.appendChild(iconWrap);
  button.appendChild(teardrop);

  // Sleek compact name label beside the pin (always shown when selected, revealed on hover)
  const label = document.createElement('span');
  label.textContent = spot.name;
  label.style.cssText = `
    position:absolute;
    left:calc(100% + 7px);
    top:50%;
    transform:translateY(-62%);
    white-space:nowrap;
    max-width:148px;
    overflow:hidden;
    text-overflow:ellipsis;
    padding:3px 8px;
    border-radius:7px;
    font-size:11px;
    font-weight:600;
    line-height:1.25;
    letter-spacing:0.01em;
    pointer-events:none;
    color:${isSelected ? '#0B0D0E' : '#F3F5F7'};
    background:${isSelected ? '#B8FF2C' : 'rgba(11,13,14,0.92)'};
    border:1px solid ${isSelected ? '#B8FF2C' : 'rgba(255,255,255,0.14)'};
    box-shadow:0 4px 12px rgba(0,0,0,0.45);
    opacity:${isSelected ? 1 : 0};
    transition:opacity 140ms ease;
  `;
  button.appendChild(label);

  button.addEventListener('mouseenter', () => {
    teardrop.style.transform = `rotate(-45deg) scale(${isSelected ? 1.12 : 1.16})`;
    label.style.opacity = '1';
    root.style.zIndex = '40';
  });
  button.addEventListener('mouseleave', () => {
    teardrop.style.transform = `rotate(-45deg) scale(${isSelected ? 1.04 : 1})`;
    if (!isSelected) {
      label.style.opacity = '0';
      root.style.zIndex = spot.isGoldenHour ? '20' : '10';
    } else {
      root.style.zIndex = '30';
    }
  });
  button.addEventListener('click', (e) => {
    e.stopPropagation();
    onClick();
  });

  root.appendChild(button);
  return root;
}

function createClusterElement(
  count: number,
  options: { hasSelected: boolean; hasGoldenHour: boolean; hasVerified: boolean },
  onClick: () => void,
): HTMLButtonElement {
  const border =
    options.hasSelected || options.hasVerified
      ? '#B8FF2C'
      : options.hasGoldenHour
        ? '#FF5E3A'
        : '#CBD5E1';
  const bg = options.hasSelected ? '#B8FF2C' : 'rgba(21,24,27,0.96)';
  const fg = options.hasSelected ? '#0B0D0E' : '#F3F5F7';

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.setAttribute('aria-label', `${count} spots clustered here — click to zoom in`);
  btn.style.cssText = 'background:transparent;border:none;padding:0;cursor:pointer;';

  const pill = document.createElement('span');
  pill.style.cssText = `
    display:inline-flex;
    align-items:center;
    justify-content:center;
    min-width:34px;
    height:34px;
    padding:0 9px;
    border-radius:9999px;
    background:${bg};
    color:${fg};
    border:1.75px solid ${border};
    box-shadow:0 0 0 4px rgba(11,13,14,0.45), 0 8px 18px rgba(0,0,0,0.45);
    font-family:ui-monospace,SFMono-Regular,Menlo,monospace;
    font-size:12px;
    font-weight:700;
    transition:transform 150ms ease;
  `;
  pill.textContent = String(count);
  btn.appendChild(pill);

  btn.addEventListener('mouseenter', () => {
    pill.style.transform = 'scale(1.12)';
  });
  btn.addEventListener('mouseleave', () => {
    pill.style.transform = 'scale(1)';
  });
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    onClick();
  });

  return btn;
}

const LAYER_ICONS: Record<MapLayerMode, typeof MapIcon> = {
  dark: Layers,
  street: MapIcon,
  satellite: Satellite,
};

/**
 * Interactive MapLibre GL JS map at ₹0 API cost with Dark / Street / Satellite layer switching,
 * sleek custom teardrop category pins, hover/selected labels, clean pixel clustering,
 * and strict region-focused bounds.
 */
export function SpotMap({
  spots,
  anchor,
  selectedSpotId,
  onSelectSpot,
  transitStations = [],
  selectedStationId = null,
  onSelectStation,
  showAnchorMarker = true,
  includeAnchorInBounds = true,
  defaultZoom = 11.4,
  className = 'h-[520px] w-full',
  showLayerToggle = true,
  overlayBottom,
  boundsKey,
}: SpotMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const lastBoundsKeyRef = useRef<string | null>(null);
  const [layerMode, setLayerMode] = useState<MapLayerMode>('dark');
  const [tileFailed, setTileFailed] = useState(false);
  const [internalStationId, setInternalStationId] = useState<string | null>(null);
  const [cameraTick, setCameraTick] = useState(0);
  const appliedLayerRef = useRef<MapLayerMode>('dark');

  const activeStationId = onSelectStation ? selectedStationId : internalStationId;
  const setActiveStationId = useCallback(
    (id: string | null) => {
      if (onSelectStation) onSelectStation(id);
      else setInternalStationId(id);
    },
    [onSelectStation],
  );

  const activeStation = transitStations.find((s) => s.stationId === activeStationId) ?? null;
  const customDarkStyleUrl = import.meta.env.VITE_MAP_STYLE_URL as string | undefined;

  const fitActiveBounds = useCallback(
    (animated = true) => {
      const map = mapRef.current;
      if (!map || tileFailed) return;
      if (spots.length === 0) {
        map.easeTo({
          center: [anchor.lng, anchor.lat],
          zoom: defaultZoom,
          duration: animated ? 400 : 0,
        });
        return;
      }
      if (spots.length === 1 && !showAnchorMarker) {
        map.easeTo({
          center: [spots[0].lng, spots[0].lat],
          zoom: defaultZoom,
          duration: animated ? 400 : 0,
        });
        return;
      }
      const bounds = computeMapBounds(spots, anchor, includeAnchorInBounds);
      map.fitBounds(bounds, {
        padding: {
          top: 64,
          right: 68,
          bottom: overlayBottom ? 132 : 56,
          left: 48,
        },
        maxZoom: 12.8,
        duration: animated ? 450 : 0,
      });
    },
    [spots, anchor, includeAnchorInBounds, showAnchorMarker, defaultZoom, overlayBottom, tileFailed],
  );

  // Initialize MapLibre once
  useEffect(() => {
    const el = containerRef.current;
    if (!el || tileFailed) return;

    let map: maplibregl.Map | null = null;
    try {
      const initialStyle = getMapStyleForLayer('dark', customDarkStyleUrl);
      map = new maplibregl.Map({
        container: el,
        style: initialStyle,
        center: [anchor.lng, anchor.lat],
        zoom: defaultZoom,
        attributionControl: { compact: true },
      });

      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');

      // OpenFreeMap styles reference optional pattern sprites that may be absent from the sheet.
      map.setMissingStyleImageResolver((id) => {
        if (!map || map.hasImage(id)) return;
        map.addImage(id, {
          width: 1,
          height: 1,
          data: new Uint8Array([0, 0, 0, 0]),
        });
      });

      map.on('zoomend', () => setCameraTick((t) => t + 1));
      map.on('moveend', () => setCameraTick((t) => t + 1));

      let failedCount = 0;
      map.on('error', (event) => {
        const msg = event?.error?.message ?? '';
        // Ignore harmless abort/style-swap errors; only trip fallback on repeated hard failures.
        if (msg.includes('AbortError') || msg.includes('aborted')) return;
        failedCount += 1;
        if (failedCount >= 6) {
          setTileFailed(true);
        }
      });

      mapRef.current = map;
      appliedLayerRef.current = 'dark';
    } catch {
      setTileFailed(true);
    }

    return () => {
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      if (map) {
        map.remove();
      }
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tileFailed]);

  // Swap style cleanly when toggling Dark / Street / Satellite
  useEffect(() => {
    const map = mapRef.current;
    if (!map || tileFailed) return;
    if (appliedLayerRef.current === layerMode) return;
    appliedLayerRef.current = layerMode;
    const nextStyle = getMapStyleForLayer(layerMode, customDarkStyleUrl);
    map.setStyle(nextStyle, { diff: false });
  }, [layerMode, customDarkStyleUrl, tileFailed]);

  // Fit bounds tightly when region / scope / filtered set changes
  const effectiveBoundsKey =
    boundsKey ?? `${anchor.id}:${includeAnchorInBounds ? '1' : '0'}:${spots.map((s) => s.id).join(',')}`;

  useEffect(() => {
    const map = mapRef.current;
    if (!map || tileFailed) return;
    if (lastBoundsKeyRef.current === effectiveBoundsKey) return;
    const isInitial = lastBoundsKeyRef.current === null;
    lastBoundsKeyRef.current = effectiveBoundsKey;
    fitActiveBounds(!isInitial);
  }, [effectiveBoundsKey, fitActiveBounds, tileFailed]);

  // Sync clustered custom teardrop spot pins & compact transit station pins
  useEffect(() => {
    const map = mapRef.current;
    if (!map || tileFailed) return;

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    if (showAnchorMarker) {
      const anchorEl = document.createElement('div');
      anchorEl.title = `Campus Hub: ${anchor.name}`;
      anchorEl.style.zIndex = '5';
      anchorEl.className =
        'relative flex h-3.5 w-3.5 items-center justify-center rounded-full border-2 border-[#0B0D0E] bg-[#F3F5F7] shadow-[0_0_0_4px_rgba(243,245,247,0.2)]';
      markersRef.current.push(
        new maplibregl.Marker({ element: anchorEl })
          .setLngLat([anchor.lng, anchor.lat])
          .addTo(map),
      );
    }

    // Transit station markers (clean dark rounded pills with colored border)
    transitStations.forEach((station) => {
      const isStationSelected = station.stationId === activeStationId;
      const st = STATION_MARKER_STYLE[station.stationType];
      const pin = document.createElement('button');
      pin.type = 'button';
      pin.setAttribute(
        'aria-label',
        `${STATION_TYPE_LABELS[station.stationType]} station: ${station.name}, ${formatTransitDistance(station.distanceMeters)}`,
      );
      pin.style.cssText = `
        display:inline-flex;
        align-items:center;
        justify-content:center;
        width:${isStationSelected ? 26 : 21}px;
        height:${isStationSelected ? 26 : 21}px;
        border-radius:6px;
        background:${isStationSelected ? st.accent : 'rgba(11,13,14,0.94)'};
        color:${isStationSelected ? '#0B0D0E' : st.accent};
        border:1.5px solid ${st.accent};
        font-family:ui-monospace,SFMono-Regular,Menlo,monospace;
        font-size:10px;
        font-weight:700;
        cursor:pointer;
        box-shadow:0 4px 10px rgba(0,0,0,0.45);
      `;
      pin.textContent = st.letter;
      pin.addEventListener('click', (e) => {
        e.stopPropagation();
        setActiveStationId(station.stationId);
      });

      markersRef.current.push(
        new maplibregl.Marker({ element: pin })
          .setLngLat([station.lng, station.lat])
          .addTo(map),
      );
    });

    // Cluster nearby spots in screen pixels when zoomed out
    const projected = spots.map((spot) => {
      const p = map.project([spot.lng, spot.lat]);
      return { spot, x: p.x, y: p.y };
    });
    const clusters = clusterProjectedSpots(projected, selectedSpotId, map.getZoom(), {
      radiusPx: 48,
      maxClusterZoom: 13.8,
    });

    clusters.forEach((cluster) => {
      if (cluster.spots.length === 1) {
        const spot = cluster.spots[0];
        const isSelected = spot.id === selectedSpotId;
        const el = createTeardropPinElement(spot, isSelected, () => {
          setActiveStationId(null);
          onSelectSpot(spot.id);
        });
        markersRef.current.push(
          new maplibregl.Marker({ element: el, anchor: 'bottom-left', offset: [-14, 0] })
            .setLngLat([spot.lng, spot.lat])
            .addTo(map),
        );
        return;
      }

      const clusterEl = createClusterElement(
        cluster.spots.length,
        {
          hasSelected: cluster.hasSelected,
          hasGoldenHour: cluster.hasGoldenHour,
          hasVerified: cluster.hasVerified,
        },
        () => {
          const clusterBounds = computeMapBounds(cluster.spots, anchor, false);
          map.fitBounds(clusterBounds, {
            padding: { top: 72, right: 72, bottom: overlayBottom ? 132 : 72, left: 64 },
            maxZoom: 15,
            duration: 420,
          });
        },
      );
      markersRef.current.push(
        new maplibregl.Marker({ element: clusterEl })
          .setLngLat([cluster.lng, cluster.lat])
          .addTo(map),
      );
    });
  }, [
    spots,
    selectedSpotId,
    anchor,
    showAnchorMarker,
    transitStations,
    activeStationId,
    onSelectSpot,
    setActiveStationId,
    tileFailed,
    cameraTick,
    overlayBottom,
  ]);

  // Smooth pan to selected station
  useEffect(() => {
    const map = mapRef.current;
    if (!map || tileFailed || !activeStation) return;
    map.easeTo({
      center: [activeStation.lng, activeStation.lat],
      zoom: Math.max(map.getZoom(), 13.2),
      duration: 380,
    });
  }, [activeStation, tileFailed]);

  // Compute collision-free normalized positions for the offline fallback plot
  const fallbackLayout = useMemo(() => {
    const points = [
      ...(showAnchorMarker ? [{ lat: anchor.lat, lng: anchor.lng }] : []),
      ...spots.map((s) => ({ lat: s.lat, lng: s.lng })),
      ...transitStations.map((t) => ({ lat: t.lat, lng: t.lng })),
    ];
    if (points.length === 0) points.push({ lat: anchor.lat, lng: anchor.lng });

    const minLat = Math.min(...points.map((p) => p.lat));
    const maxLat = Math.max(...points.map((p) => p.lat));
    const minLng = Math.min(...points.map((p) => p.lng));
    const maxLng = Math.max(...points.map((p) => p.lng));
    const latSpan = Math.max(maxLat - minLat, 0.03);
    const lngSpan = Math.max(maxLng - minLng, 0.03);

    const project = (lat: number, lng: number) => ({
      x: 12 + ((lng - minLng) / lngSpan) * 76,
      y: 72 - ((lat - minLat) / latSpan) * 56,
    });

    const anchorPos = project(anchor.lat, anchor.lng);
    const placed = spots.map((spot) => ({ spot, ...project(spot.lat, spot.lng) }));
    const placedStations = transitStations.map((station) => ({
      station,
      ...project(station.lat, station.lng),
    }));

    return { anchorPos, placed, placedStations };
  }, [anchor, spots, transitStations, showAnchorMarker]);

  const stationPopupCard = activeStation && (
    <div
      role="dialog"
      aria-label={`${activeStation.name} station details`}
      className="absolute left-3 top-3 z-40 w-[260px] max-w-[calc(100%-5rem)] rounded-xl border border-[#323942] bg-[#15181B]/95 p-3.5 shadow-2xl backdrop-blur-md"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p
            style={{ color: STATION_MARKER_STYLE[activeStation.stationType].accent }}
            className="text-[10px] font-semibold uppercase tracking-wide"
          >
            {STATION_TYPE_LABELS[activeStation.stationType]}
            {activeStation.proximityLabel ? ` · ${activeStation.proximityLabel}` : ''}
          </p>
          <p className="mt-0.5 truncate text-sm font-semibold text-[#F3F5F7]">
            {activeStation.name}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setActiveStationId(null)}
          aria-label="Close station card"
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#A8B1BC] hover:bg-[#1C2024] hover:text-[#F3F5F7] cursor-pointer"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      <p className="mt-1.5 text-xs text-[#A8B1BC] font-mono-tabular">
        Est. {formatTransitDistance(activeStation.distanceMeters)} · ~{activeStation.walkMinutesEst} min walk
      </p>
      {activeStation.locality && (
        <p className="mt-0.5 text-[11px] text-[#848E9A] truncate">{activeStation.locality}</p>
      )}
      <a
        href={activeStation.directionsUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-3 flex min-h-[34px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#B8FF2C] px-3 text-xs font-semibold text-[#0B0D0E] hover:bg-[#C9FF59]"
      >
        <span>Get Directions</span>
        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
      </a>
    </div>
  );

  if (tileFailed) {
    return (
      <div
        data-testid="map-fallback-canvas"
        className={`relative overflow-hidden rounded-2xl border border-[#23282E] bg-[#0E1114] ${className}`}
      >
        <svg
          aria-hidden="true"
          className="absolute inset-0 h-full w-full opacity-45"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <pattern id="sd-grid" width="48" height="48" patternUnits="userSpaceOnUse">
              <path d="M 48 0 L 0 0 0 48" fill="none" stroke="#23282E" strokeWidth="1" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#sd-grid)" />
        </svg>

        {showAnchorMarker && (
          <div
            style={{ left: `${fallbackLayout.anchorPos.x}%`, top: `${fallbackLayout.anchorPos.y}%` }}
            className="absolute -translate-x-1/2 -translate-y-1/2 h-3.5 w-3.5 rounded-full border-2 border-[#0B0D0E] bg-[#F3F5F7]"
            title={`Campus Hub: ${anchor.name}`}
          />
        )}

        {stationPopupCard}

        {fallbackLayout.placed.map(({ spot, x, y }) => {
          const isSelected = spot.id === selectedSpotId;
          const visual = getSpotPinVisual(spot, isSelected);
          return (
            <button
              key={spot.id}
              type="button"
              onClick={() => {
                setActiveStationId(null);
                onSelectSpot(spot.id);
              }}
              style={{
                left: `${x}%`,
                top: `${y}%`,
                background: isSelected ? '#B8FF2C' : '#15181B',
                borderColor: visual.borderHex,
              }}
              aria-label={spot.name}
              className="absolute -translate-x-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-full border-2 cursor-pointer"
            >
              <Compass
                className="h-3.5 w-3.5"
                style={{ color: visual.iconHex }}
                aria-hidden="true"
              />
            </button>
          );
        })}

        {overlayBottom ? (
          <div className="absolute inset-x-3 bottom-3 z-20 sm:inset-x-4 sm:bottom-4 sm:max-w-[440px]">
            {overlayBottom}
          </div>
        ) : (
          <div className="absolute inset-x-3 bottom-3 flex items-center justify-between rounded-lg border border-[#23282E] bg-[#15181B]/92 px-3 py-2 text-[11px] text-[#A8B1BC]">
            <span>Offline relative view · © OpenStreetMap</span>
            <span className="font-mono-tabular text-[#848E9A]">
              {formatCoordinates(anchor.lat, anchor.lng)}
            </span>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      data-testid="maplibre-container"
      className={`relative overflow-hidden rounded-2xl border border-[#23282E] bg-[#0E1114] ${className}`}
    >
      <div ref={containerRef} className="h-full w-full" />

      {stationPopupCard}

      {/* Top-right stacked controls below MapLibre's + / - buttons */}
      {showLayerToggle && (
        <div
          className="absolute right-[10px] top-[76px] z-20 flex flex-col items-end gap-1.5"
          aria-label="Map controls"
        >
          <div
            role="group"
            aria-label="Map layer style"
            className="flex flex-col overflow-hidden rounded-lg border border-[#23282E] bg-[#15181B]/92 p-0.5 shadow-lg backdrop-blur-md"
          >
            {MAP_LAYER_OPTIONS.map((option) => {
              const Icon = LAYER_ICONS[option.id];
              const active = layerMode === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setLayerMode(option.id)}
                  className={`inline-flex min-h-[30px] items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#B8FF2C] text-[#0B0D0E]'
                      : 'text-[#D4DAE2] hover:bg-[#23282E] hover:text-[#F3F5F7]'
                  }`}
                >
                  <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>{option.label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => fitActiveBounds(true)}
            title="Fit map to active area"
            aria-label="Fit map to active area"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#23282E] bg-[#15181B]/92 text-[#D4DAE2] shadow-lg backdrop-blur-md hover:border-[#B8FF2C]/60 hover:text-[#B8FF2C] cursor-pointer"
          >
            <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Subtle top-left editorial legend (shifts aside when station popup is open) */}
      {!activeStation && (
        <div className="pointer-events-none absolute left-3 top-3 z-10 hidden items-center gap-2.5 rounded-lg border border-[#23282E] bg-[#0B0D0E]/82 px-2.5 py-1.5 text-[10px] font-medium text-[#D4DAE2] backdrop-blur-md sm:inline-flex">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-[#B8FF2C]" aria-hidden="true" />
            <span>Selected / TAR</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-[#FF5E3A]" aria-hidden="true" />
            <span>Golden Hour</span>
          </span>
          {transitStations.length > 0 && (
            <span className="text-[#38BDF8]">M · L · R Transit</span>
          )}
        </div>
      )}

      {/* Floating glass/dark selected spot preview card */}
      {overlayBottom && (
        <div className="absolute inset-x-3 bottom-10 z-20 sm:inset-x-4 sm:bottom-4 sm:right-auto sm:w-[410px] sm:max-w-[calc(100%-3.5rem)]">
          {overlayBottom}
        </div>
      )}
    </div>
  );
}
