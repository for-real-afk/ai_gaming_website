// Shared helpers for the k6 scenarios in this folder.
//
// Env:
//   BASE_URL           target, default http://localhost:3100 (local `next start`)
//   LOADTEST_USERS     how many test users to sign in during setup() (made by scripts/loadtest-users-create.ts)
//   LOADTEST_PASSWORD  their shared password (pass with -e; never in a file in the repo)
//   LOADTEST_EMAIL_DOMAIN their email domain, default mediamint.com: loadtest+0001@<domain> …
//   SIGNIN_PER_SEC     sign-in pace in setup(), default 5 (Supabase limits sign-ins per IP; raise its limit on staging)
// Without LOADTEST_USERS/PASSWORD, requests go anonymous (fine in mock mode, where every request is the demo player).
// Every script that needs a player: `export function setup() { return signIn(); }` and `useSession(data)` first in
// its default function. VU n plays as user ((n-1) % signed-in count) + 1.
import http from 'k6/http';
import { check, fail, sleep } from 'k6';

export const BASE = __ENV.BASE_URL || 'http://localhost:3100';
const USERS = Number(__ENV.LOADTEST_USERS || 0);
const PASSWORD = __ENV.LOADTEST_PASSWORD || '';
const DOMAIN = __ENV.LOADTEST_EMAIL_DOMAIN || 'mediamint.com';
const SIGNIN_PER_SEC = Number(__ENV.SIGNIN_PER_SEC || 5);
/** Same naming as scripts/loadtest-users-create.ts. */
export const loadtestEmail = (n) => `loadtest+${String(n).padStart(4, '0')}@${DOMAIN}`;
/** Signing in 300 users at 5/s takes a minute; the default setup timeout (60s) is too short. */
export const SETUP_TIMEOUT = '20m';

/** setup(): signs in each test user through the app's own /api/auth and keeps its session cookies. */
export function signIn() {
  const cookies = [];
  if (!USERS || !PASSWORD) return { cookies };
  for (let n = 1; n <= USERS; n++) {
    const r = http.post(`${BASE}/api/auth`, JSON.stringify({ action: 'login', email: loadtestEmail(n), password: PASSWORD }), {
      headers: { 'content-type': 'application/json', origin: BASE },
      tags: { name: 'sign in', kind: 'setup' },
    });
    if (r.status === 200) cookies.push(Object.entries(r.cookies).map(([k, v]) => `${k}=${v[0].value}`).join('; '));
    else console.warn(`sign in ${loadtestEmail(n)}: ${r.status}`);
    sleep(1 / SIGNIN_PER_SEC);
  }
  if (!cookies.length) fail('no test user could sign in: check LOADTEST_PASSWORD and that the users exist');
  console.log(`signed in ${cookies.length}/${USERS} test users`);
  return { cookies };
}

let session = null;
/** Picks this VU's signed-in user from setup()'s data. */
export function useSession(data) {
  const c = (data && data.cookies) || [];
  session = c.length ? c[(__VU - 1) % c.length] : null;
}

function headers(extra) {
  const h = Object.assign({ 'content-type': 'application/json', origin: BASE }, extra || {});
  if (session) h.cookie = session;
  return h;
}

/** GET, tagged by `name` so thresholds and the summary read per endpoint. */
export function get(path, name, kind) {
  const r = http.get(BASE + path, { headers: headers(), tags: { name, kind: kind || 'data' } });
  check(r, { [`${name} ok`]: (x) => x.status >= 200 && x.status < 400 });
  return r;
}

/** POST JSON with a fresh idempotency key. `ok` lists statuses that count as success (e.g. 409 for "already done"). */
export function post(path, body, name, kind, ok) {
  const allowed = ok || [200];
  const r = http.post(BASE + path, JSON.stringify(body), {
    headers: headers({ 'idempotency-key': `${__VU}-${__ITER}-${Date.now()}` }),
    tags: { name, kind: kind || 'action' },
    responseCallback: http.expectedStatuses(...allowed, 429),
  });
  check(r, { [`${name} ok`]: (x) => allowed.includes(x.status) });
  return r;
}

/** Budgets from the perf spec, as k6 thresholds. Tags: kind = page | data | action | llm | scan. */
export const BUDGETS = {
  'http_req_duration{kind:action}': ['p(95)<250', 'p(99)<600'],
  'http_req_duration{kind:data}': ['p(95)<150'],
  'http_req_duration{kind:scan}': ['p(95)<400'],
  'http_req_duration{kind:llm}': ['p(95)<4000'],
  http_req_failed: ['rate<0.005'],
};

export const pause = (min, max) => min + Math.random() * (max - min);
