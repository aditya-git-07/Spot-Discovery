import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ExternalLink,
  Link2,
  MapPin,
  Plus,
  Trash2,
} from 'lucide-react';
import type { SpotCheckpoint } from '../../types/spot';
import { getCheckpointOpenPinUrl, moveCheckpoint } from '../../utils/checkpoints';
import { formatCoordinates } from '../../utils/geo';
import { extractCoordsFromMapsInput } from '../../utils/mapsLink';

interface CheckpointsEditorProps {
  checkpoints: SpotCheckpoint[];
  onChange: (next: SpotCheckpoint[]) => void;
  idPrefix?: string;
}

export function CheckpointsEditor({
  checkpoints,
  onChange,
  idPrefix = 'checkpoint',
}: CheckpointsEditorProps) {
  const [resolvingIdx, setResolvingIdx] = useState<number | null>(null);
  const [errorByIdx, setErrorByIdx] = useState<Record<number, string>>({});

  function updateItem(index: number, patch: Partial<SpotCheckpoint>) {
    const next = checkpoints.map((item, idx) =>
      idx === index ? { ...item, ...patch, step_order: idx + 1 } : { ...item, step_order: idx + 1 },
    );
    onChange(next);
  }

  function handleAdd() {
    if (checkpoints.length >= 20) return;
    onChange([
      ...checkpoints,
      {
        step_order: checkpoints.length + 1,
        title: '',
        instruction: '',
        maps_link: '',
        lat: null,
        lng: null,
      },
    ]);
  }

  function handleRemove(index: number) {
    const next = checkpoints
      .filter((_, idx) => idx !== index)
      .map((item, idx) => ({ ...item, step_order: idx + 1 }));
    onChange(next);
    setErrorByIdx({});
  }

  function handleMove(index: number, direction: 'up' | 'down') {
    onChange(moveCheckpoint(checkpoints, index, direction));
    setErrorByIdx({});
  }

  async function handleResolveCheckpointLink(index: number, rawUrl?: string) {
    const target = (rawUrl ?? checkpoints[index]?.maps_link ?? '').trim();
    if (!target) {
      setErrorByIdx((prev) => ({
        ...prev,
        [index]: 'Paste a Google Maps link or geo: link first.',
      }));
      return;
    }

    setErrorByIdx((prev) => {
      const next = { ...prev };
      delete next[index];
      return next;
    });

    const localMatch = extractCoordsFromMapsInput(target);
    if (localMatch) {
      updateItem(index, {
        maps_link: target,
        lat: localMatch.lat,
        lng: localMatch.lng,
      });
      return;
    }

    setResolvingIdx(index);
    try {
      const response = await fetch('/api/resolve-maps-link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: target }),
      });
      const data = (await response.json().catch(() => null)) as
        | { lat?: number; lng?: number; error?: string }
        | null;
      if (!response.ok || typeof data?.lat !== 'number' || typeof data?.lng !== 'number') {
        setErrorByIdx((prev) => ({
          ...prev,
          [index]:
            data?.error ?? 'Could not extract coordinates from that link. Try a full Google Maps URL.',
        }));
        return;
      }
      updateItem(index, {
        maps_link: target,
        lat: data.lat,
        lng: data.lng,
      });
    } catch {
      setErrorByIdx((prev) => ({
        ...prev,
        [index]: 'Could not reach the server to expand that link.',
      }));
    } finally {
      setResolvingIdx(null);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-[#F3F5F7]">
            Route Checkpoints / Landmarks
          </h3>
          <p className="mt-0.5 text-xs text-[#848E9A]">
            Optional turn-by-turn waypoints for hidden or hard-to-find spots (max 20 steps).
          </p>
        </div>
        <button
          type="button"
          onClick={handleAdd}
          disabled={checkpoints.length >= 20}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#B8FF2C]/50 bg-[#0B0D0E] px-3 text-xs font-semibold text-[#B8FF2C] hover:bg-[#B8FF2C]/10 disabled:opacity-50 cursor-pointer whitespace-nowrap"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Add Checkpoint</span>
        </button>
      </div>

      {checkpoints.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[#23282E] bg-[#0B0D0E] px-4 py-4 text-xs text-[#848E9A]">
          No checkpoints added. Easy-to-find spots can leave this empty.
        </p>
      ) : (
        <ol className="space-y-3">
          {checkpoints.map((cp, index) => {
            const hasCoords =
              typeof cp.lat === 'number' &&
              Number.isFinite(cp.lat) &&
              typeof cp.lng === 'number' &&
              Number.isFinite(cp.lng);
            const pinUrl = getCheckpointOpenPinUrl(cp);
            const isResolving = resolvingIdx === index;
            const rowError = errorByIdx[index];

            return (
              <li
                key={`${idPrefix}-${index}`}
                className="rounded-xl border border-[#23282E] bg-[#0B0D0E] p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-xs font-semibold text-[#B8FF2C] font-mono-tabular">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full border border-[#B8FF2C]/50 bg-[#B8FF2C]/10 text-[11px]">
                      {index + 1}
                    </span>
                    <span className="font-sans text-[#D4DAE2]">Step {index + 1}</span>
                  </span>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleMove(index, 'up')}
                      disabled={index === 0}
                      aria-label={`Move step ${index + 1} up`}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#23282E] text-[#A8B1BC] hover:text-[#F3F5F7] disabled:opacity-35 cursor-pointer"
                    >
                      <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMove(index, 'down')}
                      disabled={index === checkpoints.length - 1}
                      aria-label={`Move step ${index + 1} down`}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#23282E] text-[#A8B1BC] hover:text-[#F3F5F7] disabled:opacity-35 cursor-pointer"
                    >
                      <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemove(index)}
                      aria-label={`Remove step ${index + 1}`}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#23282E] text-[#848E9A] hover:border-[#FF5E3A]/50 hover:text-[#FF5E3A] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor={`${idPrefix}-title-${index}`}
                      className="block text-[11px] font-medium text-[#A8B1BC] mb-1"
                    >
                      Landmark title
                    </label>
                    <input
                      id={`${idPrefix}-title-${index}`}
                      type="text"
                      maxLength={80}
                      value={cp.title}
                      onChange={(e) => updateItem(index, { title: e.target.value })}
                      placeholder="e.g., Tirusulam Quarry Entry Gate"
                      className="h-10 w-full rounded-lg border border-[#23282E] bg-[#15181B] px-3 text-sm text-[#F3F5F7] placeholder:text-[#64707D] focus:border-[#B8FF2C] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor={`${idPrefix}-instruction-${index}`}
                      className="block text-[11px] font-medium text-[#A8B1BC] mb-1"
                    >
                      1-line instruction
                    </label>
                    <input
                      id={`${idPrefix}-instruction-${index}`}
                      type="text"
                      maxLength={220}
                      value={cp.instruction}
                      onChange={(e) => updateItem(index, { instruction: e.target.value })}
                      placeholder="Take the narrow left lane beside the chai stall"
                      className="h-10 w-full rounded-lg border border-[#23282E] bg-[#15181B] px-3 text-sm text-[#F3F5F7] placeholder:text-[#64707D] focus:border-[#B8FF2C] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <label
                    htmlFor={`${idPrefix}-link-${index}`}
                    className="flex items-center gap-1.5 text-[11px] font-medium text-[#A8B1BC]"
                  >
                    <Link2 className="h-3 w-3 text-[#B8FF2C]" aria-hidden="true" />
                    <span>Google Maps link (optional)</span>
                  </label>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      id={`${idPrefix}-link-${index}`}
                      type="url"
                      value={cp.maps_link ?? ''}
                      onChange={(e) => {
                        const value = e.target.value;
                        updateItem(index, {
                          maps_link: value,
                          ...(value.trim() === '' ? { lat: null, lng: null } : {}),
                        });
                        if (rowError) {
                          setErrorByIdx((prev) => {
                            const next = { ...prev };
                            delete next[index];
                            return next;
                          });
                        }
                      }}
                      onPaste={(e) => {
                        const pasted = e.clipboardData.getData('text').trim();
                        if (pasted) {
                          updateItem(index, { maps_link: pasted });
                          window.setTimeout(() => {
                            void handleResolveCheckpointLink(index, pasted);
                          }, 0);
                        }
                      }}
                      placeholder="https://maps.app.goo.gl/... or full pin URL"
                      className="h-10 flex-1 rounded-lg border border-[#23282E] bg-[#15181B] px-3 text-xs text-[#F3F5F7] placeholder:text-[#64707D] focus:border-[#B8FF2C] focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={isResolving}
                      onClick={() => void handleResolveCheckpointLink(index)}
                      className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[#323942] bg-[#15181B] px-3 text-xs font-semibold text-[#F3F5F7] hover:border-[#B8FF2C]/60 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                    >
                      <MapPin className="h-3.5 w-3.5 text-[#B8FF2C]" aria-hidden="true" />
                      <span>{isResolving ? 'Resolving...' : 'Locate Pin'}</span>
                    </button>
                  </div>

                  {rowError && (
                    <p role="alert" className="text-xs font-medium text-[#FF5E3A]">
                      {rowError}
                    </p>
                  )}

                  {(hasCoords || pinUrl) && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 text-[#B8FF2C] font-mono-tabular">
                        <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          {hasCoords
                            ? formatCoordinates(cp.lat as number, cp.lng as number)
                            : 'Pin link attached'}
                        </span>
                      </span>
                      {pinUrl && (
                        <a
                          href={pinUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-[#A8B1BC] hover:text-[#B8FF2C] whitespace-nowrap"
                        >
                          <span>Verify pin</span>
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
