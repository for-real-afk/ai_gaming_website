// Read-only production smoke test. It sends GET/HEAD requests only (anything else throws before the network) and
// writes nothing: no sign-in, no game start, no DB access. Safe against prod.
//
//   BASE_URL=https://<prod-url> npx tsx scripts/smoke-prod-readonly.ts
//   Optional: SMOKE_COOKIE='<Cookie header of a NORMAL signed-in player, copied from the browser>' adds the
//   "no answer fields for a signed-in player" checks. The cookie is never printed. Don't use an organiser's cookie.
//
// Checks: /api/health 200; /api/ready 200 with db "up" and dataEnv "prod"; public pages 200; /dev/* and /admin not
// served to anonymous callers; admin and game APIs 401 for anonymous; security headers; no X-Powered-By; no stack
// traces in any response; no answer fields in question endpoints. Prints one line per failure and a one-line summary.

const BASE = (process.env.BASE_URL ?? '').replace(/\/$/, '');
const COOKIE = process.env.SMOKE_COOKIE ?? '';
if (!/^https?:\/\/[^/]+$/.test(BASE)) {
  console.error('Set BASE_URL to the site origin, e.g. BASE_URL=https://aiweek.example.com');
  process.exit(2);
}

/** Field names that must never reach a player (same list as scripts/check-no-leaks.ts). */
const FORBIDDEN = /^(correctIndex|correct_index|correctOption|correctOptionId|canonical|canonicalAnswer|variants|acceptedVariants|accepted|acceptedAnswers|answerKey|qrToken|qr_token|systemPrompt|system_prompt|treasure|treasureWord|secret|serviceRole)$/;
const STACK = /\n\s+at [^\n]+:\d+:\d+|node_modules\/|webpack-internal:|\.tsx?:\d+:\d+/;
const HEADERS = ['strict-transport-security', 'content-security-policy', 'x-content-type-options', 'x-frame-options'];

const failures: string[] = [];
let checks = 0;
const check = (ok: boolean, what: string): void => {
  checks++;
  if (!ok) failures.push(what);
};

interface Got {
  status: number;
  headers: Headers;
  body: string;
}

/** The only way this script talks to the server. GET/HEAD only, no redirects followed. */
async function request(path: string, opts: { method?: 'GET' | 'HEAD'; cookie?: boolean } = {}): Promise<Got> {
  const method = opts.method ?? 'GET';
  if (method !== 'GET' && method !== 'HEAD') throw new Error(`refused: ${method} ${path} (read-only script)`);
  const headers: Record<string, string> = { 'user-agent': 'aiweek-smoke-prod-readonly' };
  if (opts.cookie) headers.cookie = COOKIE;
  const res = await fetch(BASE + path, { method, headers, redirect: 'manual', signal: AbortSignal.timeout(15_000) });
  const body = method === 'HEAD' ? '' : await res.text();
  check(!STACK.test(body), `${path}: response contains a stack trace or source path`);
  return { status: res.status, headers: res.headers, body };
}

const json = (g: Got): unknown => {
  try {
    return JSON.parse(g.body);
  } catch {
    return null;
  }
};

/** Every forbidden key anywhere in the JSON (null values = not revealed, allowed). */
function leaks(x: unknown, path = '$'): string[] {
  if (Array.isArray(x)) return x.flatMap((v, i) => leaks(v, `${path}[${i}]`));
  if (x && typeof x === 'object')
    return Object.entries(x).flatMap(([k, v]) => [...(FORBIDDEN.test(k) && v != null ? [`${path}.${k}`] : []), ...leaks(v, `${path}.${k}`)]);
  return [];
}

const notServed = (s: number): boolean => s === 404 || s === 307 || s === 308 || s === 302;

