import { useEffect, useState } from 'react';
import { Check, MessageSquarePlus } from 'lucide-react';
import type { GuestTipType } from '../../types/spot';
import { GUEST_TIP_META, GUEST_TIP_TYPES } from '../../utils/survival';

interface GuestTipWidgetProps {
  spotId: string;
}

const TIP_BUTTON_STYLES: Record<
  'lime' | 'coral' | 'amber' | 'slate',
  { idle: string; active: string }
> = {
  lime: {
    idle: 'border-[#23282E] bg-[#0B0D0E] text-[#D4DAE2] hover:border-[#B8FF2C]/60 hover:text-[#B8FF2C]',
    active: 'border-[#B8FF2C] bg-[#B8FF2C]/15 text-[#B8FF2C]',
  },
  coral: {
    idle: 'border-[#23282E] bg-[#0B0D0E] text-[#D4DAE2] hover:border-[#FF5E3A]/60 hover:text-[#FF5E3A]',
    active: 'border-[#FF5E3A] bg-[#FF5E3A]/15 text-[#FF5E3A]',
  },
  amber: {
    idle: 'border-[#23282E] bg-[#0B0D0E] text-[#D4DAE2] hover:border-[#F59E0B]/60 hover:text-[#FBBF24]',
    active: 'border-[#F59E0B] bg-[#F59E0B]/15 text-[#FBBF24]',
  },
  slate: {
    idle: 'border-[#23282E] bg-[#0B0D0E] text-[#D4DAE2] hover:border-[#4B5563] hover:text-[#F3F5F7]',
    active: 'border-[#64707D] bg-[#23282E] text-[#F3F5F7]',
  },
};

export function GuestTipWidget({ spotId }: GuestTipWidgetProps) {
  const [selectedType, setSelectedType] = useState<GuestTipType | null>(null);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedLabel, setSubmittedLabel] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSelectedType(null);
    setNote('');
    setSubmitting(false);
    setSubmittedLabel(null);
    setError(null);
  }, [spotId]);

  async function handleSubmit() {
    if (!selectedType) return;
    setSubmitting(true);
    setError(null);
    try {
      const response = await fetch(`/api/spots/${encodeURIComponent(spotId)}/guest-tips`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tipType: selectedType,
          note: note.trim() || undefined,
        }),
      });
      const data = (await response.json().catch(() => null)) as
        | { ok?: boolean; error?: string }
        | null;
      if (response.status === 429) {
        setError(
          data?.error ?? 'Easy there — you just sent a tip for this spot. Try again in a few minutes.',
        );
        return;
      }
      if (!response.ok) {
        setError(data?.error ?? 'Could not send your tip right now.');
        return;
      }
      setSubmittedLabel(GUEST_TIP_META[selectedType].label);
      setNote('');
      setSelectedType(null);
    } catch {
      setError('Could not reach the server. Try again in a moment.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mt-5 border-t border-[#23282E] pt-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#F3F5F7]">
          <MessageSquarePlus className="h-4 w-4 text-[#B8FF2C]" aria-hidden="true" />
          <span>Still Open? Quick Tip?</span>
        </p>
        <span className="text-[11px] text-[#848E9A]">No login needed · sent to moderators</span>
      </div>

      {submittedLabel ? (
        <div
          role="status"
          className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#B8FF2C]/40 bg-[#B8FF2C]/10 px-3.5 py-2.5 text-xs font-medium text-[#B8FF2C]"
        >
          <span className="inline-flex items-center gap-1.5">
            <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Thanks! "{submittedLabel}" sent to campus moderators for a quick check.</span>
          </span>
          <button
            type="button"
            onClick={() => setSubmittedLabel(null)}
            className="underline hover:text-[#F3F5F7] cursor-pointer whitespace-nowrap"
          >
            Send another
          </button>
        </div>
      ) : (
        <div className="mt-3 space-y-3">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Quick guest tip options">
            {GUEST_TIP_TYPES.map((type) => {
              const meta = GUEST_TIP_META[type];
              const active = selectedType === type;
              return (
                <button
                  key={type}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setError(null);
                    setSelectedType((prev) => (prev === type ? null : type));
                  }}
                  className={`min-h-[36px] rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    active ? TIP_BUTTON_STYLES[meta.tone].active : TIP_BUTTON_STYLES[meta.tone].idle
                  }`}
                >
                  {meta.label}
                </button>
              );
            })}
          </div>

          {selectedType && (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <input
                type="text"
                maxLength={140}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Optional 1-line tip (e.g., auto fare is ₹150 now, waterfall dry)..."
                aria-label="Optional quick tip note"
                className="h-10 flex-1 rounded-lg border border-[#23282E] bg-[#0B0D0E] px-3 text-xs text-[#F3F5F7] placeholder:text-[#64707D] focus:border-[#B8FF2C] focus:outline-none"
              />
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleSubmit()}
                className="inline-flex min-h-[40px] shrink-0 items-center justify-center rounded-lg bg-[#B8FF2C] px-4 text-xs font-semibold text-[#0B0D0E] hover:bg-[#C9FF59] disabled:opacity-60 cursor-pointer whitespace-nowrap"
              >
                {submitting ? 'Sending...' : 'Send Tip'}
              </button>
            </div>
          )}

          {error && (
            <p role="alert" className="text-xs font-medium text-[#FF5E3A]">
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
