import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Crop,
  ExternalLink,
  Link2,
  MapPin,
  RefreshCw,
  TrainFront,
  TrainTrack,
  TramFront,
  Upload,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { authFetch } from '../../lib/firebase';
import {
  BUDGET_LABELS,
  TRAVEL_MODE_LABELS,
  type BudgetTier,
  type MobileSignal,
  type NearbyTransitCandidate,
  type RegionAnchor,
  type ShadeSeating,
  type Spot,
  type SpotCategory,
  type SpotCheckpoint,
  type StationType,
  type SunsetSafety,
  type TravelMode,
  type WaterWashroom,
} from '../../types/spot';
import {
  MOBILE_SIGNAL_OPTIONS,
  SHADE_SEATING_OPTIONS,
  SUGGESTED_QUICK_TAGS,
  SUNSET_SAFETY_OPTIONS,
  WATER_WASHROOM_OPTIONS,
  normalizeQuickTags,
} from '../../utils/survival';
import { STATION_TYPE_LABELS, formatTransitDistance } from '../../utils/transit';
import { normalizeCheckpoints } from '../../utils/checkpoints';
import { findPotentialDuplicates } from '../../utils/duplicates';
import { buildDirectionsUrl, formatCoordinates } from '../../utils/geo';
import { extractCoordsFromMapsInput } from '../../utils/mapsLink';
import {
  formatBytes,
  isSupportedImageFile,
  type CompressedImageResult,
} from '../../utils/imageCompress';
import { spotSubmissionSchema } from '../../utils/validation';
import { CheckpointsEditor } from '../shared/CheckpointsEditor';
import { ImageCropperModal } from '../shared/ImageCropperModal';

export interface PrefillLocation {
  lat: number;
  lng: number;
  locality: string;
  regionId?: string;
}

interface SubmitSpotViewProps {
  existingSpots: Spot[];
  regions: RegionAnchor[];
  categories: SpotCategory[];
  defaultRegionId: string;
  prefillLocation?: PrefillLocation | null;
  onCreateSubmission: (spot: Spot) => void;
  onViewSubmissions: () => void;
  onOpenSpot?: (slug: string) => void;
}

