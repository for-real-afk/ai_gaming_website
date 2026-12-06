// Auth helpers shared by middleware (edge) and server code. No server-only import: middleware uses it too.

export const IS_SUPABASE_MODE = process.env.NEXT_PUBLIC_DATA_SOURCE === 'supabase';

/**
 * Reachable without a session. "/" is public too (signed-out visitors get the landing page there).
 * /api/auth (sign in / register) and /api/scan (booth QR, no login by design) must be public for those pages to work.
 */
const PUBLIC_EXACT = new Set(['/', '/login', '/register', '/landing', '/api/health', '/api/ready', '/api/auth']);
const PUBLIC_PREFIXES = ['/scan/', '/api/scan'] as const;
export const isPublicPath = (path: string): boolean => PUBLIC_EXACT.has(path) || PUBLIC_PREFIXES.some((p) => path.startsWith(p));

/** Session cookies: not readable from JS (the browser never needs them: no supabase-js on the client), HTTPS only in production. */
export const AUTH_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax',
  path: '/',
} as const;

/** Shown when Admin → Users has disabled the account (middleware sign-out, register, login). */
export const DISABLED_MESSAGE = 'This account is disabled. Ask an organiser.';

// Who may sign in is decided at registration: only emails on the AI Week allowlist (public.people) get an account.

/** Only same-site relative paths are allowed as post-login destinations (no open redirects). */
export function safeNext(next: string | null | undefined): string {
  return next && next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/auth/') ? next : '/';
}
