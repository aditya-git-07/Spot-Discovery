import { useState } from 'react';
import { LogOut, ShieldCheck, UserPen } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import type { Spot, SpotWithDistance } from '../../types/spot';
import { SpotCard } from '../discovery/SpotCard';
import { SpotterAvatar } from '../shared/SpotterAvatar';
import { SpotterBadges } from '../shared/SpotterBadges';

interface SavedProfileViewProps {
  savedSpots: SpotWithDistance[];
  submittedSpots: Spot[];
  totalReviewCount: number;
  anchorLabel: string;
  onToggleSave: (spotId: string) => void;
  onOpenSpot: (slug: string) => void;
  onGoDiscover: () => void;
  onGoSubmit: () => void;
  onGoAdmin: () => void;
  onOpenEditProfile: () => void;
  onSignOut: () => void | Promise<void>;
}

const PUBLISH_LABELS: Record<Spot['publishStatus'], { label: string; color: string }> = {
  pending: { label: 'Pending review', color: 'text-[#FF5E3A]' },
  published: { label: 'Published', color: 'text-[#B8FF2C]' },
  rejected: { label: 'Needs edits / rejected', color: 'text-[#FF5E3A]' },
  closed: { label: 'Marked closed', color: 'text-[#848E9A]' },
  archived: { label: 'Archived', color: 'text-[#848E9A]' },
};

