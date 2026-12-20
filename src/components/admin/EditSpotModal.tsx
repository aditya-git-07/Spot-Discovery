import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Archive,
  Check,
  ChevronDown,
  ExternalLink,
  Image as ImageIcon,
  ImagePlus,
  Link2,
  MapPin,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Star,
  TrainFront,
  Trash2,
  X,
} from 'lucide-react';
import { authFetch } from '../../lib/firebase';
import {
  BUDGET_LABELS,
  type BudgetTier,
  type MobileSignal,
  type ShadeSeating,
  type Spot,
  type SpotCategory,
  type SpotCheckpoint,
  type SpotPhoto,
  type SunsetSafety,
  type WaterWashroom,
} from '../../types/spot';
import { normalizeCheckpoints } from '../../utils/checkpoints';
import { buildDirectionsUrl, formatCoordinates } from '../../utils/geo';
import {
  formatBytes,
  isSupportedImageFile,
  type CompressedImageResult,
} from '../../utils/imageCompress';
import { extractCoordsFromMapsInput } from '../../utils/mapsLink';
import {
  MOBILE_SIGNAL_OPTIONS,
  SHADE_SEATING_OPTIONS,
  SUGGESTED_QUICK_TAGS,
  SUNSET_SAFETY_OPTIONS,
  WATER_WASHROOM_OPTIONS,
  normalizeQuickTags,
  toDateInputValue,
} from '../../utils/survival';
import { adminUpdateSpotSchema } from '../../utils/validation';
import { CheckpointsEditor } from '../shared/CheckpointsEditor';
import { ImageCropperModal } from '../shared/ImageCropperModal';

interface EditSpotModalProps {
  spot: Spot;
  categories: SpotCategory[];
  onClose: () => void;
  onSaved: (result: { item: Spot; transitResynced: boolean; transitError?: string }) => Promise<void>;
  onStatusChanged?: (item: Spot) => Promise<void>;
  onDeleted?: (deleted: { deletedSpotId: string; name: string }) => Promise<void>;
  onPhotosChanged?: (spotId: string, photos: SpotPhoto[]) => Promise<void>;
}

