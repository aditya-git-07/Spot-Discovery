import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { authFetch } from '../../lib/firebase';
import { reportSubmissionSchema } from '../../utils/validation';

interface ReportModalProps {
  open: boolean;
  spotId: string;
  spotName: string;
  onClose: () => void;
}

const REASONS = [
  { value: 'closed', label: 'Permanently closed / restricted' },
  { value: 'wrong_location', label: 'Wrong map pin or directions' },
  { value: 'unsafe_trespassing', label: 'Unsafe or private property / trespassing' },
  { value: 'fake_spam', label: 'Spam or promotional listing' },
  { value: 'inappropriate', label: 'Incorrect or inappropriate info' },
] as const;

export function ReportModal({ open, spotId, spotName, onClose }: ReportModalProps) {
  const { profile, openAuthPrompt } = useAuth();
  const [reason, setReason] = useState<(typeof REASONS)[number]['value']>('wrong_location');
  const [details, setDetails] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  if (!open) return null;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    if (!profile) {
      onClose();
      openAuthPrompt('Sign in to report inaccurate pins or closed spots.');
      return;
    }

    const parsed = reportSubmissionSchema.safeParse({
      targetType: 'spot',
      targetId: spotId,
      reason,
      details: details.trim() || undefined,
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Please check your report details.');
      return;
    }

    setSubmitting(true);
    try {
      const response = await authFetch('/api/reports', {
        method: 'POST',
        body: JSON.stringify(parsed.data),
      });
      if (response.status === 401) {
        onClose();
        openAuthPrompt('Sign in again to submit your report.');
        return;
      }
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? 'Could not submit report right now.');
      }
      setSubmitted(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to reach the server right now. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Report issue for ${spotName}`}
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <button
        type="button"
        aria-label="Close report modal"
        onClick={onClose}
        className="absolute inset-0 bg-[#0B0D0E]/80 backdrop-blur-sm cursor-pointer"
      />

      <div className="relative w-full max-w-md rounded-2xl border border-[#23282E] bg-[#15181B] p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-semibold text-[#F3F5F7]">Report an issue</h2>
            <p className="mt-1 text-sm text-[#A8B1BC] truncate">{spotName}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#A8B1BC] hover:bg-[#1C2024] hover:text-[#F3F5F7] cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {submitted ? (
          <div className="mt-6 space-y-4">
            <p className="text-sm leading-relaxed text-[#F3F5F7]">
              Report sent to the moderation queue. Thanks for helping keep campus discovery accurate.
            </p>
            <button
              type="button"
              onClick={() => {
                setSubmitted(false);
                setDetails('');
                onClose();
              }}
              className="w-full min-h-[44px] rounded-lg bg-[#B8FF2C] px-4 py-2 text-sm font-semibold text-[#0B0D0E] cursor-pointer"
            >
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label htmlFor="report-reason" className="block text-sm font-medium text-[#F3F5F7] mb-2">
                What seems wrong?
              </label>
              <select
                id="report-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value as (typeof REASONS)[number]['value'])}
                className="w-full min-h-[44px] rounded-lg border border-[#23282E] bg-[#0B0D0E] px-3 text-sm text-[#F3F5F7]"
              >
                {REASONS.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="report-details" className="block text-sm font-medium text-[#F3F5F7] mb-2">
                Extra context (optional)
              </label>
              <textarea
                id="report-details"
                rows={3}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                placeholder="Share what changed or where the real entrance is..."
                className="w-full rounded-lg border border-[#23282E] bg-[#0B0D0E] p-3 text-sm text-[#F3F5F7] placeholder:text-[#64707D]"
              />
            </div>

            {error && (
              <p role="alert" className="text-sm text-[#FF5E3A]">
                {error}
              </p>
            )}

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] rounded-lg border border-[#323942] px-4 py-2 text-sm font-medium text-[#A8B1BC] hover:text-[#F3F5F7] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[44px] rounded-lg bg-[#B8FF2C] px-4 py-2 text-sm font-semibold text-[#0B0D0E] hover:bg-[#C9FF59] disabled:opacity-60 cursor-pointer"
              >
                {submitting ? 'Sending...' : 'Submit Report'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
