export type AppUserRole = 'user' | 'scout' | 'moderator' | 'admin';

export const DEFAULT_INITIAL_ADMIN_EMAIL = 'adityanandan034@gmail.com';

export interface RoleSyncClaims {
  email?: string;
  email_verified?: boolean;
  signInProvider?: string;
}

function normalizeEmailToken(raw: string): string {
  return raw
    .trim()
    .replace(/^['"]+|['"]+$/g, '')
    .trim()
    .toLowerCase();
}

/**
 * Parses `INITIAL_ADMIN_EMAIL` (case-insensitive, trims whitespace & accidental surrounding quotes,
 * supports optional comma-separated addresses) with the launch owner email as fallback when unset.
 */
export function getInitialAdminEmails(envValue: string | undefined): string[] {
  const tokens = (envValue ?? '')
    .split(',')
    .map(normalizeEmailToken)
    .filter((entry) => entry.length > 0 && entry.includes('@'));

  if (tokens.length > 0) {
    return [...new Set(tokens)];
  }
  return [DEFAULT_INITIAL_ADMIN_EMAIL];
}

export function isVerifiedInitialAdmin(
  claims: RoleSyncClaims,
  envValue: string | undefined,
): boolean {
  const email = normalizeEmailToken(claims.email ?? '');
  if (!email) return false;

  // Treat Firebase-verified emails or Google OAuth provider tokens as verified ownership.
  const isVerified = claims.email_verified === true || claims.signInProvider === 'google.com';
  if (!isVerified) return false;

  const allowlist = getInitialAdminEmails(envValue);
  return allowlist.includes(email);
}

/**
 * Computes the persisted role on sign-in / auth sync.
 * Always ensures verified INITIAL_ADMIN_EMAIL accounts hold 'admin',
 * even if the row already existed with 'user' (or another lower role).
 */
export function resolveSyncedRole(
  existingRole: AppUserRole | null,
  claims: RoleSyncClaims,
  envValue: string | undefined,
): AppUserRole {
  if (isVerifiedInitialAdmin(claims, envValue)) {
    return 'admin';
  }
  return existingRole ?? 'user';
}
