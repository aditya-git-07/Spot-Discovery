import type { StyleSpecification } from 'maplibre-gl';
import type { RegionAnchor, SpotWithDistance } from '../types/spot.ts';

export type MapLayerMode = 'dark' | 'street' | 'satellite';

export type SpotPinIconKind =
  | 'water'
  | 'mountain'
  | 'coffee'
  | 'landmark'
  | 'camera'
  | 'compass'
  | 'pin';

export interface MapLayerOption {
  id: MapLayerMode;
  label: string;
}

export const MAP_LAYER_OPTIONS: readonly MapLayerOption[] = [
  { id: 'dark', label: 'Dark' },
  { id: 'street', label: 'Street' },
  { id: 'satellite', label: 'Satellite' },
];

// Verified ₹0 free vector styles (OpenFreeMap) with crisp roads, water, railways & labels.
// Note: CartoDB CDN was observed returning identical placeholder PNGs in restricted networks,
// while OpenFreeMap Fiord/Liberty and Esri World Imagery + Labels return full high-detail tiles.
export const OPENFREEMAP_DARK_STYLE = 'https://tiles.openfreemap.org/styles/fiord';
export const OPENFREEMAP_STREET_STYLE = 'https://tiles.openfreemap.org/styles/liberty';

export const ESRI_SATELLITE_STYLE: StyleSpecification = {
  version: 8,
  sources: {
    'esri-world-imagery': {
      type: 'raster',
      tiles: [
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
      maxzoom: 19,
      attribution: 'Tiles © Esri — Source: Esri, Maxar, Earthstar Geographics',
    },
    'esri-reference-labels': {
      type: 'raster',
      tiles: [
        'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
      maxzoom: 19,
    },
  },
  layers: [
    {
      id: 'esri-world-imagery-layer',
      type: 'raster',
      source: 'esri-world-imagery',
    },
    {
      id: 'esri-reference-labels-layer',
      type: 'raster',
      source: 'esri-reference-labels',
    },
  ],
};

/**
 * Normalizes an optional env style URL so accidental Markdown links or bad URLs
 * never become relative 404 requests.
 */
export function resolveCustomStyleUrl(raw?: string): string | null {
  const trimmed = raw?.trim() ?? '';
  if (!trimmed) return null;
  const markdownMatch = trimmed.match(/^\[[^\]]*\]\((https?:\/\/[^)\s]+)\)$/);
  const candidate = markdownMatch ? markdownMatch[1] : trimmed;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.href;
    }
  } catch {
    // Ignore invalid URLs
  }
  return null;
}

export function getMapStyleForLayer(
  mode: MapLayerMode,
  customDarkStyleUrl?: string,
): string | StyleSpecification {
  if (mode === 'street') return OPENFREEMAP_STREET_STYLE;
  if (mode === 'satellite') return ESRI_SATELLITE_STYLE;
  return resolveCustomStyleUrl(customDarkStyleUrl) ?? OPENFREEMAP_DARK_STYLE;
}

/**
 * Maps a spot's primary category slugs to a crisp lucide pin icon kind.
 */
export function getSpotPinIconKind(categorySlugs: readonly string[]): SpotPinIconKind {
  const slugs = categorySlugs.map((s) => s.toLowerCase());
  if (slugs.some((s) => s.includes('lake') || s.includes('waterfall') || s.includes('beach'))) {
    return 'water';
  }
  if (slugs.some((s) => s.includes('cafe') || s.includes('coffee') || s.includes('food'))) {
    return 'coffee';
  }
  if (slugs.some((s) => s.includes('viewpoint') || s.includes('nature') || s.includes('trail') || s.includes('hill'))) {
    return 'mountain';
  }
  if (slugs.some((s) => s.includes('heritage') || s.includes('temple') || s.includes('fort'))) {
    return 'landmark';
  }
  if (slugs.some((s) => s.includes('photo'))) {
    return 'camera';
  }
  if (slugs.some((s) => s.includes('weekend') || s.includes('escape'))) {
    return 'compass';
  }
  return 'pin';
}

export interface SpotPinVisual {
  borderHex: string;
  iconHex: string;
  isHighlighted: boolean;
}

/**
 * Computes the editorial pin border and icon accent:
 * - Selected or TAR Verified => electric lime (#B8FF2C)
 * - Golden Hour => coral (#FF5E3A)
 * - Standard => crisp muted light gray (#CBD5E1)
 */
