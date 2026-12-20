import { useCallback, useEffect, useState } from 'react';
import { Trophy } from 'lucide-react';
import type { RegionAnchor } from '../../types/spot';
import { formatRegionLabel } from '../../utils/location';
import type { LeaderboardEntry } from '../../utils/leaderboard';
import { TopSpottersPodium } from '../leaderboard/TopSpottersPodium';
import { SpotterAvatar } from '../shared/SpotterAvatar';
import { SpotterBadges } from '../shared/SpotterBadges';

interface LeaderboardViewProps {
  regions: RegionAnchor[];
  defaultScopeSlug?: string;
  refreshKey?: number;
  onSubmitSpot: () => void;
}

export function LeaderboardView({
  regions,
  defaultScopeSlug = 'all',
  refreshKey = 0,
  onSubmitSpot,
}: LeaderboardViewProps) {
  const [scope, setScope] = useState<string>(defaultScopeSlug);
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadLeaderboard = useCallback(async (regionSlug: string, isCancelled?: () => boolean) => {
    setLoading(true);
    setError(null);
    try {
      const query =
        regionSlug && regionSlug !== 'all'
          ? `?region=${encodeURIComponent(regionSlug)}&limit=10`
          : '?limit=10';
      const response = await fetch(`/api/leaderboard${query}`, { cache: 'no-store' });
      if (!response.ok) {
        throw new Error('Could not load leaderboard.');
      }
      const data = (await response.json()) as { items: LeaderboardEntry[] };
      if (!isCancelled?.()) {
        setEntries(Array.isArray(data.items) ? data.items : []);
      }
    } catch {
      if (!isCancelled?.()) {
        setError('Could not load Top Spotters right now. Please try again.');
      }
    } finally {
      if (!isCancelled?.()) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void loadLeaderboard(scope, () => cancelled);
    return () => {
      cancelled = true;
    };
  }, [scope, refreshKey, loadLeaderboard]);

  const runnerUps = entries.filter((entry) => entry.rank >= 4 && entry.rank <= 10);

  return (
    <div className="mx-auto max-w-6xl px-4 pb-24 pt-8 sm:px-6 lg:px-8 lg:pb-16 lg:pt-12">
      {/* Header & Region Filter */}
      <section className="flex flex-col justify-between gap-6 border-b border-[#23282E] pb-8 md:flex-row md:items-end">
        <div>
          <p className="inline-flex items-center gap-2 text-xs font-semibold text-[#B8FF2C]">
            <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Community Leaderboard</span>
          </p>
          <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-[#F3F5F7] sm:text-4xl lg:text-5xl">
            Top Spotters
          </h1>
          <p className="mt-3 max-w-[56ch] text-sm leading-relaxed text-[#A8B1BC] dark-copy">
            Students putting real hidden gems on the map. Rankings update live from published
            submissions (3 pts each) and visit notes (1 pt each)—no email addresses are ever shown.
          </p>
        </div>

        <button
          type="button"
          onClick={onSubmitSpot}
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-lg bg-[#B8FF2C] px-5 py-2.5 text-sm font-semibold text-[#0B0D0E] hover:bg-[#C9FF59] whitespace-nowrap cursor-pointer self-start md:self-auto"
        >
          Submit a Spot
        </button>
      </section>

      {/* Interactive Region Scope Switcher */}
      <div
        role="group"
        aria-label="Filter leaderboard by region"
        className="mt-6 flex items-center gap-2 overflow-x-auto pb-1"
      >
        <button
          type="button"
          aria-pressed={scope === 'all'}
          onClick={() => setScope('all')}
          className={`min-h-[40px] shrink-0 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
            scope === 'all'
              ? 'bg-[#B8FF2C] text-[#0B0D0E]'
              : 'border border-[#23282E] bg-[#15181B] text-[#A8B1BC] hover:text-[#F3F5F7]'
          }`}
        >
          All Cities
        </button>
        {regions.map((region) => {
          const active = scope === region.slug;
          return (
            <button
              key={region.id}
              type="button"
              aria-pressed={active}
              onClick={() => setScope(region.slug)}
              className={`min-h-[40px] shrink-0 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-[#B8FF2C] text-[#0B0D0E]'
                  : 'border border-[#23282E] bg-[#15181B] text-[#A8B1BC] hover:text-[#F3F5F7]'
              }`}
            >
              {formatRegionLabel(region)}
            </button>
          );
        })}
      </div>

      {error && (
        <div
          role="alert"
          className="mt-6 rounded-xl border border-[#FF5E3A]/40 bg-[#FF5E3A]/10 px-4 py-3 text-sm text-[#FF5E3A]"
        >
          {error}
        </div>
      )}

      {/* Podium */}
      <section className="mt-8" aria-label="Top 3 spotters podium">
        {loading ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3 md:gap-5">
            {[1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="h-[260px] animate-pulse rounded-2xl border border-[#23282E] bg-[#15181B]"
              />
            ))}
          </div>
        ) : (
          <TopSpottersPodium entries={entries} onSubmitSpot={onSubmitSpot} />
        )}
      </section>

      {/* Ranks #4–#10 */}
      {!loading && runnerUps.length > 0 && (
        <section className="mt-10" aria-label="Ranks 4 through 10">
          <h2 className="mb-4 font-display text-lg font-semibold text-[#F3F5F7]">
            Rising Explorers
          </h2>
          <div className="space-y-2.5">
            {runnerUps.map((entry) => (
              <div
                key={entry.id}
                className="flex min-w-0 items-center justify-between gap-4 rounded-xl border border-[#23282E] bg-[#15181B] px-4 py-3.5"
              >
                <div className="flex min-w-0 items-center gap-3.5">
                  <span className="w-7 shrink-0 font-mono-tabular text-sm font-bold text-[#848E9A]">
                    #{entry.rank}
                  </span>
                  <SpotterAvatar
                    avatarId={entry.avatar_id}
                    fallbackSeed={entry.id}
                    size={42}
                    rounded="xl"
                    alt={entry.display_name}
                  />
                  <div className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-[#F3F5F7]">
                      {entry.display_name}
                    </span>
                    <SpotterBadges badges={entry.badges} className="mt-1" />
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-4 text-xs font-mono-tabular">
                  <span className="hidden text-[#A8B1BC] sm:inline">
                    {entry.approved_submissions}{' '}
                    {entry.approved_submissions === 1 ? 'sub' : 'subs'}
                    <span aria-hidden="true" className="mx-1.5 text-[#515A66]">
                      ·
                    </span>
                    {entry.reviews_count}{' '}
                    {entry.reviews_count === 1 ? 'rev' : 'revs'}
                  </span>
                  <span className="font-bold text-[#F3F5F7]">{entry.total_score} pts</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
