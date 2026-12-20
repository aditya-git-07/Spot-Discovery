import { useState } from 'react';
import { Lock, X } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';

export function AuthPromptModal() {
  const { authPromptReason, authError, closeAuthPrompt, signIn } = useAuth();
  const [pending, setPending] = useState(false);

  if (!authPromptReason) return null;

  async function handleGoogleSignIn() {
    setPending(true);
    try {
      await signIn();
    } finally {
      setPending(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Sign in to Spot Discovery"
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <button
        type="button"
        aria-label="Close sign-in modal"
        onClick={closeAuthPrompt}
        className="absolute inset-0 bg-[#0B0D0E]/82 backdrop-blur-sm cursor-pointer"
      />

      <div className="relative w-full max-w-md rounded-2xl border border-[#23282E] bg-[#15181B] p-6 sm:p-7">
        <div className="flex items-start justify-between gap-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#B8FF2C]/12 text-[#B8FF2C]">
            <Lock className="h-5 w-5" aria-hidden="true" />
          </div>
          <button
            type="button"
            onClick={closeAuthPrompt}
            aria-label="Close dialog"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#A8B1BC] hover:bg-[#1C2024] hover:text-[#F3F5F7] cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <h2 className="mt-4 font-display text-2xl font-bold text-[#F3F5F7]">
          Sign in to continue
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-[#A8B1BC]">
          {authPromptReason} Browsing spots, reading notes, and opening Google Maps directions
          always stay open without signing in.
        </p>

        {authError && (
          <p role="alert" className="mt-4 text-xs font-medium text-[#FF5E3A]">
            {authError}
          </p>
        )}

        <div className="mt-6 flex flex-col gap-3">
          <button
            type="button"
            disabled={pending}
            onClick={handleGoogleSignIn}
            className="flex min-h-[46px] w-full items-center justify-center rounded-xl bg-[#B8FF2C] px-4 py-2.5 text-sm font-semibold text-[#0B0D0E] hover:bg-[#C9FF59] disabled:opacity-60 cursor-pointer"
          >
            {pending ? 'Opening Google Sign-In...' : 'Continue with Google'}
          </button>
          <button
            type="button"
            onClick={closeAuthPrompt}
            className="min-h-[42px] w-full rounded-xl border border-[#23282E] px-4 py-2 text-sm font-medium text-[#A8B1BC] hover:text-[#F3F5F7] cursor-pointer"
          >
            Keep Browsing
          </button>
        </div>
      </div>
    </div>
  );
}
