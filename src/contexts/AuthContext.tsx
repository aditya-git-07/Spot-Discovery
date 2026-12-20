import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import { auth, authFetch, logOut, signInWithGoogle } from '../lib/firebase';
import { clearUserCachedState } from '../utils/storage';
import type { Spot } from '../types/spot';
import type { AvatarId } from '../utils/avatars';
import type { SpotterBadge } from '../utils/badges';

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  handle: string;
  displayName: string;
  avatarUrl: string | null;
  avatarId: AvatarId;
  role: 'user' | 'scout' | 'moderator' | 'admin';
  isCampusVerified: boolean;
}

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  profile: UserProfile | null;
  savedIds: string[];
  submittedSpots: Spot[];
  reviewCount: number;
  checkinCount: number;
  badges: SpotterBadge[];
  loadingAuth: boolean;
  authError: string | null;
  authPromptReason: string | null;
  signIn: () => Promise<boolean>;
  signOut: () => Promise<void>;
  refreshMe: () => Promise<void>;
  updateProfile: (payload: {
    displayName: string;
    avatarId: AvatarId;
  }) => Promise<{ ok: boolean; error?: string }>;
  setSavedIds: (ids: string[]) => void;
  prependSubmittedSpot: (spot: Spot) => void;
  openAuthPrompt: (reason: string) => void;
  closeAuthPrompt: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [submittedSpots, setSubmittedSpots] = useState<Spot[]>([]);
  const [reviewCount, setReviewCount] = useState(0);
  const [checkinCount, setCheckinCount] = useState(0);
  const [badges, setBadges] = useState<SpotterBadge[]>([]);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authPromptReason, setAuthPromptReason] = useState<string | null>(null);

  const refreshMe = useCallback(async () => {
    if (!auth.currentUser) {
      setProfile(null);
      setSavedIds([]);
      setSubmittedSpots([]);
      setReviewCount(0);
      setCheckinCount(0);
      setBadges([]);
      return;
    }

    try {
      const response = await authFetch('/api/me');
      if (!response.ok) {
        throw new Error('Could not load your account.');
      }
      const data = (await response.json()) as {
        user: UserProfile;
        savedSpotIds: string[];
        submittedSpots: Spot[];
        reviewCount: number;
        checkinCount?: number;
        badges?: SpotterBadge[];
      };
      setProfile(data.user);
      setSavedIds(data.savedSpotIds);
      setSubmittedSpots(data.submittedSpots);
      setReviewCount(data.reviewCount);
      setCheckinCount(data.checkinCount ?? 0);
      setBadges(Array.isArray(data.badges) ? data.badges : []);
      setAuthError(null);
    } catch {
      setAuthError('Could not load your account profile right now.');
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setFirebaseUser(nextUser);
      if (nextUser) {
        await refreshMe();
      } else {
        setProfile(null);
        setSavedIds([]);
        setSubmittedSpots([]);
        setReviewCount(0);
        setCheckinCount(0);
        setBadges([]);
        setAuthError(null);
      }
      setLoadingAuth(false);
    });
    return () => unsubscribe();
  }, [refreshMe]);

  const signIn = useCallback(async (): Promise<boolean> => {
    setAuthError(null);
    try {
      await signInWithGoogle();
      setAuthPromptReason(null);
      await refreshMe();
      return true;
    } catch (error) {
      const code = (error as { code?: string }).code ?? '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return false;
      }
      setAuthError('Sign-in could not be completed. Allow popups and try again.');
      return false;
    }
  }, [refreshMe]);

  const signOut = useCallback(async () => {
    setAuthError(null);
    setAuthPromptReason(null);
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin',
      });
    } catch {
      // Proceed with client-side sign-out even if network call fails.
    }
    try {
      await logOut();
    } catch {
      // Ensure local state is still cleared.
    }
    clearUserCachedState();
    setFirebaseUser(null);
    setProfile(null);
    setSavedIds([]);
    setSubmittedSpots([]);
    setReviewCount(0);
    setCheckinCount(0);
    setBadges([]);
  }, []);

  const openAuthPrompt = useCallback((reason: string) => {
    setAuthError(null);
    setAuthPromptReason(reason);
  }, []);

  const closeAuthPrompt = useCallback(() => {
    setAuthPromptReason(null);
  }, []);

  const updateProfile = useCallback(
    async (payload: {
      displayName: string;
      avatarId: AvatarId;
    }): Promise<{ ok: boolean; error?: string }> => {
      try {
        const response = await authFetch('/api/me/profile', {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        if (response.status === 401) {
          openAuthPrompt('Your session expired. Sign in again to update your profile.');
          return { ok: false, error: 'Please sign in again.' };
        }
        const data = (await response.json().catch(() => null)) as
          | { user?: UserProfile; error?: string }
          | null;
        if (!response.ok || !data?.user) {
          return { ok: false, error: data?.error ?? 'Could not save your profile.' };
        }
        setProfile(data.user);
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error. Please try again.' };
      }
    },
    [openAuthPrompt],
  );

  const prependSubmittedSpot = useCallback((spot: Spot) => {
    setSubmittedSpots((prev) => [spot, ...prev]);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        savedIds,
        submittedSpots,
        reviewCount,
        checkinCount,
        badges,
        loadingAuth,
        authError,
        authPromptReason,
        signIn,
        signOut,
        refreshMe,
        updateProfile,
        setSavedIds,
        prependSubmittedSpot,
        openAuthPrompt,
        closeAuthPrompt,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider.');
  }
  return ctx;
}
