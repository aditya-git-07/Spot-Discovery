import { useEffect, useState } from 'react';
import { Check, X } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { AVATAR_CATALOG, resolveAvatarId, type AvatarId } from '../../utils/avatars';
import { SpotterAvatar } from './SpotterAvatar';

interface EditProfileModalProps {
  open: boolean;
  onClose: () => void;
  onSaved?: () => void;
}

export function EditProfileModal({ open, onClose, onSaved }: EditProfileModalProps) {
  const { profile, updateProfile } = useAuth();
  const [displayName, setDisplayName] = useState('');
  const [avatarId, setAvatarId] = useState<AvatarId>('night_rider');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedOk, setSavedOk] = useState(false);

  useEffect(() => {
    if (!open || !profile) return;
    setDisplayName(profile.displayName);
    setAvatarId(resolveAvatarId(profile.avatarId, String(profile.id)));
    setError(null);
    setSavedOk(false);
  }, [open, profile]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open || !profile) return null;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = displayName.trim();
    if (trimmed.length < 2) {
      setError('Display name must be at least 2 characters.');
      return;
    }
    if (trimmed.length > 40) {
      setError('Display name must be 40 characters or fewer.');
      return;
    }

    setSaving(true);
    setError(null);
    setSavedOk(false);
    try {
      const result = await updateProfile({ displayName: trimmed, avatarId });
      if (!result.ok) {
        setError(result.error ?? 'Could not save your profile.');
        return;
      }
      setSavedOk(true);
      onSaved?.();
      window.setTimeout(() => {
        onClose();
      }, 350);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-profile-heading"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#23282E] bg-[#15181B] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-[#23282E] pb-4">
          <div className="flex items-center gap-3">
            <SpotterAvatar
              avatarId={avatarId}
              fallbackSeed={String(profile.id)}
              size={54}
              rounded="xl"
              alt={displayName || profile.displayName}
              className="border-[#B8FF2C]/50"
            />
            <div>
              <h2
                id="edit-profile-heading"
                className="font-display text-xl font-bold text-[#F3F5F7]"
              >
                Edit Profile
              </h2>
              <p className="text-xs text-[#848E9A]">
                @{profile.handle} · Shown on your reviews and Top Spotters
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile editor"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#23282E] bg-[#0B0D0E] text-[#A8B1BC] hover:text-[#F3F5F7] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-6">
          <div>
            <label
              htmlFor="profile-display-name"
              className="block text-xs font-semibold text-[#D4DAE2]"
            >
              Display Name
            </label>
            <input
              id="profile-display-name"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              maxLength={40}
              placeholder="Your public explorer name"
              className="mt-2 h-11 w-full rounded-lg border border-[#23282E] bg-[#0B0D0E] px-3.5 text-sm text-[#F3F5F7] placeholder:text-[#64707D] focus:border-[#B8FF2C] focus:outline-none"
            />
            <p className="mt-1.5 text-xs text-[#848E9A]">
              2–40 characters. Your email stays private and is never shown publicly.
            </p>
          </div>

          <div>
            <p className="text-xs font-semibold text-[#D4DAE2]">Choose an Avatar</p>
            <div className="mt-3 grid grid-cols-3 gap-2.5 sm:grid-cols-4">
              {AVATAR_CATALOG.map((option) => {
                const selected = option.id === avatarId;
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setAvatarId(option.id)}
                    className={`relative flex flex-col items-center gap-1.5 rounded-xl border p-2.5 text-center transition-colors cursor-pointer ${
                      selected
                        ? 'border-[#B8FF2C] bg-[#B8FF2C]/10'
                        : 'border-[#23282E] bg-[#0B0D0E] hover:border-[#3A424D]'
                    }`}
                  >
                    <SpotterAvatar avatarId={option.id} size={56} rounded="xl" />
                    <span
                      className={`text-[11px] leading-tight whitespace-nowrap truncate max-w-full ${
                        selected ? 'font-semibold text-[#B8FF2C]' : 'text-[#A8B1BC]'
                      }`}
                    >
                      {option.label}
                    </span>
                    {selected && (
                      <span
                        aria-hidden="true"
                        className="absolute right-1.5 top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#B8FF2C] text-[#0B0D0E]"
                      >
                        <Check className="h-2.5 w-2.5" strokeWidth={3} />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-[#FF5E3A]">
              {error}
            </p>
          )}
          {savedOk && (
            <p className="text-xs font-medium text-[#B8FF2C]">
              Profile updated.
            </p>
          )}

          <div className="flex items-center justify-end gap-3 border-t border-[#23282E] pt-4">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] rounded-lg border border-[#23282E] bg-[#0B0D0E] px-4 py-2 text-xs font-medium text-[#A8B1BC] hover:text-[#F3F5F7] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[40px] rounded-lg bg-[#B8FF2C] px-5 py-2 text-xs font-semibold text-[#0B0D0E] hover:bg-[#C9FF59] disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
