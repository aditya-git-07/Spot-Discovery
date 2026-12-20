import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, Pencil, RotateCcw, ShieldCheck, Upload, X } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { authFetch } from '../../lib/firebase';
import { BUDGET_LABELS, type GuestTipType, type Spot, type SpotCategory } from '../../types/spot';
import { formatCoordinates } from '../../utils/geo';
import { compressImageToWebP, formatBytes } from '../../utils/imageCompress';
import { GUEST_TIP_META } from '../../utils/survival';
import { EditSpotModal } from '../admin/EditSpotModal';
import { SpotImage } from '../shared/SpotImage';

interface ModerationSpotItem extends Spot {
  submittedByEmail: string | null;
  submittedByHandle: string | null;
  possibleDuplicateOf?: {
    id: string;
    name: string;
    slug: string;
    reason: 'distance' | 'name' | 'both';
    distanceMeters: number;
  } | null;
}

interface ModerationReportItem {
  id: number;
  targetType: string;
  targetId: string;
  targetLabel: string;
  reason: string;
  details: string | null;
  status: string;
  reportedByEmail: string | null;
  createdAt: string;
}

interface ModerationGuestTipItem {
  id: number;
  spotId: string;
  spotName: string;
  spotSlug: string;
  tipType: GuestTipType;
  note: string | null;
  status: string;
  createdAt: string;
}

interface AuditLogItem {
  id: number;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  notes: string | null;
  createdAt: string;
}

interface AdminModerationViewProps {
  categories: SpotCategory[];
  onBack: () => void;
  onCatalogChanged: () => Promise<void>;
}

const REASON_LABELS: Record<string, string> = {
  closed: 'Closed / restricted',
  wrong_location: 'Wrong pin',
  unsafe_trespassing: 'Unsafe / trespassing',
  fake_spam: 'Spam / promo',
  inappropriate: 'Incorrect info',
};

