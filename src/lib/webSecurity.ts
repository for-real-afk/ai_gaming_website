// Edge-safe (middleware) web security helpers: CSP with a per-request nonce, and the CSRF check for writes.

const supabase = (): string[] => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) return [];
  const { host } = new URL(url);
  return [`https://${host}`, `wss://${host}`];
};

/**
 * Scripts: only ours, by nonce (Next adds it to its own inline scripts). Styles need 'unsafe-inline':
 * framer-motion and the mascot set style attributes at runtime. Fonts are self-hosted by next/font.
 */
export function contentSecurityPolicy(nonce: string): string {
  const dev = process.env.NODE_ENV !== 'production';
  return [
    `default-src 'self'`,
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    `style-src 'self' 'unsafe-inline'`,
    `img-src 'self' data: blob:`,
    `font-src 'self'`,
    `connect-src ${["'self'", ...supabase()].join(' ')}`,
    `frame-ancestors 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
    `object-src 'none'`,
  ].join('; ');
}

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

/** The origin writes must come from. Without NEXT_PUBLIC_SITE_URL (local dev only; env.ts requires it in prod) the request's own origin. */
const allowedOrigin = (requestOrigin: string): string => {
  const site = process.env.NEXT_PUBLIC_SITE_URL;
  return site ? new URL(site).origin : requestOrigin;
};

/**
 * CSRF: every state-changing request must carry an Origin equal to the site's, and API writes must be JSON
 * (a cross-site HTML form can't send application/json without a CORS preflight, which we never allow).
 * Returns a reason when the request is refused, else null.
 */
export function csrfRejection(method: string, pathname: string, origin: string | null, contentType: string | null, requestOrigin: string): string | null {
  if (SAFE.has(method)) return null;
  if (!origin || origin !== allowedOrigin(requestOrigin)) return 'origin';
  // A body-less DELETE has no content type; any body that isn't JSON is refused.
  if (pathname.startsWith('/api/') && contentType && !contentType.toLowerCase().startsWith('application/json')) return 'content_type';
  return null;
}