export function getSpotPinVisual(
  spot: Pick<SpotWithDistance, 'verificationStatus' | 'isGoldenHour'>,
  isSelected: boolean,
): SpotPinVisual {
  if (isSelected || spot.verificationStatus === 'scout_verified') {
    return {
      borderHex: '#B8FF2C',
      iconHex: isSelected ? '#0B0D0E' : '#B8FF2C',
      isHighlighted: isSelected,
    };
  }
  if (spot.isGoldenHour) {
    return {
      borderHex: '#FF5E3A',
      iconHex: '#FF5E3A',
      isHighlighted: false,
    };
  }
  return {
    borderHex: '#CBD5E1',
    iconHex: '#E5E7EB',
    isHighlighted: false,
  };
}

export interface ProjectedSpotPoint {
  spot: SpotWithDistance;
  x: number;
  y: number;
}

export interface SpotCluster {
  id: string;
  spots: SpotWithDistance[];
  lng: number;
  lat: number;
  hasSelected: boolean;
  hasGoldenHour: boolean;
  hasVerified: boolean;
}

/**
 * Groups nearby screen-projected pins into clean clusters so markers never pile up
 * when zoomed out. When `zoom >= maxClusterZoom`, every spot stays individual.
 */
export function clusterProjectedSpots(
  points: readonly ProjectedSpotPoint[],
  selectedSpotId: string | null,
  zoom: number,
  options?: { radiusPx?: number; maxClusterZoom?: number },
): SpotCluster[] {
  const radiusPx = options?.radiusPx ?? 48;
  const maxClusterZoom = options?.maxClusterZoom ?? 13.8;

  if (zoom >= maxClusterZoom) {
    return points.map((pt) => ({
      id: `spot-${pt.spot.id}`,
      spots: [pt.spot],
      lng: pt.spot.lng,
      lat: pt.spot.lat,
      hasSelected: pt.spot.id === selectedSpotId,
      hasGoldenHour: pt.spot.isGoldenHour,
      hasVerified: pt.spot.verificationStatus === 'scout_verified',
    }));
  }

  const visited = new Set<string>();
  const clusters: SpotCluster[] = [];

  for (let i = 0; i < points.length; i += 1) {
    const seed = points[i];
    if (visited.has(seed.spot.id)) continue;
    visited.add(seed.spot.id);

    const members: ProjectedSpotPoint[] = [seed];
    for (let j = i + 1; j < points.length; j += 1) {
      const candidate = points[j];
      if (visited.has(candidate.spot.id)) continue;
      const dist = Math.hypot(candidate.x - seed.x, candidate.y - seed.y);
      if (dist <= radiusPx) {
        visited.add(candidate.spot.id);
        members.push(candidate);
      }
    }

    const avgLng = members.reduce((sum, m) => sum + m.spot.lng, 0) / members.length;
    const avgLat = members.reduce((sum, m) => sum + m.spot.lat, 0) / members.length;

    clusters.push({
      id:
        members.length === 1
          ? `spot-${members[0].spot.id}`
          : `cluster-${members.map((m) => m.spot.id).sort().join('-')}`,
      spots: members.map((m) => m.spot),
      lng: avgLng,
      lat: avgLat,
      hasSelected: members.some((m) => m.spot.id === selectedSpotId),
      hasGoldenHour: members.some((m) => m.spot.isGoldenHour),
      hasVerified: members.some((m) => m.spot.verificationStatus === 'scout_verified'),
    });
  }

  return clusters;
}

/**
 * Computes tight geographic bounds around active spots (and anchor when region-scoped).
 */
export function computeMapBounds(
  spots: readonly Pick<SpotWithDistance, 'lat' | 'lng'>[],
  anchor: Pick<RegionAnchor, 'lat' | 'lng'>,
  includeAnchor = true,
): [[number, number], [number, number]] {
  const coords = [
    ...(includeAnchor ? [{ lat: anchor.lat, lng: anchor.lng }] : []),
    ...spots.map((s) => ({ lat: s.lat, lng: s.lng })),
  ];
  if (coords.length === 0) {
    return [
      [anchor.lng - 0.08, anchor.lat - 0.08],
      [anchor.lng + 0.08, anchor.lat + 0.08],
    ];
  }
  const minLng = Math.min(...coords.map((c) => c.lng));
  const maxLng = Math.max(...coords.map((c) => c.lng));
  const minLat = Math.min(...coords.map((c) => c.lat));
  const maxLat = Math.max(...coords.map((c) => c.lat));

  const minPadLng = maxLng - minLng < 0.02 ? 0.015 : 0;
  const minPadLat = maxLat - minLat < 0.02 ? 0.015 : 0;

  return [
    [minLng - minPadLng, minLat - minPadLat],
    [maxLng + minPadLng, maxLat + minPadLat],
  ];
}
