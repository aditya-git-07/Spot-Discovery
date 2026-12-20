import type { SpotCheckpoint } from '../types/spot.ts';
import { buildDirectionsUrl } from './geo.ts';
import { isValidLatLng } from './mapsLink.ts';

/**
 * Allows only safe http:, https:, or geo: links (blocks javascript:, data:, etc.).
 */
export function isSafeCheckpointUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (/^geo:-?\d{1,3}(?:\.\d+)?,-?\d{1,3}(?:\.\d+)?/i.test(trimmed)) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Sorts checkpoints by step_order, trims strings, clears unsafe links,
 * and re-indexes step_order sequentially starting at 1.
 */
export function normalizeCheckpoints(items: readonly SpotCheckpoint[]): SpotCheckpoint[] {
  return [...items]
    .sort((a, b) => a.step_order - b.step_order)
    .map((item) => {
      const cleanLink = item.maps_link?.trim() ?? '';
      const hasCoords =
        typeof item.lat === 'number' &&
        typeof item.lng === 'number' &&
        isValidLatLng(item.lat, item.lng);
      return {
        step_order: 0,
        title: item.title.trim(),
        instruction: item.instruction.trim(),
        maps_link: cleanLink && isSafeCheckpointUrl(cleanLink) ? cleanLink : null,
        lat: hasCoords ? item.lat : null,
        lng: hasCoords ? item.lng : null,
      };
    })
    .filter((item) => item.title.length > 0 && item.instruction.length > 0)
    .map((item, idx) => ({ ...item, step_order: idx + 1 }));
}

/**
 * Moves a checkpoint one slot up or down and keeps step_order sequential (1..N).
 */
export function moveCheckpoint(
  items: readonly SpotCheckpoint[],
  index: number,
  direction: 'up' | 'down',
): SpotCheckpoint[] {
  const targetIndex = direction === 'up' ? index - 1 : index + 1;
  if (index < 0 || index >= items.length || targetIndex < 0 || targetIndex >= items.length) {
    return items.map((item, idx) => ({ ...item, step_order: idx + 1 }));
  }
  const next = [...items];
  const [moved] = next.splice(index, 1);
  next.splice(targetIndex, 0, moved);
  return next.map((item, idx) => ({ ...item, step_order: idx + 1 }));
}

/**
 * Resolves the outbound Google Maps URL for a checkpoint pin button.
 * Returns null if the checkpoint has neither valid coordinates nor a safe link.
 */
export function getCheckpointOpenPinUrl(checkpoint: SpotCheckpoint): string | null {
  if (
    typeof checkpoint.lat === 'number' &&
    typeof checkpoint.lng === 'number' &&
    isValidLatLng(checkpoint.lat, checkpoint.lng)
  ) {
    return buildDirectionsUrl(checkpoint.lat, checkpoint.lng, checkpoint.title);
  }
  if (checkpoint.maps_link && isSafeCheckpointUrl(checkpoint.maps_link)) {
    return checkpoint.maps_link.trim();
  }
  return null;
}
