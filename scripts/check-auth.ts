// Auth rules that don't need Supabase: public paths, common passwords, rate limits with Retry-After, cookie flags.
// Run: npx --yes tsx@4.19.2 --conditions=react-server scripts/check-auth.ts
import assert from 'node:assert/strict';
import { AUTH_COOKIE_OPTIONS, isPublicPath } from '../src/lib/auth';
import { BreakerError, errorResponse } from '../src/lib/breaker/service';
import { isCommonPassword } from '../src/lib/people/passwords';
import { LIMITS, limitAction, rateLimit } from '../src/lib/rateLimit';

async function main(): Promise<void> {
  for (const p of ['/', '/login', '/register', '/scan/abc', '/api/health', '/api/ready', '/api/auth', '/api/scan']) assert.ok(isPublicPath(p), `public ${p}`);
  for (const p of ['/leaderboard', '/admin', '/api/boards', '/api/admin/tools', '/games/agent-breaker/play', '/dev/awards', '/scanner', '/api/healthz']) assert.ok(!isPublicPath(p), `protected ${p}`);

  assert.equal(AUTH_COOKIE_OPTIONS.httpOnly, true);
  assert.equal(AUTH_COOKIE_OPTIONS.sameSite, 'lax');

  assert.ok(isCommonPassword('Password123'), 'case-insensitive');
  assert.ok(isCommonPassword('12345678'));
  assert.ok(!isCommonPassword('blue-kettle-orbit'));

  assert.deepEqual([LIMITS.login.max, LIMITS.login.windowMs], [5, 15 * 60_000]);
  assert.deepEqual([LIMITS.register.max, LIMITS.register.windowMs], [5, 60 * 60_000]);
  assert.deepEqual([LIMITS.scan.max, LIMITS.scan.windowMs], [10, 60_000]);
  for (let i = 0; i < 5; i++) rateLimit('t:login', 5, 15 * 60_000);
  try {
    rateLimit('t:login', 5, 15 * 60_000);
    assert.fail('6th login should be limited');
  } catch (e) {
    assert.ok(e instanceof BreakerError && e.status === 429);
    const res = errorResponse(e);
    assert.equal(res.status, 429);
    const after = Number(res.headers.get('retry-after'));
    assert.ok(after > 800 && after <= 900, `Retry-After ~15 min, got ${after}`);
  }
  for (let i = 0; i < 3; i++) limitAction('u1');
  assert.throws(() => limitAction('u1'), (e) => e instanceof BreakerError && e.status === 429 && e.retryAfter === 1);
  limitAction('u2'); // per user
  console.log('auth ok');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
