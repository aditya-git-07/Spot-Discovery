/**
 * Built-in catalog of 12 curated dark-aesthetic avatar IDs (zero external APIs or hosting cost).
 * Palette aligned with After-Hours Editorial: #0B0D0E, #15181B, #B8FF2C, #FF5E3A.
 */

export const AVATAR_IDS = [
  'night_rider',
  'sunset_compass',
  'orbit_signal',
  'ridge_runner',
  'neon_owl',
  'cyber_cat',
  'prism_lens',
  'metro_ghost',
  'drift_bolt',
  'wave_crest',
  'beacon_tower',
  'chrono_cube',
] as const;

export type AvatarId = (typeof AVATAR_IDS)[number];

export interface AvatarDefinition {
  id: AvatarId;
  label: string;
  accent: '#B8FF2C' | '#FF5E3A' | '#D4DAE2' | '#38BDF8';
}

export const AVATAR_CATALOG: readonly AvatarDefinition[] = [
  { id: 'night_rider', label: 'Cyber Fox', accent: '#B8FF2C' },
  { id: 'sunset_compass', label: 'Neon Panda', accent: '#FF5E3A' },
  { id: 'orbit_signal', label: 'Cosmic Cat', accent: '#38BDF8' },
  { id: 'ridge_runner', label: 'Street Wolf', accent: '#B8FF2C' },
  { id: 'neon_owl', label: 'Explorer Owl', accent: '#B8FF2C' },
  { id: 'cyber_cat', label: 'Chill Capybara', accent: '#FF5E3A' },
  { id: 'prism_lens', label: 'Lens Nomad', accent: '#D4DAE2' },
  { id: 'metro_ghost', label: 'Rail Nomad', accent: '#38BDF8' },
  { id: 'drift_bolt', label: 'Shiba Scout', accent: '#B8FF2C' },
  { id: 'wave_crest', label: 'Coastal Otter', accent: '#FF5E3A' },
  { id: 'beacon_tower', label: 'Scout Bear', accent: '#D4DAE2' },
  { id: 'chrono_cube', label: 'Astro Bot', accent: '#B8FF2C' },
];

const AVATAR_ID_SET = new Set<string>(AVATAR_IDS);

export function isValidAvatarId(value: unknown): value is AvatarId {
  return typeof value === 'string' && AVATAR_ID_SET.has(value);
}

/**
 * Picks a random built-in avatar ID using an injectable RNG for deterministic testing.
 */
export function pickRandomAvatarId(randomFn: () => number = Math.random): AvatarId {
  const raw = randomFn();
  const normalized = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 0.999999) : 0;
  const index = Math.floor(normalized * AVATAR_IDS.length);
  return AVATAR_IDS[index];
}

/**
 * Returns a valid avatar ID for rendering, falling back deterministically from a user seed
 * (never leaks random flicker between renders when avatarId is null).
 */
export function resolveAvatarId(avatarId: string | null | undefined, fallbackSeed = 'spotter'): AvatarId {
  if (isValidAvatarId(avatarId)) return avatarId;
  let hash = 0;
  for (let i = 0; i < fallbackSeed.length; i += 1) {
    hash = (hash * 31 + fallbackSeed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_IDS[hash % AVATAR_IDS.length];
}

/**
 * Preserves an existing valid avatarId; assigns a new random one only when unset or invalid.
 */
export function ensureAssignedAvatarId(
  existingAvatarId: string | null | undefined,
  randomFn: () => number = Math.random,
): AvatarId {
  if (isValidAvatarId(existingAvatarId)) return existingAvatarId;
  return pickRandomAvatarId(randomFn);
}

export function getAvatarMeta(avatarId: AvatarId): AvatarDefinition {
  return AVATAR_CATALOG.find((item) => item.id === avatarId) ?? AVATAR_CATALOG[0];
}

/**
 * Returns the static local WebP path for the stylized 3D character portrait.
 */
export function getAvatarImageUrl(avatarId: string | null | undefined, fallbackSeed = 'spotter'): string {
  const resolved = resolveAvatarId(avatarId, fallbackSeed);
  return `/avatars/${resolved}.webp`;
}