export function SubmitSpotView({
  existingSpots,
  regions,
  categories,
  defaultRegionId,
  prefillLocation,
  onCreateSubmission,
  onViewSubmissions,
  onOpenSpot,
}: SubmitSpotViewProps) {
  const { profile, openAuthPrompt } = useAuth();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submittedName, setSubmittedName] = useState<string | null>(null);

  // Step 1: Basics & Pin
  const [name, setName] = useState('');
  const [locality, setLocality] = useState(
    prefillLocation && prefillLocation.locality !== 'your area'
      ? prefillLocation.locality
      : '',
  );
  const [categorySlug, setCategorySlug] = useState(categories[0]?.slug ?? 'viewpoints');
  const [mapsLink, setMapsLink] = useState('');
  const [resolvingLink, setResolvingLink] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [pinResolvedFrom, setPinResolvedFrom] = useState<string | null>(
    prefillLocation ? 'Pre-filled from your detected location' : null,
  );
  const [showManualCoords, setShowManualCoords] = useState(false);
  const [latText, setLatText] = useState(
    prefillLocation ? prefillLocation.lat.toFixed(6) : '',
  );
  const [lngText, setLngText] = useState(
    prefillLocation ? prefillLocation.lng.toFixed(6) : '',
  );

  // Step 1: Nearby public transit selector (auto-loaded from free OSM Overpass endpoint)
  const [nearbyStations, setNearbyStations] = useState<NearbyTransitCandidate[]>([]);
  const [selectedStationIds, setSelectedStationIds] = useState<string[]>([]);
  const [nearbyLoading, setNearbyLoading] = useState(false);
  const [nearbyRadiusMeters, setNearbyRadiusMeters] = useState(3500);
  const [nearbyFallbackUsed, setNearbyFallbackUsed] = useState(false);
  const [nearbyUnavailable, setNearbyUnavailable] = useState(false);
  const [nearbyRefreshTick, setNearbyRefreshTick] = useState(0);
  const [showAllNearbyStations, setShowAllNearbyStations] = useState(false);
  const [customTransitLandmark, setCustomTransitLandmark] = useState('');

  // Step 2: Student Reality Check
  const [budgetTier, setBudgetTier] = useState<BudgetTier>('under_200');
  const [bestTimeToVisit, setBestTimeToVisit] = useState('5:00 PM – 6:30 PM');
  const [modes, setModes] = useState<TravelMode[]>(['bike']);
  const [transitNote, setTransitNote] = useState('');
  const [accessibilityNote, setAccessibilityNote] = useState('');
  const [safetyWarning, setSafetyWarning] = useState('');
  const [showSurvivalFields, setShowSurvivalFields] = useState(false);
  const [returnDeadline, setReturnDeadline] = useState('');
  const [roundTripBudgetPp, setRoundTripBudgetPp] = useState('');
  const [mobileSignal, setMobileSignal] = useState<MobileSignal | ''>('');
  const [shadeSeating, setShadeSeating] = useState<ShadeSeating | ''>('');
  const [waterWashroom, setWaterWashroom] = useState<WaterWashroom | ''>('');
  const [sunsetSafety, setSunsetSafety] = useState<SunsetSafety | ''>('');
  const [seasonStatusNote, setSeasonStatusNote] = useState('');
  const [quickTags, setQuickTags] = useState<string[]>([]);

  // Step 3: Story, WebP Compressed Photo & Safety Confirmation
  const [summary, setSummary] = useState('');
  const [description, setDescription] = useState('');
  const [compressedPhoto, setCompressedPhoto] = useState<CompressedImageResult | null>(null);
  const [rawPhotoFile, setRawPhotoFile] = useState<File | null>(null);
  const [cropTargetFile, setCropTargetFile] = useState<File | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [checkpoints, setCheckpoints] = useState<SpotCheckpoint[]>([]);
  const [confirmedNotTrespassing, setConfirmedNotTrespassing] = useState(false);

  const hasCoords = latText.trim().length > 0 && lngText.trim().length > 0;
  const parsedLat = hasCoords ? Number(latText) : Number.NaN;
  const parsedLng = hasCoords ? Number(lngText) : Number.NaN;
  const hasValidPin =
    Number.isFinite(parsedLat) &&
    parsedLat >= -90 &&
    parsedLat <= 90 &&
    Number.isFinite(parsedLng) &&
    parsedLng >= -180 &&
    parsedLng <= 180;

  const pinLookupKey = hasValidPin
    ? `${parsedLat.toFixed(4)},${parsedLng.toFixed(4)}:${nearbyRefreshTick}`
    : '';

  useEffect(() => {
    if (!hasValidPin || !pinLookupKey) {
      setNearbyStations([]);
      setSelectedStationIds([]);
      setNearbyUnavailable(false);
      setNearbyFallbackUsed(false);
      setNearbyLoading(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setNearbyLoading(true);
      setNearbyUnavailable(false);
      setShowAllNearbyStations(false);

      const reqTimeout = window.setTimeout(() => controller.abort(), 11_000);
      fetch(
        `/api/transit/nearby?lat=${encodeURIComponent(parsedLat.toFixed(6))}&lng=${encodeURIComponent(parsedLng.toFixed(6))}&radius=3500`,
        { signal: controller.signal },
      )
        .then(async (res) => {
          if (!res.ok) throw new Error('Nearby lookup failed');
          return (await res.json()) as {
            stations?: NearbyTransitCandidate[];
            radiusMeters?: number;
            fallbackUsed?: boolean;
            unavailable?: boolean;
          };
        })
        .then((payload) => {
          if (controller.signal.aborted) return;
          const list = Array.isArray(payload.stations) ? payload.stations : [];
          setNearbyStations(list);
          setNearbyRadiusMeters(payload.radiusMeters ?? 3500);
          setNearbyFallbackUsed(Boolean(payload.fallbackUsed));
          setNearbyUnavailable(Boolean(payload.unavailable));
          // Pre-select up to the 4 nearest stations so spotters just uncheck anything irrelevant
          setSelectedStationIds(list.slice(0, 4).map((s) => s.osmId));
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setNearbyStations([]);
            setSelectedStationIds([]);
            setNearbyUnavailable(true);
          }
        })
        .finally(() => {
          window.clearTimeout(reqTimeout);
          if (!controller.signal.aborted) {
            setNearbyLoading(false);
          }
        });
    }, 350);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinLookupKey]);

  const duplicates = useMemo(() => {
    const trimmedName = name.trim();
    if (!hasValidPin && trimmedName.length < 3) return [];
    return findPotentialDuplicates(
      {
        name: trimmedName,
        lat: hasValidPin ? parsedLat : Number.NaN,
        lng: hasValidPin ? parsedLng : Number.NaN,
        regionId: defaultRegionId,
      },
      existingSpots,
    );
  }, [hasValidPin, parsedLat, parsedLng, name, defaultRegionId, existingSpots]);

  async function handleResolveMapsLink(rawUrl?: string) {
    const target = (rawUrl ?? mapsLink).trim();
    if (!target) {
      setLinkError('Paste a Google Maps link (full URL, maps.app.goo.gl, or geo: link).');
      return;
    }

    setLinkError(null);
    setError(null);

    // Try fast client-side extraction first for full URLs / geo: links
    const localMatch = extractCoordsFromMapsInput(target);
    if (localMatch) {
      setLatText(localMatch.lat.toFixed(6));
      setLngText(localMatch.lng.toFixed(6));
      setPinResolvedFrom(
        localMatch.source === 'geo'
          ? 'Resolved from geo: link'
          : localMatch.source === 'place_pin'
            ? 'Exact Google Maps pin found'
            : localMatch.source === 'raw_coords'
              ? 'Coordinates parsed'
              : 'Resolved from Google Maps URL',
      );
      return;
    }

    // Call server-side SSRF-safe resolver for shortened maps.app.goo.gl / goo.gl/maps links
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
        setPinResolvedFrom(null);
        setLinkError(
          data?.error ??
            'Could not extract coordinates from that link. Try copying the full URL or enter coordinates manually.',
        );
        return;
      }
      setLatText(data.lat.toFixed(6));
      setLngText(data.lng.toFixed(6));
      setPinResolvedFrom(
        data.redirected ? 'Expanded short Google Maps link' : 'Resolved from Google Maps link',
      );
    } catch {
      setPinResolvedFrom(null);
      setLinkError('Could not reach the server to expand that link. Please try again.');
    } finally {
      setResolvingLink(false);
    }
  }

  function toggleMode(mode: TravelMode) {
    setModes((prev) =>
      prev.includes(mode)
        ? prev.length > 1
          ? prev.filter((m) => m !== mode)
          : prev
        : [...prev, mode],
    );
  }

  function toggleNearbyStation(osmId: string) {
    setSelectedStationIds((prev) =>
      prev.includes(osmId) ? prev.filter((id) => id !== osmId) : [...prev, osmId],
    );
  }

  function handleNextFromStep1() {
    if (name.trim().length < 3) {
      setError('Enter a spot name (at least 3 characters).');
      return;
    }
    if (locality.trim().length < 2) {
      setError('Enter the locality or nearest landmark.');
      return;
    }
    if (!hasValidPin) {
      setError('Paste a Google Maps link and locate the pin (or enter coordinates manually).');
      return;
    }
    setError(null);
    setStep(2);
  }

  function handleNextFromStep2() {
    if (bestTimeToVisit.trim().length < 2) {
      setError('Add a best time to visit.');
      return;
    }
    if (transitNote.trim().length < 4) {
      setError('Add a brief transit note (e.g., local train, bus, or bike route).');
      return;
    }
    setError(null);
    setStep(3);
  }

  function handlePhotoSelected(file: File) {
    setError(null);
    if (!isSupportedImageFile(file)) {
      setError('Choose a JPG, PNG, or WebP image.');
      return;
    }
    setCropTargetFile(file);
  }

  function handleCropApplied(result: CompressedImageResult, sourceFile: File) {
    setCompressing(false);
    setRawPhotoFile(sourceFile);
    setCompressedPhoto(result);
    setCropTargetFile(null);
  }

  async function handleFinalSubmit() {
    if (!profile) {
      openAuthPrompt('Sign in with Google to send this spot to the moderation queue.');
      return;
    }

    const regionSlug =
      regions.find((r) => r.id === defaultRegionId)?.slug ?? regions[0]?.slug ?? undefined;

    for (let i = 0; i < checkpoints.length; i += 1) {
      const cp = checkpoints[i];
      const hasTitle = cp.title.trim().length > 0;
      const hasInst = cp.instruction.trim().length > 0;
      if (hasTitle !== hasInst) {
        setError(`Checkpoint Step ${i + 1} needs both a title and a 1-line instruction.`);
        return;
      }
    }

    const chosenStations = nearbyStations
      .filter((s) => selectedStationIds.includes(s.osmId))
      .slice(0, 12)
      .map((s) => ({
        osmId: s.osmId,
        name: s.name,
        stationType: s.stationType,
        lat: s.lat,
        lng: s.lng,
        locality: s.locality,
        operator: s.operator,
        network: s.network,
      }));

    const parsed = spotSubmissionSchema.safeParse({
      name,
      summary,
      description,
      locality,
      categorySlug,
      regionSlug,
      lat: parsedLat,
      lng: parsedLng,
      budgetTier,
      bestTimeToVisit,
      recommendedModes: modes,
      transitNote,
      selectedStations: chosenStations.length > 0 ? chosenStations : undefined,
      customTransitLandmark: customTransitLandmark.trim() || undefined,
      accessibilityNote: accessibilityNote.trim() || undefined,
      safetyWarning: safetyWarning.trim() || undefined,
      returnDeadline: returnDeadline.trim() || null,
      roundTripBudgetPp: roundTripBudgetPp.trim() || null,
      mobileSignal: mobileSignal || null,
      shadeSeating: shadeSeating || null,
      waterWashroom: waterWashroom || null,
      sunsetSafety: sunsetSafety || null,
      seasonStatusNote: seasonStatusNote.trim() || null,
      quickTags: quickTags.length > 0 ? normalizeQuickTags(quickTags) : undefined,
      photo: compressedPhoto
        ? {
            dataUrl: compressedPhoto.dataUrl,
            width: compressedPhoto.width,
            height: compressedPhoto.height,
          }
        : undefined,
      checkpoints: normalizeCheckpoints(checkpoints),
      confirmedNotTrespassing,
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Please check the highlighted fields.');
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const response = await authFetch('/api/spots', {
        method: 'POST',
        body: JSON.stringify(parsed.data),
      });
      if (response.status === 401) {
        openAuthPrompt('Your session expired. Sign in again to submit this spot.');
        return;
      }
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? 'Could not submit this spot right now.');
      }
      const data = (await response.json()) as { item: Spot };
      onCreateSubmission(data.item);
      setSubmittedName(data.item.name);
      setCompressedPhoto(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit this spot right now.');
    } finally {
      setSubmitting(false);
    }
  }

  if (submittedName) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center sm:px-6">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#B8FF2C] text-[#0B0D0E]">
          <Check className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="mt-5 font-display text-3xl font-bold text-[#F3F5F7]">
          Sent to Moderation Queue
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-[#A8B1BC]">
          <span className="font-semibold text-[#F3F5F7]">{submittedName}</span> is saved as pending
          review. Once a campus moderator approves it, it will appear in the public feed and map.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={onViewSubmissions}
            className="min-h-[44px] rounded-lg bg-[#B8FF2C] px-5 py-2.5 text-sm font-semibold text-[#0B0D0E] cursor-pointer"
          >
            View My Submissions
          </button>
          <button
            type="button"
            onClick={() => {
              setSubmittedName(null);
              setStep(1);
              setName('');
              setSummary('');
              setDescription('');
              setLocality('');
              setMapsLink('');
              setLatText('');
              setLngText('');
              setPinResolvedFrom(null);
              setLinkError(null);
              setNearbyStations([]);
              setSelectedStationIds([]);
              setCustomTransitLandmark('');
              setTransitNote('');
              setShowSurvivalFields(false);
              setReturnDeadline('');
              setRoundTripBudgetPp('');
              setMobileSignal('');
              setShadeSeating('');
              setWaterWashroom('');
              setSunsetSafety('');
              setSeasonStatusNote('');
              setQuickTags([]);
              setCompressedPhoto(null);
              setCheckpoints([]);
              setConfirmedNotTrespassing(false);
            }}
            className="min-h-[44px] rounded-lg border border-[#323942] px-5 py-2.5 text-sm font-medium text-[#F3F5F7] cursor-pointer"
          >
            Submit Another
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 pb-24 pt-8 sm:px-6 lg:pb-16">
      <h1 className="font-display text-3xl font-bold text-[#F3F5F7] sm:text-4xl">
        Submit a Spot
      </h1>
      <p className="mt-2 text-sm text-[#A8B1BC]">
        All community submissions enter a moderation queue before appearing in the public feed.
      </p>

      {/* Step progress indicator */}
      <ol className="mt-8 grid grid-cols-3 gap-3 border-b border-[#23282E] pb-6">
        {[
          { num: 1, label: '1. Basics & Pin' },
          { num: 2, label: '2. Student Reality' },
          { num: 3, label: '3. Story & Safety' },
        ].map((item) => {
          const isCurrent = step === item.num;
          const isDone = step > item.num;
          return (
            <li
              key={item.num}
              className={`border-b-2 pb-2 text-xs sm:text-sm font-medium transition-colors ${
                isCurrent
                  ? 'border-[#B8FF2C] text-[#F3F5F7]'
                  : isDone
                    ? 'border-[#B8FF2C]/40 text-[#B8FF2C]'
                    : 'border-[#23282E] text-[#848E9A]'
              }`}
            >
              {item.label}
            </li>
          );
        })}
      </ol>

      <div className="mt-8 rounded-2xl border border-[#23282E] bg-[#15181B] p-6 sm:p-8 space-y-6">
        {step === 1 && (
          <>
            <div>
              <label htmlFor="spot-name" className="block text-sm font-medium text-[#F3F5F7] mb-2">
                Spot name
              </label>
              <input
                id="spot-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Sunset Point near Potheri Lake"
                className="h-11 w-full rounded-lg border border-[#23282E] bg-[#0B0D0E] px-3.5 text-sm text-[#F3F5F7] placeholder:text-[#64707D]"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="spot-category" className="block text-sm font-medium text-[#F3F5F7] mb-2">
                  Primary category
                </label>
                <select
                  id="spot-category"
                  value={categorySlug}
                  onChange={(e) => setCategorySlug(e.target.value)}
                  className="h-11 w-full rounded-lg border border-[#23282E] bg-[#0B0D0E] px-3 text-sm text-[#F3F5F7]"
                >
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.slug}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="spot-locality" className="block text-sm font-medium text-[#F3F5F7] mb-2">
                  Locality / landmark
                </label>
                <input
                  id="spot-locality"
                  type="text"
                  value={locality}
                  onChange={(e) => setLocality(e.target.value)}
                  placeholder="e.g., Guduvanchery East"
                  className="h-11 w-full rounded-lg border border-[#23282E] bg-[#0B0D0E] px-3.5 text-sm text-[#F3F5F7] placeholder:text-[#64707D]"
                />
              </div>
            </div>

            {/* Google Maps Link Resolver */}
            <div className="space-y-3 rounded-xl border border-[#23282E] bg-[#0B0D0E] p-4 sm:p-5">
              <div>
                <label
                  htmlFor="spot-maps-link"
                  className="flex items-center gap-2 text-sm font-medium text-[#F3F5F7]"
                >
                  <Link2 className="h-4 w-4 text-[#B8FF2C]" aria-hidden="true" />
                  <span>Google Maps Link</span>
                </label>
                <p className="mt-1 text-xs text-[#848E9A]">
                  Paste a shared Google Maps URL, shortened <span className="font-mono">maps.app.goo.gl</span> link, or <span className="font-mono">geo:</span> link.
                </p>
              </div>

              <div className="flex flex-col gap-2.5 sm:flex-row">
                <input
                  id="spot-maps-link"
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
                  placeholder="https://maps.app.goo.gl/... or https://www.google.com/maps/place/..."
                  className="h-11 flex-1 rounded-lg border border-[#23282E] bg-[#15181B] px-3.5 text-sm text-[#F3F5F7] placeholder:text-[#64707D] focus:border-[#B8FF2C] focus:outline-none"
                />
                <button
                  type="button"
                  disabled={resolvingLink}
                  onClick={() => void handleResolveMapsLink()}
                  className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#B8FF2C] px-4 text-xs font-semibold text-[#0B0D0E] hover:bg-[#C9FF59] disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{resolvingLink ? 'Resolving...' : 'Locate Pin'}</span>
                </button>
              </div>

              {linkError && (
                <p role="alert" className="text-xs font-medium text-[#FF5E3A]">
                  {linkError}
                </p>
              )}

              {hasValidPin && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#B8FF2C]/35 bg-[#B8FF2C]/8 px-3.5 py-2.5">
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 text-xs font-semibold text-[#B8FF2C]">
                      <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{pinResolvedFrom ?? 'Pin coordinates ready'}</span>
                    </p>
                    <p className="mt-0.5 text-xs text-[#D4DAE2] font-mono-tabular">
                      {formatCoordinates(parsedLat, parsedLng)}
                    </p>
                  </div>
                  <a
                    href={buildDirectionsUrl(parsedLat, parsedLng, name.trim() || undefined)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#F3F5F7] hover:text-[#B8FF2C] whitespace-nowrap"
                  >
                    <span>Verify on Maps</span>
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                </div>
              )}

              {/* Nearby Public Transit Auto-Discovery */}
              {hasValidPin && (
                <div className="space-y-3 rounded-lg border border-[#23282E] bg-[#15181B] p-3.5 sm:p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 text-xs font-semibold text-[#F3F5F7]">
                        <TrainFront className="h-3.5 w-3.5 text-[#38BDF8]" aria-hidden="true" />
                        <span>Nearby Metro, Local Train &amp; Railway Stations</span>
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#848E9A]">
                        Auto-detected from OpenStreetMap within {(nearbyRadiusMeters / 1000).toFixed(1)} km
                        {nearbyFallbackUsed ? ' (expanded to 5 km)' : ''}. Select stations students should use.
                      </p>
                    </div>
                    {!nearbyLoading && (
                      <button
                        type="button"
                        onClick={() => setNearbyRefreshTick((n) => n + 1)}
                        className="inline-flex min-h-[30px] items-center gap-1 rounded-md border border-[#323942] bg-[#0B0D0E] px-2.5 text-[11px] font-medium text-[#A8B1BC] hover:border-[#38BDF8] hover:text-[#F3F5F7] cursor-pointer whitespace-nowrap"
                      >
                        <RefreshCw className="h-3 w-3" aria-hidden="true" />
                        <span>Refresh</span>
                      </button>
                    )}
                  </div>

                  {nearbyLoading ? (
                    <div className="space-y-2" aria-live="polite">
                      <div className="h-10 rounded-lg border border-[#23282E] bg-[#0B0D0E] animate-pulse" />
                      <div className="h-10 rounded-lg border border-[#23282E] bg-[#0B0D0E] animate-pulse" />
                    </div>
                  ) : nearbyStations.length === 0 ? (
                    <p className="rounded-lg border border-[#23282E] bg-[#0B0D0E] px-3 py-2.5 text-xs text-[#A8B1BC]">
                      {nearbyUnavailable
                        ? 'Live station lookup is temporarily unavailable — you can still add a local stop below or let moderators refresh after submit.'
                        : 'No metro or railway stations found within 5 km — add a local bus stop or landmark below if helpful.'}
                    </p>
                  ) : (
                    <div className="space-y-2">
                      <ul className="space-y-1.5">
                        {(showAllNearbyStations ? nearbyStations : nearbyStations.slice(0, 6)).map(
                          (station) => {
                            const checked = selectedStationIds.includes(station.osmId);
                            const typeColor: Record<StationType, string> = {
                              metro: 'text-[#38BDF8]',
                              suburban_train: 'text-[#A78BFA]',
                              railway: 'text-[#F59E0B]',
                            };
                            return (
                              <li key={station.osmId}>
                                <label
                                  className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 transition-colors ${
                                    checked
                                      ? 'border-[#B8FF2C]/50 bg-[#B8FF2C]/8'
                                      : 'border-[#23282E] bg-[#0B0D0E] hover:border-[#323942]'
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleNearbyStation(station.osmId)}
                                    className="h-4 w-4 shrink-0 accent-[#B8FF2C] cursor-pointer"
                                  />
                                  {station.stationType === 'metro' ? (
                                    <TrainFront className={`h-3.5 w-3.5 shrink-0 ${typeColor[station.stationType]}`} aria-hidden="true" />
                                  ) : station.stationType === 'suburban_train' ? (
                                    <TramFront className={`h-3.5 w-3.5 shrink-0 ${typeColor[station.stationType]}`} aria-hidden="true" />
                                  ) : (
                                    <TrainTrack className={`h-3.5 w-3.5 shrink-0 ${typeColor[station.stationType]}`} aria-hidden="true" />
                                  )}
                                  <span className="min-w-0 flex-1 text-xs">
                                    <span className="font-semibold text-[#F3F5F7]">{station.name}</span>
                                    <span className="text-[#848E9A]"> · </span>
                                    <span className={typeColor[station.stationType]}>
                                      {STATION_TYPE_LABELS[station.stationType]}
                                    </span>
                                    <span className="font-mono-tabular text-[#A8B1BC]">
                                      {' '}
                                      ({formatTransitDistance(station.distanceMeters)} · ~{station.walkMinutesEst} min walk
                                      {station.distanceMeters >= 1000 ? ` · ~${station.autoMinutesEst} min auto` : ''})
                                    </span>
                                  </span>
                                </label>
                              </li>
                            );
                          },
                        )}
                      </ul>
                      {nearbyStations.length > 6 && (
                        <button
                          type="button"
                          onClick={() => setShowAllNearbyStations((prev) => !prev)}
                          className="text-[11px] font-medium text-[#38BDF8] hover:text-[#7DD3FC] cursor-pointer"
                        >
                          {showAllNearbyStations
                            ? 'Show fewer stations'
                            : `Show ${nearbyStations.length - 6} more nearby stations`}
                        </button>
                      )}
                    </div>
                  )}

                  <div className="pt-1">
                    <label
                      htmlFor="spot-custom-transit"
                      className="block text-[11px] font-medium text-[#A8B1BC] mb-1"
                    >
                      Optional local bus stop / halt / landmark not on the map
                    </label>
                    <input
                      id="spot-custom-transit"
                      type="text"
                      maxLength={120}
                      value={customTransitLandmark}
                      onChange={(e) => setCustomTransitLandmark(e.target.value)}
                      placeholder="e.g., Ashok Nagar bus stop or small local halt"
                      className="h-9 w-full rounded-lg border border-[#23282E] bg-[#0B0D0E] px-3 text-xs text-[#F3F5F7] placeholder:text-[#64707D] focus:border-[#B8FF2C] focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {/* Collapsible manual lat/lng fallback */}
              <div className="pt-1">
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
                  <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="spot-lat" className="block text-xs font-medium text-[#A8B1BC] mb-1.5">
                        Latitude
                      </label>
                      <input
                        id="spot-lat"
                        type="number"
                        step="any"
                        placeholder="e.g., 12.8230"
                        value={latText}
                        onChange={(e) => {
                          setLatText(e.target.value);
                          setPinResolvedFrom('Entered manually');
                        }}
                        className="h-10 w-full rounded-lg border border-[#23282E] bg-[#15181B] px-3 text-sm font-mono-tabular text-[#F3F5F7] placeholder:text-[#64707D]"
                      />
                    </div>
                    <div>
                      <label htmlFor="spot-lng" className="block text-xs font-medium text-[#A8B1BC] mb-1.5">
                        Longitude
                      </label>
                      <input
                        id="spot-lng"
                        type="number"
                        step="any"
                        placeholder="e.g., 80.0444"
                        value={lngText}
                        onChange={(e) => {
                          setLngText(e.target.value);
                          setPinResolvedFrom('Entered manually');
                        }}
                        className="h-10 w-full rounded-lg border border-[#23282E] bg-[#15181B] px-3 text-sm font-mono-tabular text-[#F3F5F7] placeholder:text-[#64707D]"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>

            {duplicates.length > 0 && (
              <div className="space-y-3 rounded-xl border border-[#FF5E3A]/45 bg-[#FF5E3A]/10 p-4 text-sm text-[#F3F5F7]">
                <div>
                  <p className="font-semibold text-[#FF5E3A]">
                    Likely duplicate spotted
                  </p>
                  <p className="mt-0.5 text-xs text-[#E7CFC8]">
                    {duplicates[0].reason === 'both'
                      ? `Within ${duplicates[0].distanceMeters} m and similar name in this city.`
                      : duplicates[0].reason === 'distance'
                        ? `Located ${duplicates[0].distanceMeters} m away from an existing pin.`
                        : 'Very similar name already exists in this city.'}
                  </p>
                </div>
                <div className="space-y-2">
                  {duplicates.slice(0, 2).map((match) => (
                    <div
                      key={match.spot.id}
                      className="flex flex-col justify-between gap-2.5 rounded-lg border border-[#23282E] bg-[#0B0D0E] p-3 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[#F3F5F7]">
                          {match.spot.name}
                        </p>
                        <p className="truncate text-xs text-[#848E9A] font-mono-tabular">
                          {match.spot.locality}
                          {match.distanceMeters >= 0 ? ` · ${match.distanceMeters} m away` : ''}
                        </p>
                      </div>
                      {match.spot.publishStatus === 'published' && (
                        <button
                          type="button"
                          onClick={() => {
                            if (onOpenSpot) {
                              onOpenSpot(match.spot.slug);
                            } else {
                              window.location.assign(`/spots/${encodeURIComponent(match.spot.slug)}`);
                            }
                          }}
                          className="inline-flex min-h-[36px] shrink-0 items-center justify-center rounded-lg bg-[#B8FF2C] px-3 py-1.5 text-xs font-semibold text-[#0B0D0E] hover:bg-[#C9FF59] cursor-pointer whitespace-nowrap"
                        >
                          Already Listed — Add a Review / Check-In Instead
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        {step === 2 && (
          <>
            <div>
              <p className="text-sm font-medium text-[#F3F5F7] mb-2">Estimated spend per person</p>
              <div className="flex flex-wrap gap-2">
                {(Object.keys(BUDGET_LABELS) as BudgetTier[]).map((tier) => (
                  <button
                    key={tier}
                    type="button"
                    onClick={() => setBudgetTier(tier)}
                    className={`min-h-[40px] rounded-lg px-3.5 py-2 text-sm font-medium cursor-pointer ${
                      budgetTier === tier
                        ? 'bg-[#B8FF2C] text-[#0B0D0E]'
                        : 'border border-[#23282E] bg-[#0B0D0E] text-[#A8B1BC]'
                    }`}
                  >
                    {BUDGET_LABELS[tier]}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="text-sm font-medium text-[#F3F5F7] mb-2">Best travel modes from campus</p>
              <div className="flex flex-wrap gap-2">
                {(Object.keys(TRAVEL_MODE_LABELS) as TravelMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => toggleMode(mode)}
                    className={`min-h-[40px] rounded-lg px-3.5 py-2 text-sm font-medium cursor-pointer ${
                      modes.includes(mode)
                        ? 'bg-[#B8FF2C] text-[#0B0D0E]'
                        : 'border border-[#23282E] bg-[#0B0D0E] text-[#A8B1BC]'
                    }`}
                  >
                    {TRAVEL_MODE_LABELS[mode]}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="best-time" className="block text-sm font-medium text-[#F3F5F7] mb-2">
                Best time to visit
              </label>
              <input
                id="best-time"
                type="text"
                value={bestTimeToVisit}
                onChange={(e) => setBestTimeToVisit(e.target.value)}
                className="h-11 w-full rounded-lg border border-[#23282E] bg-[#0B0D0E] px-3.5 text-sm text-[#F3F5F7]"
              />
            </div>

            <div>
              <label htmlFor="transit-note" className="block text-sm font-medium text-[#F3F5F7] mb-2">
                Transit note from KTR
              </label>
              <input
                id="transit-note"
                type="text"
                value={transitNote}
                onChange={(e) => setTransitNote(e.target.value)}
                placeholder="e.g., 15 min ride via GST service road or local train to Tambaram"
                className="h-11 w-full rounded-lg border border-[#23282E] bg-[#0B0D0E] px-3.5 text-sm text-[#F3F5F7] placeholder:text-[#64707D]"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="access-note" className="block text-sm font-medium text-[#F3F5F7] mb-2">
                  Accessibility (optional)
                </label>
                <input
                  id="access-note"
                  type="text"
                  value={accessibilityNote}
                  onChange={(e) => setAccessibilityNote(e.target.value)}
                  placeholder="Step-free, rocky trail, etc."
                  className="h-11 w-full rounded-lg border border-[#23282E] bg-[#0B0D0E] px-3.5 text-sm text-[#F3F5F7] placeholder:text-[#64707D]"
                />
              </div>
              <div>
                <label htmlFor="safety-note" className="block text-sm font-medium text-[#F3F5F7] mb-2">
                  Safety warning (optional)
                </label>
                <input
                  id="safety-note"
                  type="text"
                  value={safetyWarning}
                  onChange={(e) => setSafetyWarning(e.target.value)}
                  placeholder="Dark after 7 PM, slippery rocks..."
                  className="h-11 w-full rounded-lg border border-[#23282E] bg-[#0B0D0E] px-3.5 text-sm text-[#F3F5F7] placeholder:text-[#64707D]"
                />
              </div>
            </div>

            {/* Optional Potheri → Spot → Back Survival Details */}
            <div className="rounded-xl border border-[#23282E] bg-[#0B0D0E] p-4">
              <button
                type="button"
                aria-expanded={showSurvivalFields}
                onClick={() => setShowSurvivalFields((prev) => !prev)}
                className="flex w-full items-center justify-between gap-2 text-left cursor-pointer"
              >
                <div>
                  <p className="text-sm font-medium text-[#F3F5F7]">
                    Add Potheri → Spot → Back survival details
                  </p>
                  <p className="mt-0.5 text-xs text-[#848E9A]">
                    Optional: return deadline, round-trip spend, signal, shade, water &amp; quick tags.
                  </p>
                </div>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-[#A8B1BC] transition-transform ${
                    showSurvivalFields ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>

              {showSurvivalFields && (
                <div className="mt-4 space-y-4 border-t border-[#23282E] pt-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor="submit-return-deadline" className="block text-xs font-medium text-[#A8B1BC] mb-1">
                        Return deadline
                      </label>
                      <input
                        id="submit-return-deadline"
                        type="text"
                        maxLength={120}
                        value={returnDeadline}
                        onChange={(e) => setReturnDeadline(e.target.value)}
                        placeholder="e.g., Leave by 5:45 PM for last safe bus"
                        className="h-10 w-full rounded-lg border border-[#23282E] bg-[#15181B] px-3 text-xs text-[#F3F5F7] placeholder:text-[#64707D]"
                      />
                    </div>
                    <div>
                      <label htmlFor="submit-roundtrip-budget" className="block text-xs font-medium text-[#A8B1BC] mb-1">
                        Round-trip budget per person
                      </label>
                      <input
                        id="submit-roundtrip-budget"
                        type="text"
                        maxLength={80}
                        value={roundTripBudgetPp}
                        onChange={(e) => setRoundTripBudgetPp(e.target.value)}
                        placeholder="e.g., Under ₹200/person"
                        className="h-10 w-full rounded-lg border border-[#23282E] bg-[#15181B] px-3 text-xs text-[#F3F5F7] placeholder:text-[#64707D]"
                      />
                    </div>
                    <div>
                      <label htmlFor="submit-mobile-signal" className="block text-xs font-medium text-[#A8B1BC] mb-1">
                        Mobile signal
                      </label>
                      <select
                        id="submit-mobile-signal"
                        value={mobileSignal}
                        onChange={(e) => setMobileSignal(e.target.value as MobileSignal | '')}
                        className="h-10 w-full rounded-lg border border-[#23282E] bg-[#15181B] px-3 text-xs text-[#F3F5F7]"
                      >
                        <option value="">Skip</option>
                        {MOBILE_SIGNAL_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>{opt}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="submit-shade-seating" className="block text-xs font-medium text-[#A8B1BC] mb-1">
                        Shade &amp; seating
                      </label>
                      <select
                        id="submit-shade-seating"
                        value={shadeSeating}
                        onChange={(e) => setShadeSeating(e.target.value as ShadeSeating | '')}
                        className="h-10 w-full rounded-lg border border-[#23282E] bg-[#15181B] px-3 text-xs text-[#F3F5F7]"
                      >
                        <option value="">Skip</option>
                        {SHADE_SEATING_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>{opt}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="submit-water-washroom" className="block text-xs font-medium text-[#A8B1BC] mb-1">
                        Water / washroom
                      </label>
                      <select
                        id="submit-water-washroom"
                        value={waterWashroom}
                        onChange={(e) => setWaterWashroom(e.target.value as WaterWashroom | '')}
                        className="h-10 w-full rounded-lg border border-[#23282E] bg-[#15181B] px-3 text-xs text-[#F3F5F7]"
                      >
                        <option value="">Skip</option>
                        {WATER_WASHROOM_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>{opt}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="submit-sunset-safety" className="block text-xs font-medium text-[#A8B1BC] mb-1">
                        After sunset safety
                      </label>
                      <select
                        id="submit-sunset-safety"
                        value={sunsetSafety}
                        onChange={(e) => setSunsetSafety(e.target.value as SunsetSafety | '')}
                        className="h-10 w-full rounded-lg border border-[#23282E] bg-[#15181B] px-3 text-xs text-[#F3F5F7]"
                      >
                        <option value="">Skip</option>
                        {SUNSET_SAFETY_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>{opt}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="submit-season-status" className="block text-xs font-medium text-[#A8B1BC] mb-1">
                      Right-now / seasonal note (optional)
                    </label>
                    <input
                      id="submit-season-status"
                      type="text"
                      maxLength={220}
                      value={seasonStatusNote}
                      onChange={(e) => setSeasonStatusNote(e.target.value)}
                      placeholder="e.g., Good water level right now; carry extra water"
                      className="h-10 w-full rounded-lg border border-[#23282E] bg-[#15181B] px-3 text-xs text-[#F3F5F7] placeholder:text-[#64707D]"
                    />
                  </div>

                  <div>
                    <p className="text-xs font-medium text-[#A8B1BC] mb-1.5">Quick tags (optional)</p>
                    <div className="flex flex-wrap gap-1.5">
                      {SUGGESTED_QUICK_TAGS.map((tag) => {
                        const active = quickTags.includes(tag);
                        return (
                          <button
                            key={tag}
                            type="button"
                            aria-pressed={active}
                            onClick={() =>
                              setQuickTags((prev) =>
                                active
                                  ? prev.filter((t) => t !== tag)
                                  : prev.length < 10
                                    ? [...prev, tag]
                                    : prev,
                              )
                            }
                            className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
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
              )}
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <div>
              <label htmlFor="spot-summary" className="block text-sm font-medium text-[#F3F5F7] mb-2">
                1-line summary
              </label>
              <input
                id="spot-summary"
                type="text"
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="What makes this place worth the ride in one sentence?"
                className="h-11 w-full rounded-lg border border-[#23282E] bg-[#0B0D0E] px-3.5 text-sm text-[#F3F5F7] placeholder:text-[#64707D]"
              />
            </div>

            <div>
              <label htmlFor="spot-description" className="block text-sm font-medium text-[#F3F5F7] mb-2">
                Honest details &amp; tips
              </label>
              <textarea
                id="spot-description"
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Parking, seating, crowd expectations, best angle for photos..."
                className="w-full rounded-lg border border-[#23282E] bg-[#0B0D0E] p-3.5 text-sm text-[#F3F5F7] placeholder:text-[#64707D]"
              />
            </div>

            <div>
              <label className="flex min-h-[88px] cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[#323942] bg-[#0B0D0E] p-4 text-center hover:border-[#B8FF2C]/60 transition-colors">
                <Upload className="h-5 w-5 text-[#A8B1BC]" aria-hidden="true" />
                <span className="text-sm text-[#F3F5F7]">
                  {compressing
                    ? 'Compressing to WebP...'
                    : compressedPhoto
                      ? 'Replace compressed photo'
                      : 'Attach your own photo (auto-compressed WebP)'}
                </span>
                <span className="text-xs text-[#848E9A]">
                  JPG, PNG, or WebP · resized client-side to max 1200 px and 500 KB before upload.
                </span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      handlePhotoSelected(file);
                    }
                    e.target.value = '';
                  }}
                />
              </label>
              {compressedPhoto && (
                <div className="mt-3 space-y-2">
                  <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-[#23282E] bg-[#0B0D0E]">
                    <img
                      src={compressedPhoto.dataUrl}
                      alt="Compressed upload preview"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-[#B8FF2C] font-mono-tabular">
                      {formatBytes(compressedPhoto.originalBytes)} →{' '}
                      {formatBytes(compressedPhoto.compressedBytes)}{' '}
                      {compressedPhoto.mimeType === 'image/webp' ? 'WebP' : 'JPEG'} ·{' '}
                      {compressedPhoto.width}×{compressedPhoto.height}px
                    </p>
                    {rawPhotoFile && (
                      <button
                        type="button"
                        onClick={() => setCropTargetFile(rawPhotoFile)}
                        className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-[#323942] bg-[#0B0D0E] px-2.5 text-xs font-medium text-[#D4DAE2] hover:border-[#B8FF2C]/60 hover:text-[#B8FF2C] cursor-pointer"
                      >
                        <Crop className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Re-crop</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="border-t border-[#23282E] pt-5">
              <CheckpointsEditor
                checkpoints={checkpoints}
                onChange={setCheckpoints}
                idPrefix="submit-cp"
              />
            </div>

            <label className="flex items-start gap-3 rounded-xl border border-[#23282E] bg-[#0B0D0E] p-4 cursor-pointer">
              <input
                type="checkbox"
                checked={confirmedNotTrespassing}
                onChange={(e) => setConfirmedNotTrespassing(e.target.checked)}
                className="mt-0.5 h-5 w-5 accent-[#B8FF2C] cursor-pointer"
              />
              <span className="text-sm leading-relaxed text-[#D4DAE2]">
                I confirm this location is publicly accessible, safe to recommend, and does not
                involve trespassing on private property, quarries, or railway tracks.
              </span>
            </label>
          </>
        )}

        {error && (
          <p role="alert" className="text-sm font-medium text-[#FF5E3A]">
            {error}
          </p>
        )}

        {/* Step Controls */}
        <div className="flex items-center justify-between border-t border-[#23282E] pt-5">
          {step > 1 ? (
            <button
              type="button"
              onClick={() => {
                setError(null);
                setStep((s) => (s - 1) as 1 | 2 | 3);
              }}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#323942] px-4 py-2 text-sm font-medium text-[#F3F5F7] hover:bg-[#1C2024] cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              <span>Back</span>
            </button>
          ) : (
            <span />
          )}

          {step < 3 ? (
            <button
              type="button"
              onClick={step === 1 ? handleNextFromStep1 : handleNextFromStep2}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[#B8FF2C] px-5 py-2.5 text-sm font-semibold text-[#0B0D0E] hover:bg-[#C9FF59] cursor-pointer"
            >
              <span>Continue</span>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              disabled={submitting || compressing}
              onClick={() => void handleFinalSubmit()}
              className="inline-flex min-h-[44px] items-center rounded-lg bg-[#B8FF2C] px-5 py-2.5 text-sm font-semibold text-[#0B0D0E] hover:bg-[#C9FF59] disabled:opacity-60 cursor-pointer"
            >
              {submitting
                ? 'Submitting...'
                : profile
                  ? 'Submit for Review'
                  : 'Sign in & Submit'}
            </button>
          )}
        </div>
      </div>

      {cropTargetFile && (
        <ImageCropperModal
          file={cropTargetFile}
          initialAspect="16:9"
          onApply={(result) => handleCropApplied(result, cropTargetFile)}
          onSkip={(result) => handleCropApplied(result, cropTargetFile)}
          onCancel={() => setCropTargetFile(null)}
        />
      )}
    </div>
  );
}