export function EditSpotModal({
  spot,
  categories,
  onClose,
  onSaved,
  onStatusChanged,
  onDeleted,
  onPhotosChanged,
}: EditSpotModalProps) {
  const [name, setName] = useState(spot.name);
  const [summary, setSummary] = useState(spot.summary);
  const [description, setDescription] = useState(spot.description);
  const [locality, setLocality] = useState(spot.locality);
  const [selectedCategories, setSelectedCategories] = useState<string[]>(spot.categorySlugs);
  const [vibeTagsText, setVibeTagsText] = useState(spot.vibeTags.join(', '));
  const [budgetTier, setBudgetTier] = useState<BudgetTier>(spot.budgetTier);
  const [estimatedSpendText, setEstimatedSpendText] = useState(spot.estimatedSpendText);
  const [bestTimeToVisit, setBestTimeToVisit] = useState(spot.bestTimeToVisit);
  const [openingHoursText, setOpeningHoursText] = useState(spot.openingHoursText ?? '');
  const [transitNote, setTransitNote] = useState(spot.transitNote);
  const [accessibilityNote, setAccessibilityNote] = useState(spot.accessibilityNote);
  const [safetyWarning, setSafetyWarning] = useState(spot.safetyWarning ?? '');
  const [tarVerified, setTarVerified] = useState(spot.verificationStatus === 'scout_verified');
  const [googleRatingText, setGoogleRatingText] = useState(
    spot.googleRating !== null && spot.googleRating !== undefined
      ? String(spot.googleRating)
      : '',
  );
  const [googleReviewCountText, setGoogleReviewCountText] = useState(
    spot.googleReviewCount !== null && spot.googleReviewCount !== undefined
      ? String(spot.googleReviewCount)
      : '',
  );
  const [mapsLink, setMapsLink] = useState('');
  const [latText, setLatText] = useState(spot.lat.toFixed(6));
  const [lngText, setLngText] = useState(spot.lng.toFixed(6));
  const [pinResolvedFrom, setPinResolvedFrom] = useState<string | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [resolvingLink, setResolvingLink] = useState(false);
  const [showManualCoords, setShowManualCoords] = useState(false);
  const [checkpoints, setCheckpoints] = useState<SpotCheckpoint[]>(
    spot.checkpoints ? spot.checkpoints.map((cp, idx) => ({ ...cp, step_order: idx + 1 })) : [],
  );

  // Survival & Freshness fields
  const [returnDeadline, setReturnDeadline] = useState(spot.returnDeadline ?? '');
  const [roundTripBudgetPp, setRoundTripBudgetPp] = useState(spot.roundTripBudgetPp ?? '');
  const [mobileSignal, setMobileSignal] = useState<MobileSignal | ''>(spot.mobileSignal ?? '');
  const [shadeSeating, setShadeSeating] = useState<ShadeSeating | ''>(spot.shadeSeating ?? '');
  const [waterWashroom, setWaterWashroom] = useState<WaterWashroom | ''>(spot.waterWashroom ?? '');
  const [sunsetSafety, setSunsetSafety] = useState<SunsetSafety | ''>(spot.sunsetSafety ?? '');
  const [lastVerifiedDate, setLastVerifiedDate] = useState(toDateInputValue(spot.lastVerifiedAt));
  const [seasonStatusNote, setSeasonStatusNote] = useState(spot.seasonStatusNote ?? '');
  const [quickTagsText, setQuickTagsText] = useState((spot.quickTags ?? []).join(', '));

  const [photos, setPhotos] = useState<SpotPhoto[]>(spot.photos ?? []);
  const [cropQueue, setCropQueue] = useState<File[]>([]);
  const [cropQueueTotal, setCropQueueTotal] = useState(0);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [updatingCoverId, setUpdatingCoverId] = useState<string | null>(null);
  const [confirmRemovePhotoId, setConfirmRemovePhotoId] = useState<string | null>(null);
  const [deletingPhotoId, setDeletingPhotoId] = useState<string | null>(null);
  const [photoStatus, setPhotoStatus] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [saving, setSaving] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [refreshingTransit, setRefreshingTransit] = useState(false);
  const [transitRefreshMessage, setTransitRefreshMessage] = useState<string | null>(null);
  const [transitRefreshError, setTransitRefreshError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const photoBusy = uploadingPhoto || updatingCoverId !== null || deletingPhotoId !== null;
  const isBusy = saving || archiving || deleting || photoBusy || refreshingTransit;
  const isHidden = spot.publishStatus === 'closed' || spot.publishStatus === 'archived';
  const canConfirmDelete = deleteConfirmText.trim().toUpperCase() === 'DELETE';

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !isBusy) {
        onClose();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, isBusy]);

  async function handleToggleArchive() {
    setError(null);
    setArchiving(true);
    try {
      const nextStatus = isHidden ? 'published' : 'closed';
      const response = await authFetch(`/api/admin/spots/${encodeURIComponent(spot.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ publishStatus: nextStatus }),
      });
      const body = (await response.json().catch(() => null)) as
        | { item?: Spot; error?: string }
        | null;
      if (!response.ok || !body?.item) {
        throw new Error(
          body?.error ??
            (isHidden ? 'Could not restore this spot.' : 'Could not archive this spot.'),
        );
      }
      if (onStatusChanged) {
        await onStatusChanged(body.item);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update spot visibility.');
    } finally {
      setArchiving(false);
    }
  }

  async function handlePermanentDelete() {
    if (!canConfirmDelete) return;
    setError(null);
    setDeleting(true);
    try {
      const response = await authFetch(`/api/admin/spots/${encodeURIComponent(spot.id)}`, {
        method: 'DELETE',
      });
      const body = (await response.json().catch(() => null)) as
        | { deletedSpotId?: string; name?: string; error?: string }
        | null;
      if (!response.ok || !body?.deletedSpotId) {
        throw new Error(body?.error ?? 'Could not permanently delete this spot.');
      }
      if (onDeleted) {
        await onDeleted({
          deletedSpotId: body.deletedSpotId,
          name: body.name ?? spot.name,
        });
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not permanently delete this spot.');
    } finally {
      setDeleting(false);
    }
  }

  async function handleRefreshTransit() {
    setTransitRefreshError(null);
    setTransitRefreshMessage(null);
    setRefreshingTransit(true);
    try {
      const response = await authFetch(
        `/api/admin/spots/${encodeURIComponent(spot.id)}/transit/refresh`,
        { method: 'POST' },
      );
      const body = (await response.json().catch(() => null)) as
        | { stations?: unknown[]; radiusMeters?: number; fallbackUsed?: boolean; error?: string }
        | null;
      if (!response.ok) {
        throw new Error(body?.error ?? 'Could not refresh nearby transit stations right now.');
      }
      const count = Array.isArray(body?.stations) ? body.stations.length : 0;
      const radiusKm = ((body?.radiusMeters ?? 3500) / 1000).toFixed(1);
      setTransitRefreshMessage(
        count > 0
          ? `Synced ${count} ${count === 1 ? 'station' : 'stations'} within ${radiusKm} km${body?.fallbackUsed ? ' (expanded radius)' : ''}.`
          : `No metro or railway stations found within ${radiusKm} km.`,
      );
    } catch (err) {
      setTransitRefreshError(
        err instanceof Error ? err.message : 'Could not refresh nearby transit right now.',
      );
    } finally {
      setRefreshingTransit(false);
    }
  }

  function handleSelectModalPhotos(files: FileList | null) {
    if (!files || files.length === 0) return;
    setPhotoError(null);
    setPhotoStatus(null);
    const valid = Array.from(files).filter(isSupportedImageFile);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    if (valid.length === 0) {
      setPhotoError('Choose a JPG, PNG, or WebP image.');
      return;
    }
    setCropQueueTotal(valid.length);
    setCropQueue(valid);
  }

  async function uploadCompressedModalPhoto(compressed: CompressedImageResult) {
    setPhotoError(null);
    setPhotoStatus(null);
    setUploadingPhoto(true);
    try {
      const response = await authFetch(`/api/admin/spots/${encodeURIComponent(spot.id)}/photos`, {
        method: 'POST',
        body: JSON.stringify({
          dataUrl: compressed.dataUrl,
          width: compressed.width,
          height: compressed.height,
        }),
      });
      const body = (await response.json().catch(() => null)) as
        | { photo?: SpotPhoto; error?: string }
        | null;
      if (!response.ok || !body?.photo) {
        throw new Error(body?.error ?? 'Could not upload photo.');
      }
      const added = body.photo;
      const nextPhotos = added.isCover
        ? [added, ...photos.map((p) => ({ ...p, isCover: false }))]
        : [...photos, added];
      setPhotos(nextPhotos);
      const ratio = `${formatBytes(compressed.originalBytes)} → ${formatBytes(compressed.compressedBytes)}`;
      setPhotoStatus(`Uploaded photo (${ratio} · ${compressed.width}×${compressed.height}px).`);
      if (onPhotosChanged) {
        await onPhotosChanged(spot.id, nextPhotos);
      }
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Could not upload photo.');
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function handleCropperApplyOrSkip(compressed: CompressedImageResult) {
    setCropQueue((prev) => {
      const next = prev.slice(1);
      if (next.length === 0) setCropQueueTotal(0);
      return next;
    });
    await uploadCompressedModalPhoto(compressed);
  }

  function handleCropperCancel() {
    setCropQueue((prev) => {
      const next = prev.slice(1);
      if (next.length === 0) setCropQueueTotal(0);
      return next;
    });
  }

  async function handleSetCoverPhoto(photoId: string) {
    setPhotoError(null);
    setPhotoStatus(null);
    setConfirmRemovePhotoId(null);
    setUpdatingCoverId(photoId);
    try {
      const response = await authFetch(
        `/api/admin/spots/${encodeURIComponent(spot.id)}/photos/${encodeURIComponent(photoId)}`,
        { method: 'PATCH' },
      );
      const body = (await response.json().catch(() => null)) as
        | { photos?: SpotPhoto[]; error?: string }
        | null;
      if (!response.ok || !body?.photos) {
        throw new Error(body?.error ?? 'Could not update cover photo.');
      }
      setPhotos(body.photos);
      setPhotoStatus('Cover photo updated.');
      if (onPhotosChanged) {
        await onPhotosChanged(spot.id, body.photos);
      }
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Could not update cover photo.');
    } finally {
      setUpdatingCoverId(null);
    }
  }

  async function handleRemovePhoto(photoId: string) {
    setPhotoError(null);
    setPhotoStatus(null);
    setDeletingPhotoId(photoId);
    try {
      const response = await authFetch(
        `/api/admin/spots/${encodeURIComponent(spot.id)}/photos/${encodeURIComponent(photoId)}`,
        { method: 'DELETE' },
      );
      const body = (await response.json().catch(() => null)) as
        | { promotedCoverPhotoId?: string | null; photos?: SpotPhoto[]; error?: string }
        | null;
      if (!response.ok || !body?.photos) {
        throw new Error(body?.error ?? 'Could not remove photo.');
      }
      setPhotos(body.photos);
      setConfirmRemovePhotoId(null);
      setPhotoStatus(
        body.promotedCoverPhotoId
          ? 'Photo removed. Next photo promoted to Cover.'
          : body.photos.length === 0
            ? 'Photo removed. Default placeholder will show until a new photo is uploaded.'
            : 'Photo removed.',
      );
      if (onPhotosChanged) {
        await onPhotosChanged(spot.id, body.photos);
      }
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Could not remove photo.');
    } finally {
      setDeletingPhotoId(null);
    }
  }

  const parsedLat = Number(latText);
  const parsedLng = Number(lngText);
  const hasValidPin =
    latText.trim().length > 0 &&
    lngText.trim().length > 0 &&
    Number.isFinite(parsedLat) &&
    parsedLat >= -90 &&
    parsedLat <= 90 &&
    Number.isFinite(parsedLng) &&
    parsedLng >= -180 &&
    parsedLng <= 180;

  const coordsChanged =
    hasValidPin &&
    (Math.abs(parsedLat - spot.lat) > 0.00001 || Math.abs(parsedLng - spot.lng) > 0.00001);

  function toggleCategory(slug: string) {
    setSelectedCategories((prev) => {
      if (prev.includes(slug)) {
        return prev.length > 1 ? prev.filter((item) => item !== slug) : prev;
      }
      if (prev.length >= 8) return prev;
      return [...prev, slug];
    });
  }

  async function handleResolveMapsLink(rawUrl?: string) {
    const target = (rawUrl ?? mapsLink).trim();
    if (!target) {
      setLinkError('Paste a Google Maps link or geo: link.');
      return;
    }

    setLinkError(null);
    const localMatch = extractCoordsFromMapsInput(target);
    if (localMatch) {
      setLatText(localMatch.lat.toFixed(6));
      setLngText(localMatch.lng.toFixed(6));
      setPinResolvedFrom(
        localMatch.source === 'place_pin'
          ? 'Exact Google Maps pin updated'
          : 'Updated from Google Maps URL',
      );
      return;
    }

    setResolvingLink(true);
    try {
      const response = await fetch('/api/resolve-maps-link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: target }),
      });
      const data = (await response.json().catch(() => null)) as
        | { lat?: number; lng?: number; redirected?: boolean; error?: string }
        | null;
      if (!response.ok || typeof data?.lat !== 'number' || typeof data?.lng !== 'number') {
        setLinkError(
          data?.error ??
            'Could not extract coordinates from that link. Try copying the full URL or enter coordinates manually.',
        );
        return;
      }
      setLatText(data.lat.toFixed(6));
      setLngText(data.lng.toFixed(6));
      setPinResolvedFrom(
        data.redirected ? 'Expanded short Google Maps link' : 'Updated from Google Maps link',
      );
    } catch {
      setLinkError('Could not reach the server to expand that link.');
    } finally {
      setResolvingLink(false);
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    if (!hasValidPin) {
      setError('Enter valid latitude and longitude values before saving.');
      return;
    }

    // Check for partially filled checkpoint rows before normalizing
    for (let i = 0; i < checkpoints.length; i += 1) {
      const cp = checkpoints[i];
      const hasTitle = cp.title.trim().length > 0;
      const hasInst = cp.instruction.trim().length > 0;
      if (hasTitle !== hasInst) {
        setError(`Checkpoint Step ${i + 1} needs both a title and a 1-line instruction.`);
        return;
      }
      if (hasTitle && cp.title.trim().length < 2) {
        setError(`Checkpoint Step ${i + 1} title must be at least 2 characters.`);
        return;
      }
      if (hasInst && cp.instruction.trim().length < 2) {
        setError(`Checkpoint Step ${i + 1} instruction must be at least 2 characters.`);
        return;
      }
    }

    const vibeTags = vibeTagsText
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean);

    const nextVerificationStatus = tarVerified
      ? 'scout_verified'
      : spot.verificationStatus === 'community_reviewed'
        ? 'community_reviewed'
        : 'unverified';

    const trimmedRating = googleRatingText.trim();
    const trimmedReviewCount = googleReviewCountText.trim();
    let parsedGoogleRating: number | null = null;
    if (trimmedRating.length > 0) {
      const value = Number(trimmedRating);
      if (!Number.isFinite(value) || value < 1 || value > 5) {
        setError('Google Rating must be between 1.0 and 5.0.');
        return;
      }
      parsedGoogleRating = Math.round(value * 10) / 10;
    }

    let parsedGoogleReviewCount: number | null = null;
    if (trimmedReviewCount.length > 0) {
      const value = Number(trimmedReviewCount);
      if (!Number.isInteger(value) || value < 0) {
        setError('Google Review Count must be a non-negative whole number.');
        return;
      }
      parsedGoogleReviewCount = value;
    }

    const parsed = adminUpdateSpotSchema.safeParse({
      name,
      summary,
      description,
      locality,
      categorySlugs: selectedCategories,
      vibeTags,
      budgetTier,
      estimatedSpendText,
      bestTimeToVisit,
      openingHoursText: openingHoursText.trim() || null,
      transitNote,
      accessibilityNote: accessibilityNote.trim() || 'Not specified yet.',
      safetyWarning: safetyWarning.trim() || null,
      verificationStatus: nextVerificationStatus,
      googleRating: parsedGoogleRating,
      googleReviewCount: parsedGoogleReviewCount,
      lat: parsedLat,
      lng: parsedLng,
      checkpoints: normalizeCheckpoints(checkpoints),
      returnDeadline: returnDeadline.trim() || null,
      roundTripBudgetPp: roundTripBudgetPp.trim() || null,
      mobileSignal: mobileSignal || null,
      shadeSeating: shadeSeating || null,
      waterWashroom: waterWashroom || null,
      sunsetSafety: sunsetSafety || null,
      lastVerifiedAt: lastVerifiedDate.trim() || null,
      seasonStatusNote: seasonStatusNote.trim() || null,
      quickTags: normalizeQuickTags(quickTagsText),
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Please review the highlighted fields.');
      return;
    }

    setSaving(true);
    try {
      const response = await authFetch(`/api/admin/spots/${encodeURIComponent(spot.id)}`, {
        method: 'PATCH',
        body: JSON.stringify(parsed.data),
      });
      const body = (await response.json().catch(() => null)) as
        | { item?: Spot; transitResynced?: boolean; transitError?: string; error?: string }
        | null;
      if (!response.ok || !body?.item) {
        throw new Error(body?.error ?? 'Could not save spot changes.');
      }
      await onSaved({
        item: body.item,
        transitResynced: Boolean(body.transitResynced),
        transitError: body.transitError,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save spot changes.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B0D0E]/82 p-3 sm:p-6 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-spot-title"
      onClick={() => {
        if (!saving) onClose();
      }}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#23282E] bg-[#15181B] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#23282E] px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <p className="text-xs font-medium text-[#B8FF2C]">Edit Published Spot</p>
            <h2
              id="edit-spot-title"
              className="mt-0.5 truncate font-display text-2xl font-bold text-[#F3F5F7]"
            >
              {spot.name}
            </h2>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Close edit modal"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#23282E] text-[#A8B1BC] hover:text-[#F3F5F7] disabled:opacity-50 cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6 space-y-6">
            {/* Core Identity */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="edit-name" className="block text-xs font-medium text-[#A8B1BC] mb-1.5">
                  Spot name
                </label>
                <input
                  id="edit-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="h-11 w-full rounded-lg border border-[#23282E] bg-[#0B0D0E] px-3.5 text-sm text-[#F3F5F7] focus:border-[#B8FF2C] focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="edit-locality"
                  className="block text-xs font-medium text-[#A8B1BC] mb-1.5"
                >
                  Locality / landmark
                </label>
                <input
                  id="edit-locality"
                  type="text"
                  required
                  value={locality}
                  onChange={(e) => setLocality(e.target.value)}
                  className="h-11 w-full rounded-lg border border-[#23282E] bg-[#0B0D0E] px-3.5 text-sm text-[#F3F5F7] focus:border-[#B8FF2C] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="edit-summary" className="block text-xs font-medium text-[#A8B1BC] mb-1.5">
                1-line summary
              </label>
              <input
                id="edit-summary"
                type="text"
                required
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                className="h-11 w-full rounded-lg border border-[#23282E] bg-[#0B0D0E] px-3.5 text-sm text-[#F3F5F7] focus:border-[#B8FF2C] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="edit-description"
                className="block text-xs font-medium text-[#A8B1BC] mb-1.5"
              >
                Full description &amp; student tips
              </label>
              <textarea
                id="edit-description"
                rows={4}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-lg border border-[#23282E] bg-[#0B0D0E] p-3.5 text-sm text-[#F3F5F7] focus:border-[#B8FF2C] focus:outline-none"
              />
            </div>

            {/* Categories & Vibe Tags */}
            <div className="space-y-2">
              <p className="text-xs font-medium text-[#A8B1BC]">
                Categories (select at least one)
              </p>
              <div className="flex flex-wrap gap-2">
                {categories.map((cat) => {
                  const active = selectedCategories.includes(cat.slug);
                  return (
                    <button
                      key={cat.slug}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleCategory(cat.slug)}
                      className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#B8FF2C] text-[#0B0D0E]'
                          : 'border border-[#23282E] bg-[#0B0D0E] text-[#A8B1BC] hover:text-[#F3F5F7]'
                      }`}
                    >
                      {cat.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label htmlFor="edit-vibes" className="block text-xs font-medium text-[#A8B1BC] mb-1.5">
                Vibe tags (comma-separated)
              </label>
              <input
                id="edit-vibes"
                type="text"
                value={vibeTagsText}
                onChange={(e) => setVibeTagsText(e.target.value)}
                placeholder="sunset, quiet, photography, hidden"
                className="h-11 w-full rounded-lg border border-[#23282E] bg-[#0B0D0E] px-3.5 text-sm text-[#F3F5F7] placeholder:text-[#64707D] focus:border-[#B8FF2C] focus:outline-none"
              />
            </div>

            {/* Budget & Visit Facts */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="edit-budget" className="block text-xs font-medium text-[#A8B1BC] mb-1.5">
                  Budget tier
                </label>
                <select
                  id="edit-budget"
                  value={budgetTier}
                  onChange={(e) => setBudgetTier(e.target.value as BudgetTier)}
                  className="h-11 w-full rounded-lg border border-[#23282E] bg-[#0B0D0E] px-3 text-sm text-[#F3F5F7] focus:border-[#B8FF2C] focus:outline-none"
                >
                  {(Object.keys(BUDGET_LABELS) as BudgetTier[]).map((tier) => (
                    <option key={tier} value={tier}>
                      {BUDGET_LABELS[tier]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="edit-spend" className="block text-xs font-medium text-[#A8B1BC] mb-1.5">
                  Estimated spend text
                </label>
                <input
                  id="edit-spend"
                  type="text"
                  required
                  value={estimatedSpendText}
                  onChange={(e) => setEstimatedSpendText(e.target.value)}
                  placeholder="e.g., Free (carry water)"
                  className="h-11 w-full rounded-lg border border-[#23282E] bg-[#0B0D0E] px-3.5 text-sm text-[#F3F5F7] placeholder:text-[#64707D] focus:border-[#B8FF2C] focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="edit-best-time"
                  className="block text-xs font-medium text-[#A8B1BC] mb-1.5"
                >
                  Best time to visit
                </label>
                <input
                  id="edit-best-time"
                  type="text"
                  required
                  value={bestTimeToVisit}
                  onChange={(e) => setBestTimeToVisit(e.target.value)}
                  className="h-11 w-full rounded-lg border border-[#23282E] bg-[#0B0D0E] px-3.5 text-sm text-[#F3F5F7] focus:border-[#B8FF2C] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="edit-hours" className="block text-xs font-medium text-[#A8B1BC] mb-1.5">
                  Opening hours (optional)
                </label>
                <input
                  id="edit-hours"
                  type="text"
                  value={openingHoursText}
                  onChange={(e) => setOpeningHoursText(e.target.value)}
                  placeholder="e.g., 6:00 AM – 6:30 PM"
                  className="h-11 w-full rounded-lg border border-[#23282E] bg-[#0B0D0E] px-3.5 text-sm text-[#F3F5F7] placeholder:text-[#64707D] focus:border-[#B8FF2C] focus:outline-none"
                />
              </div>
            </div>

            {/* Transit, Accessibility, Safety */}
            <div className="space-y-4">
              <div>
                <label
                  htmlFor="edit-transit"
                  className="block text-xs font-medium text-[#A8B1BC] mb-1.5"
                >
                  Transit note
                </label>
                <input
                  id="edit-transit"
                  type="text"
                  required
                  value={transitNote}
                  onChange={(e) => setTransitNote(e.target.value)}
                  className="h-11 w-full rounded-lg border border-[#23282E] bg-[#0B0D0E] px-3.5 text-sm text-[#F3F5F7] focus:border-[#B8FF2C] focus:outline-none"
                />
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#23282E] bg-[#0B0D0E] px-3.5 py-2.5">
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 text-xs font-semibold text-[#F3F5F7]">
                      <TrainFront className="h-3.5 w-3.5 text-[#38BDF8]" aria-hidden="true" />
                      <span>Nearby Public Transit Cache (OSM Overpass)</span>
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#848E9A]">
                      {transitRefreshError ? (
                        <span className="text-[#FF5E3A]">{transitRefreshError}</span>
                      ) : transitRefreshMessage ? (
                        <span className="text-[#B8FF2C]">{transitRefreshMessage}</span>
                      ) : (
                        'Fetches Metro, Local Train, and Railway stations within 3.5 km (5 km fallback).'
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={refreshingTransit}
                    onClick={() => void handleRefreshTransit()}
                    className="inline-flex min-h-[34px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[#323942] bg-[#15181B] px-3 text-xs font-semibold text-[#F3F5F7] hover:border-[#38BDF8] hover:text-[#38BDF8] disabled:opacity-60 cursor-pointer whitespace-nowrap"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${refreshingTransit ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    <span>{refreshingTransit ? 'Refreshing...' : 'Refresh Transit'}</span>
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="edit-access"
                    className="block text-xs font-medium text-[#A8B1BC] mb-1.5"
                  >
                    Accessibility note
                  </label>
                  <input
                    id="edit-access"
                    type="text"
                    value={accessibilityNote}
                    onChange={(e) => setAccessibilityNote(e.target.value)}
                    className="h-11 w-full rounded-lg border border-[#23282E] bg-[#0B0D0E] px-3.5 text-sm text-[#F3F5F7] focus:border-[#B8FF2C] focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="edit-safety"
                    className="block text-xs font-medium text-[#A8B1BC] mb-1.5"
                  >
                    Safety warning (optional)
                  </label>
                  <input
                    id="edit-safety"
                    type="text"
                    value={safetyWarning}
                    onChange={(e) => setSafetyWarning(e.target.value)}
                    placeholder="Leave blank if none"
                    className="h-11 w-full rounded-lg border border-[#23282E] bg-[#0B0D0E] px-3.5 text-sm text-[#F3F5F7] placeholder:text-[#64707D] focus:border-[#B8FF2C] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Potheri → Spot → Back Survival & Freshness */}
            <div className="space-y-4 rounded-xl border border-[#23282E] bg-[#0B0D0E] p-4 sm:p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-[#F3F5F7]">
                    Potheri → Spot → Back Survival &amp; Freshness
                  </h3>
                  <p className="mt-0.5 text-xs text-[#848E9A]">
                    Optional round-trip details shown on Spot Details &amp; WhatsApp Share Plans. Leave blank to hide.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setLastVerifiedDate(new Date().toISOString().slice(0, 10))}
                  className="text-[11px] font-semibold text-[#B8FF2C] hover:underline cursor-pointer whitespace-nowrap"
                >
                  Set Verified Today
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="edit-return-deadline" className="block text-[11px] font-medium text-[#A8B1BC] mb-1">
                    Return deadline
                  </label>
                  <input
                    id="edit-return-deadline"
                    type="text"
                    maxLength={120}
                    value={returnDeadline}
                    onChange={(e) => setReturnDeadline(e.target.value)}
                    placeholder="e.g., Leave by 5:45 PM for last bus"
                    className="h-10 w-full rounded-lg border border-[#23282E] bg-[#15181B] px-3 text-xs text-[#F3F5F7] placeholder:text-[#64707D] focus:border-[#B8FF2C] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="edit-roundtrip-budget" className="block text-[11px] font-medium text-[#A8B1BC] mb-1">
                    Round-trip budget per person
                  </label>
                  <input
                    id="edit-roundtrip-budget"
                    type="text"
                    maxLength={80}
                    value={roundTripBudgetPp}
                    onChange={(e) => setRoundTripBudgetPp(e.target.value)}
                    placeholder="e.g., Under ₹200/person"
                    className="h-10 w-full rounded-lg border border-[#23282E] bg-[#15181B] px-3 text-xs text-[#F3F5F7] placeholder:text-[#64707D] focus:border-[#B8FF2C] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="edit-mobile-signal" className="block text-[11px] font-medium text-[#A8B1BC] mb-1">
                    Mobile signal
                  </label>
                  <select
                    id="edit-mobile-signal"
                    value={mobileSignal}
                    onChange={(e) => setMobileSignal(e.target.value as MobileSignal | '')}
                    className="h-10 w-full rounded-lg border border-[#23282E] bg-[#15181B] px-3 text-xs text-[#F3F5F7] focus:border-[#B8FF2C] focus:outline-none"
                  >
                    <option value="">Not set</option>
                    {MOBILE_SIGNAL_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="edit-shade-seating" className="block text-[11px] font-medium text-[#A8B1BC] mb-1">
                    Shade &amp; seating
                  </label>
                  <select
                    id="edit-shade-seating"
                    value={shadeSeating}
                    onChange={(e) => setShadeSeating(e.target.value as ShadeSeating | '')}
                    className="h-10 w-full rounded-lg border border-[#23282E] bg-[#15181B] px-3 text-xs text-[#F3F5F7] focus:border-[#B8FF2C] focus:outline-none"
                  >
                    <option value="">Not set</option>
                    {SHADE_SEATING_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="edit-water-washroom" className="block text-[11px] font-medium text-[#A8B1BC] mb-1">
                    Water / washroom
                  </label>
                  <select
                    id="edit-water-washroom"
                    value={waterWashroom}
                    onChange={(e) => setWaterWashroom(e.target.value as WaterWashroom | '')}
                    className="h-10 w-full rounded-lg border border-[#23282E] bg-[#15181B] px-3 text-xs text-[#F3F5F7] focus:border-[#B8FF2C] focus:outline-none"
                  >
                    <option value="">Not set</option>
                    {WATER_WASHROOM_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="edit-sunset-safety" className="block text-[11px] font-medium text-[#A8B1BC] mb-1">
                    After sunset safety
                  </label>
                  <select
                    id="edit-sunset-safety"
                    value={sunsetSafety}
                    onChange={(e) => setSunsetSafety(e.target.value as SunsetSafety | '')}
                    className="h-10 w-full rounded-lg border border-[#23282E] bg-[#15181B] px-3 text-xs text-[#F3F5F7] focus:border-[#B8FF2C] focus:outline-none"
                  >
                    <option value="">Not set</option>
                    {SUNSET_SAFETY_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="edit-last-verified" className="block text-[11px] font-medium text-[#A8B1BC] mb-1">
                    Last verified date
                  </label>
                  <input
                    id="edit-last-verified"
                    type="date"
                    value={lastVerifiedDate}
                    onChange={(e) => setLastVerifiedDate(e.target.value)}
                    className="h-10 w-full rounded-lg border border-[#23282E] bg-[#15181B] px-3 text-xs font-mono-tabular text-[#F3F5F7] focus:border-[#B8FF2C] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="edit-season-status" className="block text-[11px] font-medium text-[#A8B1BC] mb-1">
                    Season / right-now status note
                  </label>
                  <input
                    id="edit-season-status"
                    type="text"
                    maxLength={220}
                    value={seasonStatusNote}
                    onChange={(e) => setSeasonStatusNote(e.target.value)}
                    placeholder="e.g., Good water level right now; rocky after rain"
                    className="h-10 w-full rounded-lg border border-[#23282E] bg-[#15181B] px-3 text-xs text-[#F3F5F7] placeholder:text-[#64707D] focus:border-[#B8FF2C] focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label htmlFor="edit-quick-tags" className="block text-[11px] font-medium text-[#A8B1BC]">
                  Quick tags (comma-separated, up to 10)
                </label>
                <input
                  id="edit-quick-tags"
                  type="text"
                  value={quickTagsText}
                  onChange={(e) => setQuickTagsText(e.target.value)}
                  placeholder="Worth the Commute, Low Crowd, Bring Water"
                  className="h-10 w-full rounded-lg border border-[#23282E] bg-[#15181B] px-3 text-xs text-[#F3F5F7] placeholder:text-[#64707D] focus:border-[#B8FF2C] focus:outline-none"
                />
                <div className="flex flex-wrap gap-1.5">
                  {SUGGESTED_QUICK_TAGS.map((tag) => {
                    const currentTags = normalizeQuickTags(quickTagsText);
                    const active = currentTags.some((t) => t.toLowerCase() === tag.toLowerCase());
                    return (
                      <button
                        key={tag}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          const next = active
                            ? currentTags.filter((t) => t.toLowerCase() !== tag.toLowerCase())
                            : [...currentTags, tag].slice(0, 10);
                          setQuickTagsText(next.join(', '));
                        }}
                        className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                          active
                            ? 'border-[#B8FF2C]/60 bg-[#B8FF2C]/15 text-[#B8FF2C]'
                            : 'border-[#23282E] bg-[#15181B] text-[#848E9A] hover:text-[#F3F5F7]'
                        }`}
                      >
                        {active ? `✓ ${tag}` : `+ ${tag}`}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* TAR Verification Toggle */}
            <label className="flex items-start justify-between gap-4 rounded-xl border border-[#23282E] bg-[#0B0D0E] p-4 cursor-pointer">
              <div className="min-w-0">
                <p className="flex items-center gap-2 text-sm font-semibold text-[#F3F5F7]">
                  <ShieldCheck
                    className={`h-4 w-4 ${tarVerified ? 'text-[#B8FF2C]' : 'text-[#848E9A]'}`}
                    aria-hidden="true"
                  />
                  <span>TAR Verified ✓ (Team Approved Recommendation)</span>
                </p>
                <p className="mt-1 text-xs text-[#848E9A]">
                  Enable after your team personally verifies this pin, access, and student safety.
                </p>
              </div>
              <input
                type="checkbox"
                checked={tarVerified}
                onChange={(e) => setTarVerified(e.target.checked)}
                className="mt-1 h-5 w-5 shrink-0 accent-[#B8FF2C] cursor-pointer"
              />
            </label>

            {/* Manual Google Rating (Option A — zero API cost) */}
            <div className="space-y-3 rounded-xl border border-[#23282E] bg-[#0B0D0E] p-4">
              <div>
                <h3 className="text-xs font-semibold text-[#F3F5F7]">Google Rating (Optional)</h3>
                <p className="mt-0.5 text-xs text-[#848E9A]">
                  Check Google Maps manually—leave blank if unrated.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="edit-google-rating"
                    className="block text-[11px] font-medium text-[#A8B1BC] mb-1"
                  >
                    Rating (1.0 – 5.0)
                  </label>
                  <input
                    id="edit-google-rating"
                    type="number"
                    step="0.1"
                    min="1"
                    max="5"
                    value={googleRatingText}
                    onChange={(e) => setGoogleRatingText(e.target.value)}
                    placeholder="e.g., 4.5"
                    className="h-10 w-full rounded-lg border border-[#23282E] bg-[#15181B] px-3 text-sm font-mono-tabular text-[#F3F5F7] placeholder:text-[#64707D] focus:border-[#B8FF2C] focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="edit-google-review-count"
                    className="block text-[11px] font-medium text-[#A8B1BC] mb-1"
                  >
                    Review Count
                  </label>
                  <input
                    id="edit-google-review-count"
                    type="number"
                    step="1"
                    min="0"
                    value={googleReviewCountText}
                    onChange={(e) => setGoogleReviewCountText(e.target.value)}
                    placeholder="e.g., 230"
                    className="h-10 w-full rounded-lg border border-[#23282E] bg-[#15181B] px-3 text-sm font-mono-tabular text-[#F3F5F7] placeholder:text-[#64707D] focus:border-[#B8FF2C] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Google Maps Link + Coordinates */}
            <div className="space-y-3 rounded-xl border border-[#23282E] bg-[#0B0D0E] p-4">
              <div>
                <label
                  htmlFor="edit-maps-link"
                  className="flex items-center gap-2 text-xs font-semibold text-[#F3F5F7]"
                >
                  <Link2 className="h-3.5 w-3.5 text-[#B8FF2C]" aria-hidden="true" />
                  <span>Update Location via Google Maps Link</span>
                </label>
                <p className="mt-0.5 text-xs text-[#848E9A]">
                  Moving the pin automatically refreshes cached Overpass nearby stations.
                </p>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  id="edit-maps-link"
                  type="url"
                  value={mapsLink}
                  onChange={(e) => {
                    setMapsLink(e.target.value);
                    if (linkError) setLinkError(null);
                  }}
                  onPaste={(e) => {
                    const pasted = e.clipboardData.getData('text').trim();
                    if (pasted) {
                      setMapsLink(pasted);
                      window.setTimeout(() => {
                        void handleResolveMapsLink(pasted);
                      }, 0);
                    }
                  }}
                  placeholder="https://maps.app.goo.gl/... or full Google Maps URL"
                  className="h-10 flex-1 rounded-lg border border-[#23282E] bg-[#15181B] px-3 text-xs text-[#F3F5F7] placeholder:text-[#64707D] focus:border-[#B8FF2C] focus:outline-none"
                />
                <button
                  type="button"
                  disabled={resolvingLink}
                  onClick={() => void handleResolveMapsLink()}
                  className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[#323942] bg-[#15181B] px-3.5 text-xs font-semibold text-[#F3F5F7] hover:border-[#B8FF2C]/60 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  <MapPin className="h-3.5 w-3.5 text-[#B8FF2C]" aria-hidden="true" />
                  <span>{resolvingLink ? 'Resolving...' : 'Locate Pin'}</span>
                </button>
              </div>

              {linkError && (
                <p role="alert" className="text-xs font-medium text-[#FF5E3A]">
                  {linkError}
                </p>
              )}

              {hasValidPin && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#23282E] bg-[#15181B] px-3 py-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <Check className="h-3.5 w-3.5 text-[#B8FF2C]" aria-hidden="true" />
                    <span className="font-mono-tabular text-[#D4DAE2]">
                      {formatCoordinates(parsedLat, parsedLng)}
                    </span>
                    {pinResolvedFrom && (
                      <span className="text-[#B8FF2C]">· {pinResolvedFrom}</span>
                    )}
                    {coordsChanged && (
                      <span className="text-[#FF5E3A] font-medium">
                        · Transit cache will refresh on save
                      </span>
                    )}
                  </div>
                  <a
                    href={buildDirectionsUrl(parsedLat, parsedLng, name.trim() || spot.name)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-[#A8B1BC] hover:text-[#B8FF2C] whitespace-nowrap"
                  >
                    <span>Verify on Maps</span>
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                </div>
              )}

              <div>
                <button
                  type="button"
                  aria-expanded={showManualCoords}
                  onClick={() => setShowManualCoords((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#848E9A] hover:text-[#F3F5F7] cursor-pointer"
                >
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform ${showManualCoords ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                  <span>Enter coordinates manually</span>
                </button>
                {showManualCoords && (
                  <div className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor="edit-lat" className="block text-[11px] text-[#A8B1BC] mb-1">
                        Latitude
                      </label>
                      <input
                        id="edit-lat"
                        type="number"
                        step="any"
                        value={latText}
                        onChange={(e) => {
                          setLatText(e.target.value);
                          setPinResolvedFrom('Manual edit');
                        }}
                        className="h-10 w-full rounded-lg border border-[#23282E] bg-[#15181B] px-3 text-sm font-mono-tabular text-[#F3F5F7]"
                      />
                    </div>
                    <div>
                      <label htmlFor="edit-lng" className="block text-[11px] text-[#A8B1BC] mb-1">
                        Longitude
                      </label>
                      <input
                        id="edit-lng"
                        type="number"
                        step="any"
                        value={lngText}
                        onChange={(e) => {
                          setLngText(e.target.value);
                          setPinResolvedFrom('Manual edit');
                        }}
                        className="h-10 w-full rounded-lg border border-[#23282E] bg-[#15181B] px-3 text-sm font-mono-tabular text-[#F3F5F7]"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Route Checkpoints Editor */}
            <div className="border-t border-[#23282E] pt-5">
              <CheckpointsEditor
                checkpoints={checkpoints}
                onChange={setCheckpoints}
                idPrefix={`edit-cp-${spot.id}`}
              />
            </div>

            {/* Photos Management */}
            <div className="space-y-3 rounded-xl border border-[#23282E] bg-[#0B0D0E] p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <ImageIcon className="h-4 w-4 text-[#B8FF2C]" aria-hidden="true" />
                    <h3 className="text-sm font-semibold text-[#F3F5F7]">
                      Photos ({photos.length})
                    </h3>
                  </div>
                  <p className="mt-0.5 text-xs text-[#848E9A]">
                    Photo edits save immediately. Deleting the cover promotes the next photo.
                  </p>
                </div>

                <div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    aria-label="Upload spot photo"
                    onChange={(e) => handleSelectModalPhotos(e.target.files)}
                    className="sr-only"
                  />
                  <button
                    type="button"
                    disabled={photoBusy}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#B8FF2C]/50 bg-[#15181B] px-3 text-xs font-semibold text-[#B8FF2C] hover:bg-[#B8FF2C] hover:text-[#0B0D0E] transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{uploadingPhoto ? 'Uploading...' : '+ Upload Photo'}</span>
                  </button>
                </div>
              </div>

              {photoError && (
                <p
                  role="alert"
                  className="rounded-lg border border-[#FF5E3A]/40 bg-[#FF5E3A]/10 px-3 py-2 text-xs font-medium text-[#FF5E3A]"
                >
                  {photoError}
                </p>
              )}

              {photoStatus && (
                <p
                  role="status"
                  className="rounded-lg border border-[#B8FF2C]/35 bg-[#B8FF2C]/10 px-3 py-2 text-xs font-medium text-[#B8FF2C]"
                >
                  {photoStatus}
                </p>
              )}

              {photos.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#2A3038] bg-[#15181B]/60 px-4 py-7 text-center">
                  <ImageIcon className="h-6 w-6 text-[#64707D]" aria-hidden="true" />
                  <p className="mt-2 text-xs font-medium text-[#A8B1BC]">
                    No photos attached yet
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#64707D]">
                    Discover cards will display the default placeholder until you upload one.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
                  {photos.map((photo) => {
                    const isConfirming = confirmRemovePhotoId === photo.id;
                    const isUpdatingCover = updatingCoverId === photo.id;
                    const isDeletingThis = deletingPhotoId === photo.id;
                    return (
                      <div
                        key={photo.id}
                        className={`flex flex-col overflow-hidden rounded-xl border bg-[#15181B] ${
                          photo.isCover ? 'border-[#B8FF2C]/70' : 'border-[#23282E]'
                        }`}
                      >
                        <div className="relative aspect-video w-full overflow-hidden bg-[#0B0D0E]">
                          <img
                            src={photo.url}
                            alt={photo.alt || spot.name}
                            className="h-full w-full object-cover"
                            loading="lazy"
                          />
                          {photo.isCover && (
                            <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-md bg-[#B8FF2C] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#0B0D0E] shadow">
                              <Star className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                              Cover
                            </span>
                          )}
                        </div>

                        <div className="flex flex-col gap-2 p-2.5">
                          {isConfirming ? (
                            <div className="space-y-1.5">
                              <p className="text-[11px] font-medium text-[#FF5E3A]">
                                Remove this photo?
                              </p>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={isDeletingThis}
                                  onClick={() => setConfirmRemovePhotoId(null)}
                                  className="flex-1 min-h-[30px] rounded-md border border-[#323942] px-2 text-[11px] font-medium text-[#A8B1BC] hover:text-[#F3F5F7] disabled:opacity-50 cursor-pointer"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  disabled={isDeletingThis}
                                  onClick={() => void handleRemovePhoto(photo.id)}
                                  className="flex-1 min-h-[30px] rounded-md bg-[#FF5E3A] px-2 text-[11px] font-semibold text-[#0B0D0E] hover:bg-[#FF7354] disabled:opacity-50 cursor-pointer"
                                >
                                  {isDeletingThis ? 'Removing...' : 'Confirm'}
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-center justify-between gap-2">
                              {photo.isCover ? (
                                <span className="text-[11px] font-medium text-[#B8FF2C]">
                                  Cover photo
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  disabled={photoBusy}
                                  onClick={() => void handleSetCoverPhoto(photo.id)}
                                  className="inline-flex min-h-[30px] items-center gap-1 rounded-md border border-[#323942] bg-[#0B0D0E] px-2 text-[11px] font-medium text-[#D4DAE2] hover:border-[#B8FF2C]/70 hover:text-[#B8FF2C] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                                >
                                  <Star className="h-3 w-3" aria-hidden="true" />
                                  <span>{isUpdatingCover ? 'Setting...' : 'Set as Cover'}</span>
                                </button>
                              )}

                              <button
                                type="button"
                                disabled={photoBusy}
                                onClick={() => {
                                  setPhotoError(null);
                                  setPhotoStatus(null);
                                  setConfirmRemovePhotoId(photo.id);
                                }}
                                aria-label={`Remove photo ${photo.id}`}
                                className="inline-flex min-h-[30px] items-center gap-1 rounded-md border border-[#FF5E3A]/45 bg-[#FF5E3A]/10 px-2 text-[11px] font-semibold text-[#FF5E3A] hover:bg-[#FF5E3A]/20 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                              >
                                <Trash2 className="h-3 w-3" aria-hidden="true" />
                                <span>Remove</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Danger Zone */}
            <div className="rounded-xl border border-[#FF5E3A]/45 bg-[#1B0F0D] p-4 sm:p-5 space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-[#FF5E3A]">Danger Zone</h3>
                <p className="mt-0.5 text-xs text-[#E7CFC8]/80">
                  Hide this spot temporarily or permanently remove it and its dependent photos,
                  reviews, bookmarks, reports, and transit links. Shared stations, regions,
                  categories, and users are never affected.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleToggleArchive()}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#FF5E3A]/50 bg-[#0B0D0E] px-3.5 text-xs font-semibold text-[#F3F5F7] hover:border-[#FF5E3A] hover:text-[#FF5E3A] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  {isHidden ? (
                    <>
                      <RotateCcw className="h-3.5 w-3.5 text-[#B8FF2C]" aria-hidden="true" />
                      <span>{archiving ? 'Restoring...' : 'Restore to Discover'}</span>
                    </>
                  ) : (
                    <>
                      <Archive className="h-3.5 w-3.5 text-[#FF5E3A]" aria-hidden="true" />
                      <span>{archiving ? 'Archiving...' : 'Archive / Hide Spot'}</span>
                    </>
                  )}
                </button>

                {!confirmDeleteOpen && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      setError(null);
                      setConfirmDeleteOpen(true);
                    }}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#EF4444]/60 bg-[#EF4444]/12 px-3.5 text-xs font-semibold text-[#FCA5A5] hover:bg-[#EF4444]/22 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Delete Spot Permanently</span>
                  </button>
                )}
              </div>

              {confirmDeleteOpen && (
                <div className="rounded-xl border border-[#EF4444]/50 bg-[#0B0D0E] p-4 space-y-3">
                  <p className="text-xs leading-relaxed text-[#FCA5A5]">
                    Type <span className="font-mono font-bold text-[#F3F5F7]">DELETE</span> to
                    permanently remove{' '}
                    <span className="font-semibold text-[#F3F5F7]">{spot.name}</span> and its
                    photos, reviews, bookmarks, reports, and transit links. This cannot be undone.
                  </p>
                  <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                    <input
                      type="text"
                      aria-label="Type DELETE to confirm permanent deletion"
                      value={deleteConfirmText}
                      onChange={(e) => setDeleteConfirmText(e.target.value)}
                      placeholder="Type DELETE"
                      className="h-10 flex-1 rounded-lg border border-[#EF4444]/40 bg-[#15181B] px-3 text-sm font-mono text-[#F3F5F7] placeholder:text-[#64707D] focus:border-[#EF4444] focus:outline-none"
                    />
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={deleting}
                        onClick={() => {
                          setConfirmDeleteOpen(false);
                          setDeleteConfirmText('');
                        }}
                        className="min-h-[40px] rounded-lg border border-[#323942] px-3 text-xs font-medium text-[#A8B1BC] hover:text-[#F3F5F7] disabled:opacity-50 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={!canConfirmDelete || isBusy}
                        onClick={() => void handlePermanentDelete()}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#DC2626] px-3.5 text-xs font-semibold text-white hover:bg-[#EF4444] disabled:opacity-40 cursor-pointer whitespace-nowrap"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{deleting ? 'Deleting...' : 'Confirm Delete'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {error && (
              <p
                role="alert"
                className="rounded-xl border border-[#FF5E3A]/40 bg-[#FF5E3A]/10 px-4 py-3 text-xs font-medium text-[#FF5E3A]"
              >
                {error}
              </p>
            )}
          </div>

          {/* Sticky Footer */}
          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-[#23282E] bg-[#15181B] px-5 py-4 sm:px-6">
            <button
              type="button"
              disabled={isBusy}
              onClick={onClose}
              className="min-h-[42px] rounded-lg border border-[#323942] px-4 py-2 text-sm font-medium text-[#F3F5F7] hover:bg-[#1C2024] disabled:opacity-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isBusy || resolvingLink}
              className="min-h-[42px] rounded-lg bg-[#B8FF2C] px-5 py-2 text-sm font-semibold text-[#0B0D0E] hover:bg-[#C9FF59] disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Saving Changes...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>

      {cropQueue.length > 0 && (
        <ImageCropperModal
          file={cropQueue[0]}
          initialAspect="16:9"
          queueLabel={
            cropQueueTotal > 1
              ? `Photo ${cropQueueTotal - cropQueue.length + 1} of ${cropQueueTotal}`
              : undefined
          }
          onApply={handleCropperApplyOrSkip}
          onSkip={handleCropperApplyOrSkip}
          onCancel={handleCropperCancel}
        />
      )}
    </div>
  );
}
