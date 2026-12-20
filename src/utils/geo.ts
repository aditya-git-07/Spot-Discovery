const EARTH_RADIUS_KM = 6371;

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/**
 * Pure Haversine great-circle distance in kilometers between two lat/lng points.
 */
export function calculateDistanceKm(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number,
): number {
  const dLat = toRadians(toLat - fromLat);
  const dLng = toRadians(toLng - fromLng);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(fromLat)) *
      Math.cos(toRadians(toLat)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(EARTH_RADIUS_KM * c * 10) / 10;
}

/**
 * Human-readable distance string using clean metric units.
 */
export function formatDistance(distanceKm: number): string {
  if (!Number.isFinite(distanceKm) || distanceKm < 0) {
    return '—';
  }
  if (distanceKm < 1) {
    return `${Math.round(distanceKm * 1000)} m`;
  }
  if (distanceKm < 10) {
    return `${distanceKm.toFixed(1)} km`;
  }
  return `${Math.round(distanceKm)} km`;
}

/**
 * Detects potential duplicate spots within a configurable meter threshold
 * (default 150 m) during the Submit a Spot flow.
 */
export function findNearbyDuplicates<T extends { id: string; name: string; lat: number; lng: number }>(
  candidateLat: number,
  candidateLng: number,
  existingSpots: T[],
  thresholdMeters = 150,
): T[] {
  const thresholdKm = thresholdMeters / 1000;
  return existingSpots.filter(
    (spot) => calculateDistanceKm(candidateLat, candidateLng, spot.lat, spot.lng) <= thresholdKm,
  );
}

/**
 * Generates a free outbound Google Maps directions deep link.
 * Avoids paid Directions API billing while launching native mobile navigation.
 */
export function buildDirectionsUrl(lat: number, lng: number, label?: string): string {
  const destination = `${lat.toFixed(6)},${lng.toFixed(6)}`;
  const params = new URLSearchParams({
    api: '1',
    destination,
  });
  if (label && label.trim().length > 0) {
    params.set('destination_place_id', '');
    params.delete('destination_place_id');
  }
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

/**
 * Format exact coordinates consistently in tabular monospace.
 */
export function formatCoordinates(lat: number, lng: number): string {
  const latDir = lat >= 0 ? 'N' : 'S';
  const lngDir = lng >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(4)}° ${latDir}, ${Math.abs(lng).toFixed(4)}° ${lngDir}`;
}

/**
 * Meter-precision Haversine great-circle distance (no 100 m rounding loss).
 * Used for short-range station proximity tiers (0–500 m, 500 m–1 km, 1–2 km).
 */
export function calculateDistanceMeters(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number,
): number {
  const dLat = toRadians(toLat - fromLat);
  const dLng = toRadians(toLng - fromLng);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(fromLat)) *
      Math.cos(toRadians(toLat)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(EARTH_RADIUS_KM * 1000 * c);
}

/**
 * Honest straight-line walking estimate (~4.8 km/h = 80 m/min), minimum 1 min.
 * Note: clearly labeled as an estimate in the UI until OSRM/Google walking routes plug in.
 */
export function estimateWalkMinutes(distanceMeters: number, metersPerMinute = 80): number {
  if (!Number.isFinite(distanceMeters) || distanceMeters <= 0) return 1;
  return Math.max(1, Math.round(distanceMeters / metersPerMinute));
}

/**
 * Honest straight-line auto/cab estimate (~20 km/h city pace ≈ 333 m/min), minimum 1 min.
 */
export function estimateAutoMinutes(distanceMeters: number, metersPerMinute = 333): number {
  if (!Number.isFinite(distanceMeters) || distanceMeters <= 0) return 1;
  return Math.max(1, Math.round(distanceMeters / metersPerMinute));
}

/**
 * Generates a free outbound Google Maps walking directions deep link (zero API billing).
 */
export function buildWalkingDirectionsUrl(
  originLat: number,
  originLng: number,
  destLat: number,
  destLng: number,
): string {
  const params = new URLSearchParams({
    api: '1',
    origin: `${originLat.toFixed(6)},${originLng.toFixed(6)}`,
    destination: `${destLat.toFixed(6)},${destLng.toFixed(6)}`,
    travelmode: 'walking',
  });
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

