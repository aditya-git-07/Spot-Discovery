import type { RegionAnchor } from '../types/spot.ts';
import { calculateDistanceKm } from './geo.ts';

/** Strict active city / radius cutoff in kilometers (zero cross-city leakage). */
export const ACTIVE_CITY_RADIUS_KM = 60;

export type LocationScope =
  | { mode: 'region'; regionId: string }
  | {
      mode: 'gps';
      lat: number;
      lng: number;
      matchedRegionId: string | null;
      label: string;
    }
  | { mode: 'all' };

export interface RegionMatchResult {
  matchedRegion: RegionAnchor | null;
  distanceToRegionKm: number | null;
  cityLabel: string;
}

interface OfflineCityHint {
  city: string;
  lat: number;
  lng: number;
  radiusKm: number;
}

/**
 * Lightweight zero-cost reference list strictly for naming unlaunched cities
 * when GPS falls outside every launched PostgreSQL region (never triggers paid APIs).
 */
const OFFLINE_CITY_HINTS: readonly OfflineCityHint[] = [
  { city: 'Patna', lat: 25.5941, lng: 85.1376, radiusKm: 45 },
  { city: 'Chennai', lat: 13.0827, lng: 80.2707, radiusKm: 60 },
  { city: 'Mumbai', lat: 19.076, lng: 72.8777, radiusKm: 55 },
  { city: 'Bengaluru', lat: 12.9716, lng: 77.5946, radiusKm: 55 },
  { city: 'Delhi NCR', lat: 28.6139, lng: 77.209, radiusKm: 60 },
  { city: 'Hyderabad', lat: 17.385, lng: 78.4867, radiusKm: 55 },
  { city: 'Pune', lat: 18.5204, lng: 73.8567, radiusKm: 45 },
  { city: 'Kolkata', lat: 22.5726, lng: 88.3639, radiusKm: 50 },
  { city: 'Jaipur', lat: 26.9124, lng: 75.7873, radiusKm: 45 },
  { city: 'Ahmedabad', lat: 23.0225, lng: 72.5714, radiusKm: 45 },
  { city: 'Kochi', lat: 9.9312, lng: 76.2673, radiusKm: 40 },
  { city: 'Coimbatore', lat: 11.0168, lng: 76.9558, radiusKm: 40 },
  { city: 'Madurai', lat: 9.9252, lng: 78.1198, radiusKm: 40 },
  { city: 'Lucknow', lat: 26.8467, lng: 80.9462, radiusKm: 45 },
  { city: 'Ranchi', lat: 23.3441, lng: 85.3096, radiusKm: 40 },
  { city: 'Bhopal', lat: 23.2599, lng: 77.4126, radiusKm: 40 },
  { city: 'Indore', lat: 22.7196, lng: 75.8577, radiusKm: 40 },
  { city: 'Chandigarh', lat: 30.7333, lng: 76.7794, radiusKm: 35 },
  { city: 'Varanasi', lat: 25.3176, lng: 82.9739, radiusKm: 40 },
  { city: 'Gaya', lat: 24.7914, lng: 85.0002, radiusKm: 35 },
];

export function formatRegionLabel(region: RegionAnchor): string {
  if (!region.city || region.city.toLowerCase() === region.shortLabel.toLowerCase()) {
    return region.shortLabel;
  }
  return `${region.city} — ${region.shortLabel}`;
}

export function inferCityLabelFromCoords(lat: number, lng: number): string {
  let closest: { city: string; distanceKm: number } | null = null;
  for (const hint of OFFLINE_CITY_HINTS) {
    const distanceKm = calculateDistanceKm(lat, lng, hint.lat, hint.lng);
    if (distanceKm <= hint.radiusKm && (!closest || distanceKm < closest.distanceKm)) {
      closest = { city: hint.city, distanceKm };
    }
  }
  return closest ? closest.city : 'your area';
}

/**
 * Matches user GPS coordinates against active PostgreSQL regions using pure Haversine distance.
 * Never falls back to an unrelated city when outside radiusKm.
 */
export function matchUserLocationToRegion(
  lat: number,
  lng: number,
  regions: readonly RegionAnchor[],
  radiusKm = ACTIVE_CITY_RADIUS_KM,
): RegionMatchResult {
  let best: { region: RegionAnchor; distanceKm: number } | null = null;
  for (const region of regions) {
    if (!region.isActive) continue;
    const distanceKm = calculateDistanceKm(lat, lng, region.lat, region.lng);
    if (!best || distanceKm < best.distanceKm) {
      best = { region, distanceKm };
    }
  }

  if (best && best.distanceKm <= radiusKm) {
    return {
      matchedRegion: best.region,
      distanceToRegionKm: best.distanceKm,
      cityLabel: formatRegionLabel(best.region),
    };
  }

  return {
    matchedRegion: null,
    distanceToRegionKm: best ? best.distanceKm : null,
    cityLabel: inferCityLabelFromCoords(lat, lng),
  };
}

/**
 * Strictly scopes spots to the active city/region or ~60 km Haversine radius.
 * Only explicit `{ mode: 'all' }` returns spots across every city.
 */
export function filterSpotsByLocationScope<
  T extends { regionId: string; lat: number; lng: number },
>(
  spots: readonly T[],
  scope: LocationScope,
  regions: readonly RegionAnchor[],
  radiusKm = ACTIVE_CITY_RADIUS_KM,
): T[] {
  if (scope.mode === 'all') {
    return [...spots];
  }

  if (scope.mode === 'gps') {
    return spots.filter(
      (spot) => calculateDistanceKm(scope.lat, scope.lng, spot.lat, spot.lng) <= radiusKm,
    );
  }

  const targetRegion = regions.find((r) => r.id === scope.regionId);
  if (!targetRegion) {
    return spots.filter((spot) => spot.regionId === scope.regionId);
  }

  return spots.filter(
    (spot) =>
      calculateDistanceKm(targetRegion.lat, targetRegion.lng, spot.lat, spot.lng) <= radiusKm,
  );
}

export function getLocationScopeLabel(scope: LocationScope, activeRegion: RegionAnchor): string {
  if (scope.mode === 'all') return 'All Cities';
  if (scope.mode === 'gps') return scope.label;
  return formatRegionLabel(activeRegion);
}

export function formatDistanceWithContext(
  distanceKm: number,
  formattedDistance: string,
  usingGps: boolean,
): string {
  if (!Number.isFinite(distanceKm) || distanceKm < 0) return '—';
  return usingGps ? `${formattedDistance} away` : formattedDistance;
}