export function AdminModerationView({
  categories,
  onBack,
  onCatalogChanged,
}: AdminModerationViewProps) {
  const { profile, firebaseUser, loadingAuth, openAuthPrompt, refreshMe } = useAuth();
  const refreshedRoleRef = useRef(false);
  const [tab, setTab] = useState<
    'published' | 'archived' | 'spots' | 'reports' | 'tips' | 'logs'
  >('published');
  const [pendingSpots, setPendingSpots] = useState<ModerationSpotItem[]>([]);
  const [publishedSpots, setPublishedSpots] = useState<Spot[]>([]);
  const [archivedSpots, setArchivedSpots] = useState<Spot[]>([]);
  const [openReports, setOpenReports] = useState<ModerationReportItem[]>([]);
  const [openGuestTips, setOpenGuestTips] = useState<ModerationGuestTipItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusNoteBySpot, setStatusNoteBySpot] = useState<Record<string, string>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [notesByKey, setNotesByKey] = useState<Record<string, string>>({});
  const [editingSpot, setEditingSpot] = useState<Spot | null>(null);
  const [toast, setToast] = useState<{ message: string; tone: 'lime' | 'coral' } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string, tone: 'lime' | 'coral' = 'lime') => {
    setToast({ message, tone });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 4000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const isModerator = profile?.role === 'moderator' || profile?.role === 'admin';

  useEffect(() => {
    if (!loadingAuth && firebaseUser && !refreshedRoleRef.current) {
      refreshedRoleRef.current = true;
      void refreshMe();
    }
  }, [loadingAuth, firebaseUser, refreshMe]);

  const loadQueue = useCallback(async () => {
    if (!isModerator) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const response = await authFetch('/api/admin/queue');
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? 'Could not load moderation queue.');
      }
      const data = (await response.json()) as {
        pendingSpots: ModerationSpotItem[];
        publishedSpots?: Spot[];
        archivedSpots?: Spot[];
        openReports: ModerationReportItem[];
        openGuestTips?: ModerationGuestTipItem[];
        recentAuditLogs: AuditLogItem[];
      };
      setPendingSpots(data.pendingSpots);
      setPublishedSpots(data.publishedSpots ?? []);
      setArchivedSpots(data.archivedSpots ?? []);
      setOpenReports(data.openReports);
      setOpenGuestTips(data.openGuestTips ?? []);
      setAuditLogs(data.recentAuditLogs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load moderation queue.');
    } finally {
      setLoading(false);
    }
  }, [isModerator]);

  useEffect(() => {
    if (!loadingAuth) {
      void loadQueue();
    }
  }, [loadingAuth, loadQueue]);

  async function handleModerateSpot(
    spotId: string,
    decision: 'approve' | 'verify_scout' | 'unverify_scout' | 'reject' | 'mark_closed',
  ) {
    const key = `spot-${spotId}`;
    setBusyKey(key);
    setError(null);
    try {
      const response = await authFetch(`/api/admin/spots/${encodeURIComponent(spotId)}/moderate`, {
        method: 'POST',
        body: JSON.stringify({
          decision,
          notes: notesByKey[key]?.trim() || undefined,
        }),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? 'Action failed.');
      }
      await Promise.all([loadQueue(), onCatalogChanged()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update spot status.');
    } finally {
      setBusyKey(null);
    }
  }

  async function handleRestoreSpot(spot: Spot) {
    const key = `restore-${spot.id}`;
    setBusyKey(key);
    setError(null);
    try {
      const response = await authFetch(`/api/admin/spots/${encodeURIComponent(spot.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ publishStatus: 'published' }),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? 'Could not restore spot.');
      }
      showToast(`Restored "${spot.name}" to Discover & Map.`);
      await Promise.all([loadQueue(), onCatalogChanged()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not restore spot.');
    } finally {
      setBusyKey(null);
    }
  }

  async function handleUploadPhotos(spotId: string, files: FileList) {
    const key = `photo-${spotId}`;
    setBusyKey(key);
    setError(null);
    try {
      let uploadedCount = 0;
      let lastRatio = '';
      for (const file of Array.from(files)) {
        const compressed = await compressImageToWebP(file);
        const response = await authFetch(`/api/admin/spots/${encodeURIComponent(spotId)}/photos`, {
          method: 'POST',
          body: JSON.stringify({
            dataUrl: compressed.dataUrl,
            width: compressed.width,
            height: compressed.height,
          }),
        });
        if (!response.ok) {
          const body = (await response.json().catch(() => null)) as { error?: string } | null;
          throw new Error(body?.error ?? 'Could not upload photo.');
        }
        uploadedCount += 1;
        lastRatio = `${formatBytes(compressed.originalBytes)} → ${formatBytes(compressed.compressedBytes)}`;
      }
      setStatusNoteBySpot((prev) => ({
        ...prev,
        [spotId]: `Added ${uploadedCount} ${uploadedCount === 1 ? 'photo' : 'photos'} (${lastRatio})`,
      }));
      await Promise.all([loadQueue(), onCatalogChanged()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not upload photo.');
    } finally {
      setBusyKey(null);
    }
  }

  async function handleResolveReport(reportId: number, decision: 'resolved' | 'dismissed') {
    const key = `report-${reportId}`;
    setBusyKey(key);
    setError(null);
    try {
      const response = await authFetch(`/api/admin/reports/${reportId}/resolve`, {
        method: 'POST',
        body: JSON.stringify({
          decision,
          notes: notesByKey[key]?.trim() || undefined,
        }),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? 'Could not resolve report.');
      }
      await loadQueue();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update report.');
    } finally {
      setBusyKey(null);
    }
  }

  async function handleResolveGuestTip(tipId: number, decision: 'resolved' | 'dismissed') {
    const key = `tip-${tipId}`;
    setBusyKey(key);
    setError(null);
    try {
      const response = await authFetch(`/api/admin/guest-tips/${tipId}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? 'Could not update guest tip.');
      }
      showToast(decision === 'resolved' ? 'Guest tip marked resolved.' : 'Guest tip dismissed.');
      await loadQueue();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update guest tip.');
    } finally {
      setBusyKey(null);
    }
  }

  if (loadingAuth) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-16 text-sm text-[#A8B1BC] sm:px-6">
        Checking access...
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center sm:px-6">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#15181B] border border-[#23282E] text-[#A8B1BC]">
          <ShieldCheck className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="mt-5 font-display text-3xl font-bold text-[#F3F5F7]">
          Moderation Queue
        </h1>
        <p className="mt-2 text-sm text-[#A8B1BC]">
          Sign in with an authorized moderator or admin account to review pending spots and reports.
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={() => openAuthPrompt('Sign in with your moderator account to open the queue.')}
            className="min-h-[44px] rounded-lg bg-[#B8FF2C] px-5 py-2.5 text-sm font-semibold text-[#0B0D0E] cursor-pointer"
          >
            Sign in with Google
          </button>
          <button
            type="button"
            onClick={onBack}
            className="min-h-[44px] rounded-lg border border-[#323942] px-5 py-2.5 text-sm font-medium text-[#F3F5F7] cursor-pointer"
          >
            Back to Saved
          </button>
        </div>
      </div>
    );
  }

  if (!isModerator) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center sm:px-6">
        <h1 className="font-display text-3xl font-bold text-[#F3F5F7]">Moderator Access Required</h1>
        <p className="mt-2 text-sm text-[#A8B1BC]">
          Your account ({profile.email}) has role <span className="text-[#F3F5F7] font-medium">{profile.role}</span>.
          Only campus moderators and admins can approve submissions or resolve reports.
        </p>
        <button
          type="button"
          onClick={onBack}
          className="mt-7 min-h-[44px] rounded-lg border border-[#323942] px-5 py-2.5 text-sm font-medium text-[#F3F5F7] cursor-pointer"
        >
          Back to Saved
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 pb-24 pt-8 sm:px-6 lg:px-8 lg:pb-16">
      <button
        type="button"
        onClick={onBack}
        className="mb-5 inline-flex min-h-[38px] items-center gap-2 text-sm font-medium text-[#A8B1BC] hover:text-[#F3F5F7] cursor-pointer"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        <span>Back to Profile</span>
      </button>

      <div className="flex flex-col justify-between gap-4 border-b border-[#23282E] pb-6 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-medium text-[#B8FF2C]">Moderator Queue · {profile.role}</p>
          <h1 className="mt-1 font-display text-3xl font-bold text-[#F3F5F7] sm:text-4xl">
            Approval &amp; Safety Queue
          </h1>
          <p className="mt-2 text-sm text-[#A8B1BC]">
            Every approval, rejection, scout verification, and report action is recorded in the audit log.
          </p>
        </div>

        <dl className="flex flex-wrap gap-6 text-sm">
          <div>
            <dt className="text-xs text-[#848E9A]">Published</dt>
            <dd className="font-mono-tabular text-2xl font-bold text-[#B8FF2C]">
              {publishedSpots.length}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[#848E9A]">Pending</dt>
            <dd className="font-mono-tabular text-2xl font-bold text-[#FF5E3A]">
              {pendingSpots.length}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[#848E9A]">Open Reports</dt>
            <dd className="font-mono-tabular text-2xl font-bold text-[#F3F5F7]">
              {openReports.length}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[#848E9A]">Guest Tips</dt>
            <dd className="font-mono-tabular text-2xl font-bold text-[#FBBF24]">
              {openGuestTips.length}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[#848E9A]">Audit Entries</dt>
            <dd className="font-mono-tabular text-2xl font-bold text-[#A8B1BC]">
              {auditLogs.length}
            </dd>
          </div>
        </dl>
      </div>

      <div className="mt-6 flex flex-wrap gap-2">
        {[
          { key: 'published' as const, label: `Published Spots (${publishedSpots.length})` },
          { key: 'archived' as const, label: `Archived (${archivedSpots.length})` },
          { key: 'spots' as const, label: `Pending Spots (${pendingSpots.length})` },
          { key: 'reports' as const, label: `Open Reports (${openReports.length})` },
          { key: 'tips' as const, label: `Guest Tips (${openGuestTips.length})` },
          { key: 'logs' as const, label: `Audit Log (${auditLogs.length})` },
        ].map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key)}
            className={`min-h-[40px] rounded-lg px-4 py-2 text-sm font-medium transition-colors cursor-pointer ${
              tab === item.key
                ? 'bg-[#B8FF2C] text-[#0B0D0E]'
                : 'border border-[#23282E] bg-[#15181B] text-[#A8B1BC] hover:text-[#F3F5F7]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {error && (
        <p
          role="alert"
          className="mt-6 rounded-xl border border-[#FF5E3A]/40 bg-[#FF5E3A]/10 px-4 py-3 text-sm text-[#FF5E3A]"
        >
          {error}
        </p>
      )}

      {loading ? (
        <div className="mt-8 space-y-4">
          {[1, 2].map((n) => (
            <div
              key={n}
              className="h-32 rounded-2xl border border-[#23282E] bg-[#15181B] animate-pulse"
            />
          ))}
        </div>
      ) : tab === 'published' ? (
        <section className="mt-8 space-y-4">
          {publishedSpots.length === 0 ? (
            <div className="rounded-2xl border border-[#23282E] bg-[#15181B] px-6 py-14 text-center">
              <p className="font-display text-xl font-semibold text-[#F3F5F7]">
                No published spots yet.
              </p>
              <p className="mt-2 text-sm text-[#A8B1BC]">
                Approve a pending submission to manage its photos and TAR status here.
              </p>
            </div>
          ) : (
            publishedSpots.map((spot) => {
              const isVerified = spot.verificationStatus === 'scout_verified';
              const isUploading = busyKey === `photo-${spot.id}`;
              const isToggling = busyKey === `spot-${spot.id}`;
              return (
                <article
                  key={spot.id}
                  className="flex flex-col gap-4 rounded-2xl border border-[#23282E] bg-[#15181B] p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
                >
                  <div className="flex min-w-0 items-center gap-4">
                    <div className="h-20 w-24 shrink-0 overflow-hidden rounded-xl border border-[#23282E] bg-[#0B0D0E]">
                      <SpotImage
                        key={spot.photos[0]?.url ?? 'empty'}
                        src={spot.photos[0]?.url}
                        alt={spot.name}
                        title={spot.name}
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="min-w-0">
                      <h2 className="truncate font-display text-lg font-semibold text-[#F3F5F7]">
                        {spot.name}
                      </h2>
                      <p className="mt-0.5 truncate text-xs text-[#A8B1BC]">
                        {spot.locality} · {BUDGET_LABELS[spot.budgetTier]}
                      </p>
                      <p className="mt-1 text-xs text-[#848E9A] font-mono-tabular">
                        {formatCoordinates(spot.lat, spot.lng)} ·{' '}
                        {spot.photos.length} {spot.photos.length === 1 ? 'photo' : 'photos'}
                        {spot.checkpoints && spot.checkpoints.length > 0 && (
                          <span>
                            {' '}
                            · {spot.checkpoints.length}{' '}
                            {spot.checkpoints.length === 1 ? 'step' : 'steps'}
                          </span>
                        )}
                        {spot.googleRating !== null && spot.googleRating !== undefined && (
                          <span>
                            {' '}
                            · ★ {spot.googleRating.toFixed(1)}
                            {spot.googleReviewCount !== null && spot.googleReviewCount !== undefined
                              ? ` (${spot.googleReviewCount.toLocaleString()})`
                              : ''}
                          </span>
                        )}
                        {isVerified ? (
                          <span className="ml-2 font-sans font-semibold text-[#B8FF2C]">
                            TAR Verified ✓
                          </span>
                        ) : (
                          <span className="ml-2 font-sans text-[#848E9A]">Unverified</span>
                        )}
                      </p>
                      {statusNoteBySpot[spot.id] && (
                        <p className="mt-1 text-xs font-medium text-[#B8FF2C]">
                          {statusNoteBySpot[spot.id]}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setEditingSpot(spot)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#323942] bg-[#0B0D0E] px-3.5 text-xs font-semibold text-[#F3F5F7] hover:border-[#B8FF2C]/60 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Pencil className="h-3.5 w-3.5 text-[#A8B1BC]" aria-hidden="true" />
                      <span>Edit</span>
                    </button>

                    <label
                      className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#323942] bg-[#0B0D0E] px-3.5 text-xs font-semibold text-[#F3F5F7] hover:border-[#B8FF2C]/60 transition-colors cursor-pointer whitespace-nowrap ${
                        isUploading ? 'opacity-60 pointer-events-none' : ''
                      }`}
                    >
                      <Upload className="h-3.5 w-3.5 text-[#B8FF2C]" aria-hidden="true" />
                      <span>
                        {isUploading
                          ? 'Uploading...'
                          : spot.photos.length > 0
                            ? 'Add Photos'
                            : 'Upload Photo'}
                      </span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        multiple
                        className="sr-only"
                        disabled={isUploading}
                        onChange={(e) => {
                          if (e.target.files && e.target.files.length > 0) {
                            void handleUploadPhotos(spot.id, e.target.files);
                            e.target.value = '';
                          }
                        }}
                      />
                    </label>

                    <button
                      type="button"
                      disabled={isToggling}
                      aria-pressed={isVerified}
                      title="Toggle Team Approved Recommendation (TAR Verified ✓)"
                      onClick={() =>
                        void handleModerateSpot(
                          spot.id,
                          isVerified ? 'unverify_scout' : 'verify_scout',
                        )
                      }
                      className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap ${
                        isVerified
                          ? 'bg-[#B8FF2C] text-[#0B0D0E] hover:bg-[#C9FF59]'
                          : 'border border-[#B8FF2C]/50 text-[#B8FF2C] hover:bg-[#B8FF2C]/10'
                      }`}
                    >
                      <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{isVerified ? 'TAR Verified ✓' : 'Mark TAR Verified'}</span>
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </section>
      ) : tab === 'archived' ? (
        <section className="mt-8 space-y-4">
          {archivedSpots.length === 0 ? (
            <div className="rounded-2xl border border-[#23282E] bg-[#15181B] px-6 py-14 text-center">
              <p className="font-display text-xl font-semibold text-[#F3F5F7]">
                No archived or hidden spots.
              </p>
              <p className="mt-2 text-sm text-[#A8B1BC]">
                Spots you archive from the Edit Spot modal will appear here so you can restore or
                permanently delete them anytime.
              </p>
            </div>
          ) : (
            archivedSpots.map((spot) => {
              const isRestoring = busyKey === `restore-${spot.id}`;
              return (
                <article
                  key={spot.id}
                  className="flex flex-col gap-4 rounded-2xl border border-[#FF5E3A]/30 bg-[#15181B] p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
                >
                  <div className="flex min-w-0 items-center gap-4">
                    <div className="h-20 w-24 shrink-0 overflow-hidden rounded-xl border border-[#23282E] bg-[#0B0D0E]">
                      <SpotImage
                        key={spot.photos[0]?.url ?? 'empty'}
                        src={spot.photos[0]?.url}
                        alt={spot.name}
                        title={spot.name}
                        className="h-full w-full object-cover opacity-70"
                      />
                    </div>
                    <div className="min-w-0">
                      <h2 className="truncate font-display text-lg font-semibold text-[#F3F5F7]">
                        {spot.name}
                      </h2>
                      <p className="mt-0.5 truncate text-xs text-[#A8B1BC]">
                        {spot.locality} · {BUDGET_LABELS[spot.budgetTier]}
                      </p>
                      <p className="mt-1 text-xs font-medium text-[#FF5E3A]">
                        Hidden from Discover &amp; Map ({spot.publishStatus})
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setEditingSpot(spot)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#323942] bg-[#0B0D0E] px-3.5 text-xs font-semibold text-[#F3F5F7] hover:border-[#B8FF2C]/60 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Pencil className="h-3.5 w-3.5 text-[#A8B1BC]" aria-hidden="true" />
                      <span>Edit / Delete</span>
                    </button>

                    <button
                      type="button"
                      disabled={isRestoring}
                      onClick={() => void handleRestoreSpot(spot)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#B8FF2C] px-3.5 text-xs font-semibold text-[#0B0D0E] hover:bg-[#C9FF59] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{isRestoring ? 'Restoring...' : 'Restore'}</span>
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </section>
      ) : tab === 'spots' ? (
        <section className="mt-8 space-y-4">
          {pendingSpots.length === 0 ? (
            <div className="rounded-2xl border border-[#23282E] bg-[#15181B] px-6 py-14 text-center">
              <p className="font-display text-xl font-semibold text-[#F3F5F7]">
                All caught up.
              </p>
              <p className="mt-2 text-sm text-[#A8B1BC]">
                No community spot submissions are waiting for review right now.
              </p>
            </div>
          ) : (
            pendingSpots.map((spot) => {
              const key = `spot-${spot.id}`;
              const isBusy = busyKey === key;
              return (
                <article
                  key={spot.id}
                  className="grid grid-cols-1 gap-5 rounded-2xl border border-[#23282E] bg-[#15181B] p-5 lg:grid-cols-12"
                >
                  <div className="lg:col-span-3">
                    <div className="aspect-video overflow-hidden rounded-xl bg-[#0B0D0E]">
                      <SpotImage
                        src={spot.photos[0]?.url}
                        alt={spot.name}
                        title={spot.name}
                        className="h-full w-full object-cover"
                      />
                    </div>
                  </div>
                  <div className="flex flex-col justify-between gap-4 lg:col-span-9">
                    <div>
                      <p className="text-xs text-[#848E9A] font-mono-tabular">
                        {spot.locality} · {BUDGET_LABELS[spot.budgetTier]} ·{' '}
                        {formatCoordinates(spot.lat, spot.lng)}
                      </p>
                      <h2 className="mt-1 font-display text-xl font-semibold text-[#F3F5F7]">
                        {spot.name}
                      </h2>
                      {spot.possibleDuplicateOf && (
                        <p className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-[#FF5E3A]/45 bg-[#FF5E3A]/15 px-2.5 py-1 text-xs font-semibold text-[#FF5E3A]">
                          <span>
                            Possible Duplicate of {spot.possibleDuplicateOf.name}
                            {spot.possibleDuplicateOf.distanceMeters >= 0
                              ? ` (${spot.possibleDuplicateOf.distanceMeters} m)`
                              : ''}
                          </span>
                        </p>
                      )}
                      <p className="mt-1.5 text-sm text-[#D4DAE2]">{spot.summary}</p>
                      <p className="mt-2 text-xs leading-relaxed text-[#A8B1BC]">
                        {spot.description}
                      </p>
                      <p className="mt-2 text-xs text-[#848E9A]">
                        Submitted by {spot.submittedByHandle ?? 'Unknown'}
                        {spot.submittedByEmail ? ` (${spot.submittedByEmail})` : ''}
                        {spot.safetyWarning ? ` · Safety note: ${spot.safetyWarning}` : ''}
                      </p>
                    </div>

                    <div className="flex flex-col gap-3 border-t border-[#23282E] pt-4 sm:flex-row sm:items-center">
                      <input
                        type="text"
                        value={notesByKey[key] ?? ''}
                        onChange={(e) =>
                          setNotesByKey((prev) => ({ ...prev, [key]: e.target.value }))
                        }
                        placeholder="Optional review note for audit log..."
                        className="h-10 flex-1 rounded-lg border border-[#23282E] bg-[#0B0D0E] px-3 text-xs text-[#F3F5F7] placeholder:text-[#64707D]"
                      />
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleModerateSpot(spot.id, 'approve')}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#B8FF2C] px-3.5 text-xs font-semibold text-[#0B0D0E] hover:bg-[#C9FF59] disabled:opacity-50 cursor-pointer"
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Approve</span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleModerateSpot(spot.id, 'verify_scout')}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#B8FF2C]/60 px-3.5 text-xs font-semibold text-[#B8FF2C] hover:bg-[#B8FF2C]/10 disabled:opacity-50 cursor-pointer"
                        >
                          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Verify Scout</span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleModerateSpot(spot.id, 'reject')}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#FF5E3A]/50 px-3.5 text-xs font-semibold text-[#FF5E3A] hover:bg-[#FF5E3A]/10 disabled:opacity-50 cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Reject</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </section>
      ) : tab === 'reports' ? (
        <section className="mt-8 space-y-4">
          {openReports.length === 0 ? (
            <div className="rounded-2xl border border-[#23282E] bg-[#15181B] px-6 py-14 text-center">
              <p className="font-display text-xl font-semibold text-[#F3F5F7]">
                No open reports.
              </p>
              <p className="mt-2 text-sm text-[#A8B1BC]">
                Flagged pins, closed spots, and accuracy reports will appear here.
              </p>
            </div>
          ) : (
            openReports.map((report) => {
              const key = `report-${report.id}`;
              const isBusy = busyKey === key;
              return (
                <article
                  key={report.id}
                  className="rounded-2xl border border-[#23282E] bg-[#15181B] p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h2 className="text-base font-semibold text-[#F3F5F7]">
                      {report.targetLabel}
                    </h2>
                    <span className="text-xs font-medium text-[#FF5E3A]">
                      {REASON_LABELS[report.reason] ?? report.reason}
                    </span>
                  </div>
                  {report.details && (
                    <p className="text-sm text-[#D4DAE2]">{report.details}</p>
                  )}
                  <p className="text-xs text-[#848E9A] font-mono-tabular">
                    Reported by {report.reportedByEmail ?? 'member'} ·{' '}
                    {new Date(report.createdAt).toLocaleString()}
                  </p>
                  <div className="flex flex-col gap-3 border-t border-[#23282E] pt-3 sm:flex-row sm:items-center">
                    <input
                      type="text"
                      value={notesByKey[key] ?? ''}
                      onChange={(e) =>
                        setNotesByKey((prev) => ({ ...prev, [key]: e.target.value }))
                      }
                      placeholder="Resolution note..."
                      className="h-10 flex-1 rounded-lg border border-[#23282E] bg-[#0B0D0E] px-3 text-xs text-[#F3F5F7] placeholder:text-[#64707D]"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleResolveReport(report.id, 'resolved')}
                        className="min-h-[38px] rounded-lg bg-[#B8FF2C] px-3.5 text-xs font-semibold text-[#0B0D0E] disabled:opacity-50 cursor-pointer"
                      >
                        Mark Resolved
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleResolveReport(report.id, 'dismissed')}
                        className="min-h-[38px] rounded-lg border border-[#323942] px-3.5 text-xs font-medium text-[#A8B1BC] hover:text-[#F3F5F7] disabled:opacity-50 cursor-pointer"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </section>
      ) : tab === 'tips' ? (
        <section className="mt-8 space-y-4">
          {openGuestTips.length === 0 ? (
            <div className="rounded-2xl border border-[#23282E] bg-[#15181B] px-6 py-14 text-center">
              <p className="font-display text-xl font-semibold text-[#F3F5F7]">
                No open guest tips.
              </p>
              <p className="mt-2 text-sm text-[#A8B1BC]">
                Quick zero-login tips from visitors on Spot Details will appear here.
              </p>
            </div>
          ) : (
            openGuestTips.map((tip) => {
              const key = `tip-${tip.id}`;
              const isBusy = busyKey === key;
              const meta = GUEST_TIP_META[tip.tipType] ?? { label: tip.tipType, tone: 'slate' as const };
              const badgeClass =
                meta.tone === 'lime'
                  ? 'border-[#B8FF2C]/45 bg-[#B8FF2C]/10 text-[#B8FF2C]'
                  : meta.tone === 'coral'
                    ? 'border-[#FF5E3A]/45 bg-[#FF5E3A]/10 text-[#FF5E3A]'
                    : meta.tone === 'amber'
                      ? 'border-[#F59E0B]/45 bg-[#F59E0B]/10 text-[#FBBF24]'
                      : 'border-[#323942] bg-[#0B0D0E] text-[#D4DAE2]';
              return (
                <article
                  key={tip.id}
                  className="rounded-2xl border border-[#23282E] bg-[#15181B] p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-semibold text-[#F3F5F7]">{tip.spotName}</h2>
                    <span className={`inline-flex rounded-md border px-2.5 py-0.5 text-xs font-semibold ${badgeClass}`}>
                      {meta.label}
                    </span>
                  </div>
                  {tip.note && <p className="text-sm text-[#D4DAE2]">{tip.note}</p>}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#23282E] pt-3">
                    <p className="text-xs text-[#848E9A] font-mono-tabular">
                      Zero-login guest tip · {new Date(tip.createdAt).toLocaleString()}
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleResolveGuestTip(tip.id, 'resolved')}
                        className="min-h-[38px] rounded-lg bg-[#B8FF2C] px-3.5 text-xs font-semibold text-[#0B0D0E] disabled:opacity-50 cursor-pointer"
                      >
                        Mark Resolved
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleResolveGuestTip(tip.id, 'dismissed')}
                        className="min-h-[38px] rounded-lg border border-[#323942] px-3.5 text-xs font-medium text-[#A8B1BC] hover:text-[#F3F5F7] disabled:opacity-50 cursor-pointer"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </section>
      ) : (
        <section className="mt-8 overflow-x-auto rounded-2xl border border-[#23282E] bg-[#15181B]">
          {auditLogs.length === 0 ? (
            <p className="px-6 py-12 text-center text-sm text-[#A8B1BC]">
              No moderation actions logged yet.
            </p>
          ) : (
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead className="border-b border-[#23282E] text-[#848E9A]">
                <tr>
                  <th className="px-4 py-3 font-medium">When</th>
                  <th className="px-4 py-3 font-medium">Actor</th>
                  <th className="px-4 py-3 font-medium">Action</th>
                  <th className="px-4 py-3 font-medium">Target</th>
                  <th className="px-4 py-3 font-medium">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#23282E] text-[#D4DAE2]">
                {auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="px-4 py-3 font-mono-tabular text-[#848E9A] whitespace-nowrap">
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-3">{log.actorEmail}</td>
                    <td
                      className={`px-4 py-3 font-mono-tabular ${
                        log.action === 'spot_deleted' ||
                        log.action === 'spot_archived' ||
                        log.action === 'photo_deleted'
                          ? 'text-[#FF5E3A]'
                          : 'text-[#B8FF2C]'
                      }`}
                    >
                      {log.action}
                    </td>
                    <td className="px-4 py-3 font-mono-tabular">
                      {log.targetType} #{log.targetId}
                    </td>
                    <td className="px-4 py-3 text-[#A8B1BC]">{log.notes ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}

      {editingSpot && (
        <EditSpotModal
          spot={editingSpot}
          categories={categories}
          onClose={() => setEditingSpot(null)}
          onSaved={async ({ item, transitResynced, transitError }) => {
            setStatusNoteBySpot((prev) => ({
              ...prev,
              [item.id]: transitResynced
                ? 'Changes saved · Nearby transit cache refreshed'
                : transitError
                  ? `Changes saved · Transit refresh pending (${transitError})`
                  : 'Changes saved',
            }));
            showToast(`Saved changes to "${item.name}".`);
            await Promise.all([loadQueue(), onCatalogChanged()]);
          }}
          onStatusChanged={async (item) => {
            const restored = item.publishStatus === 'published';
            showToast(
              restored
                ? `Restored "${item.name}" to Discover & Map.`
                : `Archived "${item.name}". Hidden from Discover & Map.`,
              restored ? 'lime' : 'coral',
            );
            await Promise.all([loadQueue(), onCatalogChanged()]);
          }}
          onDeleted={async ({ name }) => {
            showToast(`Permanently deleted "${name}".`, 'coral');
            await Promise.all([loadQueue(), onCatalogChanged()]);
          }}
          onPhotosChanged={async (spotId, nextPhotos) => {
            setEditingSpot((prev) =>
              prev && prev.id === spotId ? { ...prev, photos: nextPhotos } : prev,
            );
            await Promise.all([loadQueue(), onCatalogChanged()]);
          }}
        />
      )}

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-20 right-4 z-50 flex max-w-sm items-center gap-2.5 rounded-xl border bg-[#15181B] px-4 py-3 text-sm font-medium text-[#F3F5F7] shadow-2xl lg:bottom-6 lg:right-6 ${
            toast.tone === 'coral' ? 'border-[#FF5E3A]/60' : 'border-[#B8FF2C]/60'
          }`}
        >
          <span
            className={`h-2 w-2 shrink-0 rounded-full ${
              toast.tone === 'coral' ? 'bg-[#FF5E3A]' : 'bg-[#B8FF2C]'
            }`}
            aria-hidden="true"
          />
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}