export function SavedProfileView({
  savedSpots,
  submittedSpots,
  totalReviewCount,
  anchorLabel,
  onToggleSave,
  onOpenSpot,
  onGoDiscover,
  onGoSubmit,
  onGoAdmin,
  onOpenEditProfile,
  onSignOut,
}: SavedProfileViewProps) {
  const { profile, checkinCount, badges, loadingAuth, signIn, authError } = useAuth();
  const [tab, setTab] = useState<'saved' | 'submitted'>('saved');
  const [busyAuth, setBusyAuth] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const isModerator = profile?.role === 'moderator' || profile?.role === 'admin';

  async function handleSignIn() {
    setBusyAuth(true);
    try {
      await signIn();
    } finally {
      setBusyAuth(false);
    }
  }

  async function handleLogOut() {
    setSigningOut(true);
    try {
      await onSignOut();
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <div className="mx-auto max-w-7xl px-4 pb-12 pt-8 sm:px-6 lg:px-8 lg:pb-16">
      {/* Profile header strip */}
      <section className="flex flex-col justify-between gap-6 border-b border-[#23282E] pb-8 md:flex-row md:items-end">
        <div>
          {profile ? (
            <>
              <div className="flex items-center gap-4">
                <SpotterAvatar
                  avatarId={profile.avatarId}
                  fallbackSeed={String(profile.id)}
                  size={68}
                  rounded="2xl"
                  alt={profile.displayName}
                  className="border-2 border-[#B8FF2C]/50"
                />
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[#B8FF2C]">
                    @{profile.handle} · {profile.role}
                    {profile.isCampusVerified ? ' · SRM verified' : ''}
                  </p>
                  <h1 className="mt-1 truncate font-display text-3xl font-bold text-[#F3F5F7] sm:text-4xl">
                    {profile.displayName}
                  </h1>
                  <SpotterBadges badges={badges} size="sm" className="mt-2" />
                </div>
              </div>
              <p className="mt-3 max-w-[54ch] text-sm text-[#A8B1BC] dark-copy">
                {profile.email} · Saved spots, visit notes, and submissions sync across devices.
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onOpenEditProfile}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[#B8FF2C]/50 bg-[#B8FF2C]/10 px-4 py-2 text-xs font-semibold text-[#B8FF2C] hover:bg-[#B8FF2C]/20 cursor-pointer"
                >
                  <UserPen className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Edit Profile &amp; Avatar</span>
                </button>
                {isModerator && (
                  <button
                    type="button"
                    onClick={onGoAdmin}
                    className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#B8FF2C] px-4 py-2 text-xs font-semibold text-[#0B0D0E] hover:bg-[#C9FF59] cursor-pointer"
                  >
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                    <span>Open Moderation Queue</span>
                  </button>
                )}
              </div>
            </>
          ) : (
            <>
              <p className="text-xs font-medium text-[#B8FF2C]">Explorer Notebook</p>
              <h1 className="mt-1 font-display text-3xl font-bold text-[#F3F5F7] sm:text-4xl">
                Save spots for later
              </h1>
              <p className="mt-2 max-w-[54ch] text-sm text-[#A8B1BC] dark-copy">
                Browsing and Google Maps directions stay open without an account. Sign in with
                Google to bookmark spots, post visit notes, or submit new hidden gems.
              </p>
              {authError && (
                <p role="alert" className="mt-3 text-xs font-medium text-[#FF5E3A]">
                  {authError}
                </p>
              )}
              <button
                type="button"
                disabled={busyAuth || loadingAuth}
                onClick={() => void handleSignIn()}
                className="mt-5 inline-flex min-h-[44px] items-center rounded-lg bg-[#B8FF2C] px-5 py-2.5 text-sm font-semibold text-[#0B0D0E] hover:bg-[#C9FF59] disabled:opacity-60 cursor-pointer"
              >
                {busyAuth ? 'Opening Google Sign-In...' : 'Continue with Google'}
              </button>
            </>
          )}
        </div>

        <dl className="flex flex-wrap gap-6 text-sm">
          <div>
            <dt className="text-xs text-[#848E9A]">Saved</dt>
            <dd className="font-mono-tabular text-2xl font-bold text-[#F3F5F7]">
              {profile ? savedSpots.length : 0}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[#848E9A]">Submitted</dt>
            <dd className="font-mono-tabular text-2xl font-bold text-[#F3F5F7]">
              {profile ? submittedSpots.length : 0}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[#848E9A]">Notes</dt>
            <dd className="font-mono-tabular text-2xl font-bold text-[#F3F5F7]">
              {profile ? totalReviewCount : 0}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[#848E9A]">Check-ins</dt>
            <dd className="font-mono-tabular text-2xl font-bold text-[#F3F5F7]">
              {profile ? checkinCount : 0}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[#848E9A]">Home Anchor</dt>
            <dd className="text-base font-semibold text-[#B8FF2C] pt-1">{anchorLabel}</dd>
          </div>
        </dl>
      </section>

      {profile && (
        <>
          {/* Segmented tab control */}
          <div className="mt-6 flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTab('saved')}
              className={`min-h-[40px] rounded-lg px-4 py-2 text-sm font-medium transition-colors cursor-pointer ${
                tab === 'saved'
                  ? 'bg-[#B8FF2C] text-[#0B0D0E]'
                  : 'border border-[#23282E] bg-[#15181B] text-[#A8B1BC] hover:text-[#F3F5F7]'
              }`}
            >
              Saved Spots ({savedSpots.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('submitted')}
              className={`min-h-[40px] rounded-lg px-4 py-2 text-sm font-medium transition-colors cursor-pointer ${
                tab === 'submitted'
                  ? 'bg-[#B8FF2C] text-[#0B0D0E]'
                  : 'border border-[#23282E] bg-[#15181B] text-[#A8B1BC] hover:text-[#F3F5F7]'
              }`}
            >
              My Submissions ({submittedSpots.length})
            </button>
          </div>

          {/* Tab Content */}
          <section className="mt-8">
            {tab === 'saved' ? (
              savedSpots.length === 0 ? (
                <div className="rounded-2xl border border-[#23282E] bg-[#15181B] px-6 py-14 text-center">
                  <p className="font-display text-xl font-semibold text-[#F3F5F7]">
                    No saved spots yet.
                  </p>
                  <p className="mt-2 text-sm text-[#A8B1BC]">
                    Bookmark viewpoints, cafes, and weekend escapes to keep your shortlist handy.
                  </p>
                  <button
                    type="button"
                    onClick={onGoDiscover}
                    className="mt-6 min-h-[44px] rounded-lg bg-[#B8FF2C] px-5 py-2.5 text-sm font-semibold text-[#0B0D0E] cursor-pointer"
                  >
                    Browse Discovery Feed
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
                  {savedSpots.map((spot) => (
                    <SpotCard
                      key={spot.id}
                      spot={spot}
                      isSaved
                      onToggleSave={onToggleSave}
                      onOpen={onOpenSpot}
                    />
                  ))}
                </div>
              )
            ) : submittedSpots.length === 0 ? (
              <div className="rounded-2xl border border-[#23282E] bg-[#15181B] px-6 py-14 text-center">
                <p className="font-display text-xl font-semibold text-[#F3F5F7]">
                  No spots submitted yet.
                </p>
                <p className="mt-2 text-sm text-[#A8B1BC]">
                  Know a quiet sunset spot or affordable cafe near campus? Share it for review.
                </p>
                <button
                  type="button"
                  onClick={onGoSubmit}
                  className="mt-6 min-h-[44px] rounded-lg bg-[#B8FF2C] px-5 py-2.5 text-sm font-semibold text-[#0B0D0E] cursor-pointer"
                >
                  Submit a Spot
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {submittedSpots.map((spot) => {
                  const statusMeta = PUBLISH_LABELS[spot.publishStatus];
                  return (
                    <article
                      key={spot.id}
                      className="flex flex-col justify-between gap-4 rounded-xl border border-[#23282E] bg-[#15181B] p-5 sm:flex-row sm:items-center"
                    >
                      <div>
                        <p className="text-base font-semibold text-[#F3F5F7]">{spot.name}</p>
                        <p className="mt-1 text-sm text-[#A8B1BC]">{spot.summary}</p>
                        <p className="mt-2 text-xs text-[#848E9A] font-mono-tabular">
                          {spot.locality} · Verification: {spot.verificationStatus.replace('_', ' ')}
                        </p>
                      </div>
                      <span
                        className={`self-start text-xs font-medium whitespace-nowrap sm:self-center ${statusMeta.color}`}
                      >
                        {statusMeta.label}
                      </span>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* Bottom Log Out action */}
          <section className="mt-12 flex flex-col items-start justify-between gap-4 border-t border-[#23282E] pt-8 sm:flex-row sm:items-center">
            <div>
              <p className="text-sm font-medium text-[#F3F5F7]">Signed in as {profile.email}</p>
              <p className="mt-0.5 text-xs text-[#848E9A]">
                Logging out clears your session on this device. Browsing spots stays open.
              </p>
            </div>
            <button
              type="button"
              disabled={signingOut}
              onClick={() => void handleLogOut()}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[#FF5E3A]/45 bg-[#FF5E3A]/10 px-5 py-2.5 text-sm font-semibold text-[#FF5E3A] transition-colors hover:border-[#FF5E3A] hover:bg-[#FF5E3A]/20 hover:text-[#FF7757] disabled:opacity-60 sm:w-auto cursor-pointer"
            >
              <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{signingOut ? 'Logging out...' : 'Log Out'}</span>
            </button>
          </section>
        </>
      )}
    </div>
  );
}
