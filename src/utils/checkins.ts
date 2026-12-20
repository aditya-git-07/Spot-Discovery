/**
 * Crowd & Condition Check-In pure domain helpers.
 * Zero runtime API cost; consensus computed purely from spot_checkins rows.
 */

export const CHECKIN_STATUSES = [
  'open_chill',
  'crowded',
  'gate_closed',
  'road_rough',
] as const;

export type CheckinStatus = (typeof CHECKIN_STATUSES)[number];

export interface CheckinStatusMeta {
  value: CheckinStatus;
  label: string;
  shortLabel: string;
  tone: 'lime' | 'amber' | 'coral' | 'slate';
}

export const CHECKIN_STATUS_META: Record<CheckinStatus, CheckinStatusMeta> = {
  open_chill: {
    value: 'open_chill',
    label: 'Open & Chill',
    shortLabel: 'Open & Chill',
    tone: 'lime',
  },
  crowded: {
    value: 'crowded',
    label: 'Crowded',
    shortLabel: 'Crowded',
    tone: 'amber',
  },
  gate_closed: {
    value: 'gate_closed',
    label: 'Gate Closed',
    shortLabel: 'Gate Closed',
    tone: 'coral',
  },
  road_rough: {
    value: 'road_rough',
    label: 'Road Rough',
    shortLabel: 'Road Rough',
    tone: 'amber',
  },
};

export interface CheckinRecord {
  status: string;
  createdAt: Date | string;
}

export interface SpotCheckinSummary {
  status: CheckinStatus;
  label: string;
  tone: CheckinStatusMeta['tone'];
  count: number;
  recentWindowCount: number;
  latestAt: string;
  relativeTime: string;
  summaryText: string;
}

const VALID_CHECKIN_SET = new Set<string>(CHECKIN_STATUSES);

export function isValidCheckinStatus(value: unknown): value is CheckinStatus {
  return typeof value === 'string' && VALID_CHECKIN_SET.has(value);
}

/**
 * Formats an ISO timestamp or Date as a crisp short relative time string.
 */
export function formatRelativeTime(value: Date | string | number, nowMs: number = Date.now()): string {
  const targetMs =
    typeof value === 'number'
      ? value
      : typeof value === 'string'
        ? Date.parse(value)
        : value.getTime();
  if (!Number.isFinite(targetMs)) return 'recently';
  const diffSec = Math.max(0, Math.floor((nowMs - targetMs) / 1000));
  if (diffSec < 60) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return `${diffDays}d ago`;
  const diffMonths = Math.floor(diffDays / 30);
  return `${diffMonths}mo ago`;
}

/**
 * Computes a live freshness consensus pill from a spot's check-in history.
 * Uses check-ins within the last 72h when available (majority vote, recency tie-breaker),
 * otherwise falls back cleanly to the most recent check-in.
 */
export function computeCheckinConsensus(
  records: CheckinRecord[],
  nowMs: number = Date.now(),
  recentWindowHours = 72,
): SpotCheckinSummary | null {
  const valid = records
    .filter((r) => isValidCheckinStatus(r.status))
    .map((r) => ({
      status: r.status as CheckinStatus,
      ms: typeof r.createdAt === 'string' ? Date.parse(r.createdAt) : r.createdAt.getTime(),
    }))
    .filter((r) => Number.isFinite(r.ms))
    .sort((a, b) => b.ms - a.ms);

  if (valid.length === 0) return null;

  const windowStartMs = nowMs - recentWindowHours * 60 * 60 * 1000;
  const recent = valid.filter((r) => r.ms >= windowStartMs);
  const pool = recent.length > 0 ? recent : [valid[0]];

  const counts = new Map<CheckinStatus, { count: number; latestMs: number }>();
  for (const item of pool) {
    const existing = counts.get(item.status);
    if (existing) {
      existing.count += 1;
      if (item.ms > existing.latestMs) existing.latestMs = item.ms;
    } else {
      counts.set(item.status, { count: 1, latestMs: item.ms });
    }
  }

  let winner: CheckinStatus = pool[0].status;
  let winnerCount = 0;
  let winnerLatestMs = 0;
  for (const [status, stats] of counts.entries()) {
    if (stats.count > winnerCount || (stats.count === winnerCount && stats.latestMs > winnerLatestMs)) {
      winner = status;
      winnerCount = stats.count;
      winnerLatestMs = stats.latestMs;
    }
  }

  const meta = CHECKIN_STATUS_META[winner];
  const latestIso = new Date(winnerLatestMs).toISOString();
  const relativeTime = formatRelativeTime(winnerLatestMs, nowMs);
  const confirmer =
    winnerCount === 1
      ? 'Confirmed by a student'
      : `Confirmed by ${winnerCount} students`;

  return {
    status: winner,
    label: meta.label,
    tone: meta.tone,
    count: winnerCount,
    recentWindowCount: recent.length,
    latestAt: latestIso,
    relativeTime,
    summaryText: `${meta.label} · ${confirmer} ${relativeTime}`,
  };
}
