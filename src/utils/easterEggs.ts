export interface TimedClickResult {
  nextTimestamps: number[];
  triggered: boolean;
}

/**
 * Tracks rapid clicks within a sliding time window (e.g., 5 clicks in 3s, 3 clicks in 1.5s).
 * Resets the buffer once triggered so subsequent taps start cleanly.
 */
export function registerTimedClick(
  timestamps: number[],
  now: number,
  windowMs: number,
  requiredCount: number,
): TimedClickResult {
  const recent = timestamps.filter((t) => now - t <= windowMs);
  recent.push(now);
  if (recent.length >= requiredCount) {
    return { nextTimestamps: [], triggered: true };
  }
  return { nextTimestamps: recent, triggered: false };
}

export const EXPLORER_MESSAGES: readonly string[] = [
  'Signal locked. Time to leave campus.',
  "Best spots aren't on the first page of Google.",
  'Coordinates calibrated. Chase the golden hour.',
  'Off-route usually has the better chai.',
];

export function pickExplorerMessage(indexSeed?: number): string {
  if (typeof indexSeed === 'number' && Number.isFinite(indexSeed)) {
    const idx = Math.abs(Math.floor(indexSeed)) % EXPLORER_MESSAGES.length;
    return EXPLORER_MESSAGES[idx];
  }
  return EXPLORER_MESSAGES[Math.floor(Math.random() * EXPLORER_MESSAGES.length)];
}

export interface SearchEasterEgg {
  keyword: 'fafo' | '3am' | 'bunk';
  tag: string;
  message: string;
  accent: 'lime' | 'coral';
}

const SECRET_SEARCH_EGGS: Record<string, SearchEasterEgg> = {
  fafo: {
    keyword: 'fafo',
    tag: 'FOUNDERS // LOG',
    message: "You're already here. Go touch some grass.",
    accent: 'lime',
  },
  '3am': {
    keyword: '3am',
    tag: 'AFTER HOURS',
    message: 'No curated spots at 3 AM. Just Maggi, chai, and questionable decisions.',
    accent: 'coral',
  },
  bunk: {
    keyword: 'bunk',
    tag: 'ATTENDANCE ADVISORY',
    message: 'We legally cannot advise this. (Try a lakeside spot.)',
    accent: 'lime',
  },
};

/**
 * Matches exact lowercase secret keywords without altering normal search results.
 */
export function getSecretSearchEasterEgg(query: string): SearchEasterEgg | null {
  if (!query) return null;
  const trimmed = query.trim();
  if (!Object.prototype.hasOwnProperty.call(SECRET_SEARCH_EGGS, trimmed)) {
    return null;
  }
  return SECRET_SEARCH_EGGS[trimmed] ?? null;
}

export const KONAMI_SEQUENCE: readonly string[] = [
  'ArrowUp',
  'ArrowUp',
  'ArrowDown',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'ArrowLeft',
  'ArrowRight',
  'b',
  'a',
];

function normalizeKonamiKey(key: string): string {
  return key.length === 1 ? key.toLowerCase() : key;
}

/**
 * Advances the Konami sequence buffer by one key event and detects completion.
 * Preserves maximal matching suffix so partial retries recover seamlessly.
 */
export function advanceKonamiBuffer(
  buffer: readonly string[],
  rawKey: string,
): { nextBuffer: string[]; unlocked: boolean } {
  const key = normalizeKonamiKey(rawKey);
  const candidate = [...buffer, key].slice(-KONAMI_SEQUENCE.length);

  if (
    candidate.length === KONAMI_SEQUENCE.length &&
    candidate.every((entry, idx) => entry === KONAMI_SEQUENCE[idx])
  ) {
    return { nextBuffer: [], unlocked: true };
  }

  for (let len = candidate.length; len > 0; len -= 1) {
    const suffix = candidate.slice(candidate.length - len);
    const prefix = KONAMI_SEQUENCE.slice(0, len);
    if (suffix.every((entry, idx) => entry === prefix[idx])) {
      return { nextBuffer: suffix, unlocked: false };
    }
  }

  return { nextBuffer: [], unlocked: false };
}

let consoleGreetingLogged = false;

export function logDevToolsGreeting(): void {
  if (consoleGreetingLogged) return;
  consoleGreetingLogged = true;
  console.log(
    '%c SPOT DISCOVERY // FAFO %c Curious under the hood? Built with ₹0 APIs & Gemini AI Studio. ',
    'background:#0B0D0E;color:#B8FF2C;font-family:monospace;font-size:13px;font-weight:700;padding:6px 10px;border:1px solid #B8FF2C;border-right:none;border-radius:6px 0 0 6px;',
    'background:#0B0D0E;color:#FF5E3A;font-family:monospace;font-size:12px;font-weight:500;padding:6px 10px;border:1px solid #FF5E3A;border-left:none;border-radius:0 6px 6px 0;',
  );
}