async function main(): Promise<void> {
  // Liveness and readiness
  check((await request('/api/health')).status === 200, '/api/health is not 200');
  const ready = await request('/api/ready');
  const r = json(ready) as { db?: string; dataEnv?: string } | null;
  check(ready.status === 200, `/api/ready is ${ready.status}, not 200`);
  check(r?.db === 'up', `/api/ready db is ${r?.db}, not "up" (mock mode or Supabase down)`);
  check(r?.dataEnv === 'prod', `/api/ready dataEnv is ${r?.dataEnv}, not "prod"`);

  // Public pages
  for (const p of ['/', '/login', '/register']) check((await request(p)).status === 200, `${p} is not 200`);

  // Not served to anonymous callers
  for (const p of ['/dev/awards', '/dev/breaker-mockup', '/dev/onboarding']) {
    const s = (await request(p)).status;
    check(notServed(s), `${p} answered ${s} to an anonymous caller`);
  }
  const admin = await request('/admin');
  check(notServed(admin.status) && !/Dashboard|Pre-event checklist/i.test(admin.body), `/admin answered ${admin.status} to an anonymous caller`);

  // APIs that need a session: 401 for anonymous, with no data in the body
  const apis = ['/api/admin/tools', '/api/admin/questions?game=breaker', '/api/admin/people', '/api/admin/scores', '/api/boards',
    '/api/breaker/session', '/api/escape', '/api/challenge', '/api/hotseat', '/api/heist', '/api/me', '/api/hotseat/banks'];
  for (const p of apis) {
    const g = await request(p);
    check(g.status === 401 || g.status === 403, `${p} answered ${g.status} to an anonymous caller (expected 401/403)`);
    const l = leaks(json(g));
    check(l.length === 0, `${p} (anonymous) returned answer fields: ${l.join(', ')}`);
  }

  // Security headers on the home page and an API
  for (const p of ['/', '/api/health']) {
    const g = await request(p, { method: 'HEAD' });
    for (const h of HEADERS) check(g.headers.has(h), `${p}: missing header ${h}`);
    check(g.headers.get('x-content-type-options') === 'nosniff', `${p}: x-content-type-options is not nosniff`);
    check(!g.headers.has('x-powered-by'), `${p}: x-powered-by is exposed`);
  }

  // Unknown API and page: no stack traces (checked in request()), no 500
  for (const p of ['/api/does-not-exist', '/does-not-exist']) {
    const s = (await request(p)).status;
    check(s < 500, `${p} answered ${s}`);
  }

  // Signed-in normal player (optional): question endpoints return no answer fields
  if (COOKIE) {
    const me = await request('/api/me', { cookie: true });
    check(me.status === 200 || me.status === 404, `/api/me with SMOKE_COOKIE answered ${me.status}: is the cookie valid?`);
    const adminView = (await request('/api/admin/tools', { cookie: true })).status;
    check(adminView === 401 || adminView === 403, `SMOKE_COOKIE can read admin APIs (${adminView}): use a normal player, not an organiser`);
    for (const p of ['/api/breaker/session', '/api/escape', '/api/challenge', '/api/hotseat', '/api/heist']) {
      const g = await request(p, { cookie: true });
      check(g.status < 500, `${p} (player) answered ${g.status}`);
      const l = leaks(json(g));
      check(l.length === 0, `${p} (player) returned answer fields: ${l.join(', ')}`);
    }
    const dev = (await request('/dev/awards', { cookie: true })).status;
    check(dev === 404, `/dev/awards answered ${dev} to a signed-in player (expected 404)`);
  }

  for (const f of failures) console.log(`FAIL ${f}`);
  console.log(`smoke-prod-readonly ${failures.length ? 'FAILED' : 'ok'}: ${checks - failures.length}/${checks} checks passed on ${BASE}${COOKIE ? ' (with player cookie)' : ' (anonymous only)'}; GET/HEAD only, nothing written`);
  process.exit(failures.length ? 1 : 0);
}

main().catch((e) => {
  console.error(`smoke-prod-readonly error: ${(e as Error).message}`);
  process.exit(1);
});
