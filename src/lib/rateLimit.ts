import { BreakerError } from '@/lib/breaker/service';

// ponytail: per-instance memory limiter (max 10 Cloud Run instances, so a determined client gets up to 10x the limit).
// Move to a shared store (Supabase table / Upstash) if that ever matters.
const hits = new Map<string, number[]>();
const MAX_KEYS = 50_000;

/** Check scripts only: start a fresh minute (check-admin-audit makes more admin writes than one minute allows). */
export const resetRateLimitsForChecks = (): void => hits.clear();

/** Throws 429 (with Retry-After) when `key` was used `max` times within `windowMs`. */
export function rateLimit(key: string, max: number, windowMs: number, message = 'Too many tries. Wait a few minutes and try again.'): void {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= max) throw new BreakerError(429, 'slow_down', message, Math.max(1, Math.ceil((recent[0] + windowMs - now) / 1000)));
  if (hits.size > MAX_KEYS) hits.clear(); // bound memory; worst case a limit resets early
  hits.set(key, [...recent, now]);
}

/** The caller's IP as the proxy reports it ('local' in dev). Cloud Run appends the real client IP last. */
export const clientIp = (req: Request): string => req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';

/** Spec limits. */
export const LIMITS = {
  login: { max: 5, windowMs: 15 * 60_000 }, // per email + IP
  register: { max: 5, windowMs: 60 * 60_000 }, // per IP
  scan: { max: Number(process.env.SCAN_RATE_PER_MIN || 10), windowMs: 60_000 }, // per IP
  action: { max: 3, windowMs: 1_000 }, // per user
  adminWrite: { max: 30, windowMs: 60_000 }, // per organiser, every admin write (§8)
} as const;

/** Game actions: 3 per second per player. */
export const limitAction = (playerKey: string): void =>
  rateLimit(`act:${playerKey}`, LIMITS.action.max, LIMITS.action.windowMs, 'Easy! One move at a time.');
