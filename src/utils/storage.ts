import type { Spot, SpotReview } from '../types/spot';

const STORAGE_KEYS = {
  savedIds: 'spot_discovery_saved_ids_v1',
  submittedSpots: 'spot_discovery_submitted_spots_v1',
  localReviews: 'spot_discovery_reviews_v1',
  regionId: 'spot_discovery_region_id_v1',
  locationPref: 'spot_discovery_location_pref_v1',
  locationPromptDismissed: 'spot_discovery_location_prompt_dismissed_v1',
  secretScout: 'spot_discovery_secret_scout_v1',
} as const;

export interface SavedLocationPreference {
  mode: 'region' | 'gps' | 'all';
  regionId?: string;
  lat?: number;
  lng?: number;
  matchedRegionId?: string | null;
  label?: string;
  updatedAt: string;
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors in restricted iframe/private contexts.
  }
}

export function loadSavedSpotIds(): string[] {
  return readJson<string[]>(STORAGE_KEYS.savedIds, []);
}

export function saveSavedSpotIds(ids: string[]): void {
  writeJson(STORAGE_KEYS.savedIds, ids);
}

export function loadSubmittedSpots(): Spot[] {
  return readJson<Spot[]>(STORAGE_KEYS.submittedSpots, []);
}

export function saveSubmittedSpots(spots: Spot[]): void {
  writeJson(STORAGE_KEYS.submittedSpots, spots);
}

export function loadLocalReviews(): Record<string, SpotReview[]> {
  return readJson<Record<string, SpotReview[]>>(STORAGE_KEYS.localReviews, {});
}

export function saveLocalReviews(reviewsBySpot: Record<string, SpotReview[]>): void {
  writeJson(STORAGE_KEYS.localReviews, reviewsBySpot);
}

export function loadPreferredRegionId(fallbackId: string): string {
  try {
    return window.localStorage.getItem(STORAGE_KEYS.regionId) || fallbackId;
  } catch {
    return fallbackId;
  }
}

export function savePreferredRegionId(regionId: string): void {
  try {
    window.localStorage.setItem(STORAGE_KEYS.regionId, regionId);
  } catch {
    // Ignore restricted contexts.
  }
}

export function loadLocationPreference(): SavedLocationPreference | null {
  return readJson<SavedLocationPreference | null>(STORAGE_KEYS.locationPref, null);
}

export function saveLocationPreference(pref: SavedLocationPreference): void {
  writeJson(STORAGE_KEYS.locationPref, pref);
  if (pref.mode === 'region' && pref.regionId) {
    savePreferredRegionId(pref.regionId);
  }
}

export function clearLocationPreference(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEYS.locationPref);
    window.localStorage.removeItem(STORAGE_KEYS.regionId);
  } catch {
    // Ignore restricted contexts.
  }
}

export function loadLocationPromptDismissed(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEYS.locationPromptDismissed) === 'true';
  } catch {
    return false;
  }
}

export function saveLocationPromptDismissed(dismissed: boolean): void {
  try {
    if (dismissed) {
      window.localStorage.setItem(STORAGE_KEYS.locationPromptDismissed, 'true');
    } else {
      window.localStorage.removeItem(STORAGE_KEYS.locationPromptDismissed);
    }
  } catch {
    // Ignore restricted contexts.
  }
}

export function clearUserCachedState(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEYS.savedIds);
    window.localStorage.removeItem(STORAGE_KEYS.submittedSpots);
    window.localStorage.removeItem(STORAGE_KEYS.localReviews);
  } catch {
    // Ignore restricted contexts.
  }
}

export function loadSecretScoutUnlocked(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEYS.secretScout) === 'true';
  } catch {
    return false;
  }
}

export function saveSecretScoutUnlocked(unlocked: boolean): void {
  try {
    if (unlocked) {
      window.localStorage.setItem(STORAGE_KEYS.secretScout, 'true');
    } else {
      window.localStorage.removeItem(STORAGE_KEYS.secretScout);
    }
  } catch {
    // Ignore restricted contexts.
  }
}
