import { Award, Crown, Plus } from 'lucide-react';
import type { LeaderboardEntry } from '../../utils/leaderboard';
import { SpotterAvatar } from '../shared/SpotterAvatar';
import { SpotterBadges } from '../shared/SpotterBadges';

interface TopSpottersPodiumProps {
  entries: LeaderboardEntry[];
  onSubmitSpot: () => void;
}

interface PodiumSlotConfig {
  rank: 1 | 2 | 3;
  orderClass: string;
  cardClass: string;
  rankColor: string;
  avatarSize: number;
  avatarBorderClass: string;
  emptyLabel: string;
}

const PODIUM_SLOTS: PodiumSlotConfig[] = [
  {
    rank: 2,
    orderClass: 'order-2 md:order-1',
    cardClass:
      'border-[#848E9A]/50 bg-[#15181B] md:mt-6',
    rankColor: 'text-[#D4DAE2]',
    avatarSize: 68,
    avatarBorderClass: 'border-[#D4DAE2]/60',
    emptyLabel: 'Claim #2',
  },
  {
    rank: 1,
    orderClass: 'order-1 md:order-2',
    cardClass:
      'border-[#B8FF2C] bg-[#15181B] shadow-[0_0_32px_rgba(184,255,44,0.14)] md:py-8',
    rankColor: 'text-[#B8FF2C]',
    avatarSize: 88,
    avatarBorderClass: 'border-[#B8FF2C]',
    emptyLabel: 'Claim #1',
  },
  {
    rank: 3,
    orderClass: 'order-3 md:order-3',
    cardClass:
      'border-[#FF5E3A]/60 bg-[#15181B] md:mt-6',
    rankColor: 'text-[#FF5E3A]',
    avatarSize: 68,
    avatarBorderClass: 'border-[#FF5E3A]/70',
    emptyLabel: 'Claim #3',
  },
];

function pluralize(count: number, singular: string, plural: string): string {
  return count === 1 ? singular : plural;
}

export function TopSpottersPodium({ entries, onSubmitSpot }: TopSpottersPodiumProps) {
  const byRank = new Map(entries.map((entry) => [entry.rank, entry]));

  return (
    <div className="grid grid-cols-1 items-end gap-4 md:grid-cols-3 md:gap-5">
      {PODIUM_SLOTS.map((slot) => {
        const entry = byRank.get(slot.rank);
        const isFirst = slot.rank === 1;

        return (
          <article
            key={slot.rank}
            className={`relative flex min-w-0 flex-col items-center rounded-2xl border px-5 py-6 text-center transition-colors ${slot.orderClass} ${slot.cardClass}`}
          >
            <div className={`mb-3 inline-flex items-center gap-1.5 text-xs font-semibold ${slot.rankColor}`}>
              {isFirst ? (
                <Crown className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Award className="h-4 w-4" aria-hidden="true" />
              )}
              <span className="font-mono-tabular">#{slot.rank}</span>
            </div>

            {entry ? (
              <>
                <SpotterAvatar
                  avatarId={entry.avatar_id}
                  fallbackSeed={entry.id}
                  size={slot.avatarSize}
                  rounded="2xl"
                  alt={entry.display_name}
                  className={`border-2 ${slot.avatarBorderClass}`}
                />
                <h3
                  className={`mt-4 max-w-full truncate font-display font-bold text-[#F3F5F7] ${
                    isFirst ? 'text-2xl' : 'text-lg'
                  }`}
                >
                  {entry.display_name}
                </h3>
                <p className="mt-1.5 text-xs text-[#A8B1BC] font-mono-tabular">
                  {entry.approved_submissions}{' '}
                  {pluralize(entry.approved_submissions, 'Submission', 'Submissions')}
                  <span aria-hidden="true" className="mx-1.5 text-[#515A66]">
                    ·
                  </span>
                  {entry.reviews_count}{' '}
                  {pluralize(entry.reviews_count, 'Review', 'Reviews')}
                </p>
                <p className={`mt-3 font-mono-tabular font-bold ${isFirst ? 'text-xl text-[#B8FF2C]' : 'text-base text-[#D4DAE2]'}`}>
                  {entry.total_score} pts
                </p>
                <SpotterBadges badges={entry.badges} align="center" className="mt-3" />
              </>
            ) : (
              <>
                <div
                  className="flex items-center justify-center rounded-full border border-dashed border-[#323942] bg-[#0B0D0E] text-[#64707D]"
                  style={{ width: slot.avatarSize, height: slot.avatarSize }}
                  aria-hidden="true"
                >
                  <Plus className="h-6 w-6" />
                </div>
                <h3 className={`mt-4 font-display font-bold text-[#D4DAE2] ${isFirst ? 'text-xl' : 'text-base'}`}>
                  {slot.emptyLabel}
                </h3>
                <p className="mt-1.5 text-xs text-[#848E9A]">
                  Submit a spot or drop a review note to take this slot.
                </p>
                <button
                  type="button"
                  onClick={onSubmitSpot}
                  className={`mt-4 min-h-[40px] rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    isFirst
                      ? 'bg-[#B8FF2C] text-[#0B0D0E] hover:bg-[#C9FF59]'
                      : 'border border-[#23282E] bg-[#0B0D0E] text-[#F3F5F7] hover:border-[#B8FF2C]/60'
                  }`}
                >
                  Submit a Spot
                </button>
              </>
            )}
          </article>
        );
      })}
    </div>
  );
}
