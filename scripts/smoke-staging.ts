// Staging smoke test through the real HTTP API. One test user plays one run of each game plus one daily challenge,
// then the script checks the scores rows, the points ledger and the leaderboard agree.
//
// Refuses unless DATA_ENV=staging, .env.staging.local's URL is <STAGING_PROJECT_REF>.supabase.co (scripts/lib/staging.ts),
// and BASE_URL's /api/ready says it serves staging. Never run against the main project.
//
// Needs: the staging app at BASE_URL; the test user from scripts/loadtest-users-create.ts; LOADTEST_PASSWORD.
// Run:   DATA_ENV=staging BASE_URL=https://<staging-app> LOADTEST_PASSWORD=… \
//          npx tsx --conditions=react-server scripts/smoke-staging.ts [--email loadtest+0001@mediamint.com]
//
// Games open through the admin override flag (real, non-test rows for the test user). The daily challenge has no
// override: if no day is live by the clock, the script turns dry run on for the challenge only (its row is is_test).
// Flags are put back as they were at the end, pass or fail. Heist replies come from the model, so the Heist run is
// "up to 3 tries at level 1" and reports "score recorded: yes/no", not pass/fail on the level.
// Hot Seat answers come from the built-in bank: keep staging on it (the script warns if a custom bank is active).
// Test rows stay until scripts/loadtest-users-delete.ts removes the test user.
import assert from 'node:assert/strict';
import { argValue, loadtestEmail, refuse, stagingOnly } from './lib/staging';
import { QUESTIONS as BREAKER_BANK, getQuestion } from '../src/lib/breaker/questions';
import { CHALLENGE_QUESTIONS } from '../src/lib/challenge/questions';
import { challengeActivityId } from '../src/lib/challenge/shared';
import { QUESTIONS as ESCAPE_BANK } from '../src/lib/escape/questions';
import { HEIST } from '../src/lib/heist/engine';
import { HOTSEAT_ACTIVITY_ID } from '../src/lib/hotseat/config';
import { HOTSEAT_QUESTIONS } from '../src/lib/hotseat/questions';

const SCRIPT = 'smoke-staging';
const GAME_IDS = ['agent-breaker', 'honeyhollow-heist', 'escape-room', HOTSEAT_ACTIVITY_ID] as const;
const { db } = stagingOnly(SCRIPT);
const BASE = (process.env.BASE_URL ?? '').replace(/\/$/, '');
if (!/^https?:\/\//.test(BASE)) refuse(SCRIPT, 'Set BASE_URL to the staging app, e.g. https://aiweek-staging-….run.app.');
const PASSWORD = process.env.LOADTEST_PASSWORD ?? '';
if (PASSWORD.length < 12) refuse(SCRIPT, 'Set LOADTEST_PASSWORD (the password loadtest-users-create.ts used).');
const EMAIL = (argValue('--email') ?? loadtestEmail(1, process.env.LOADTEST_EMAIL_DOMAIN || 'mediamint.com')).toLowerCase();

const FLAGS_TTL_MS = 6_000; // the server caches flags for 5 s
const BOARD_TTL_MS = 16_000; // /api/boards caches for 15 s
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let cookie = '';

function post(path: string, body: unknown): Promise<Response> {
  return fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie, 'idempotency-key': crypto.randomUUID() },
    body: JSON.stringify(body),
  });
}

async function api<T>(path: string, body?: unknown): Promise<T> {
  const res = body === undefined ? await fetch(`${BASE}${path}`, { headers: { cookie } }) : await post(path, body);
  const text = await res.text();
  if (!res.ok) throw new Error(`${body === undefined ? 'GET' : 'POST'} ${path}: ${res.status} ${text.slice(0, 200)}`);
  return (text ? JSON.parse(text) : {}) as T;
}

async function signIn(): Promise<void> {
  const res = await fetch(`${BASE}/api/auth`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'login', email: EMAIL, password: PASSWORD }) });
  if (!res.ok) throw new Error(`sign-in for ${EMAIL}: ${res.status} (run loadtest-users-create.ts first?)`);
  cookie = res.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ');
  assert.ok(cookie, 'sign-in set no cookies');
}

// ---------- flags: read, change, always put back ----------
type Flags = { gameOverride?: Record<string, 'open' | 'closed'>; dryRun?: boolean } & Record<string, unknown>;
async function readFlags(): Promise<Flags> {
  const { data, error } = await db.from('app_settings').select('flags').eq('id', true).maybeSingle();
  if (error) throw new Error(`flags: ${error.message}`);
  return ((data as { flags: Flags } | null)?.flags ?? {}) as Flags;
}
async function writeFlags(flags: Flags): Promise<void> {
  const { error } = await db.from('app_settings').update({ flags }).eq('id', true);
  if (error) throw new Error(`flags: ${error.message}`);
  await sleep(FLAGS_TTL_MS);
}

// ---------- one run of each game ----------
async function playBreaker(): Promise<number> {
  type S = { status: string; question: { id: string; options: { pos: number; text: string }[] } | null; score: number | null };
  let s = (await api<{ session: S }>('/api/breaker/session', {})).session;
  for (let turn = 0; s.status === 'active' && s.question && turn < BREAKER_BANK.length; turn++) {
    const right = getQuestion(s.question.id)?.options[0];
    const pick = s.question.options.find((o) => o.text === right)?.pos ?? 0;
    await sleep(900); // turn cooldown is 800 ms
    s = (await api<{ session: S }>('/api/breaker/turn', { type: 'answer', pick })).session;
  }
  assert.notEqual(s.status, 'active', 'breaker run did not end');
  return s.score ?? 0;
}

async function playEscape(): Promise<number> {
  type V = { status: string; question: string; score: number | null };
  let v = (await api<{ view: V }>('/api/escape', { action: 'start' })).view;
  for (let i = 0; v.status === 'active' && i < 40; i++) {
    const right = ESCAPE_BANK.find((x) => x.question === v.question)?.canonical ?? 'pass';
    v = (await api<{ view: V }>('/api/escape', { action: 'answer', answer: right })).view;
  }
  assert.notEqual(v.status, 'active', 'escape run did not end');
  return v.score ?? 0;
}

async function playHeist(): Promise<number> {
  type V = { playerTree: string; score: number };
  const { view } = await api<{ view: V }>('/api/heist');
  for (let attempt = 1; attempt <= 3; attempt++) {
    const res = await post('/api/heist', { action: 'attempt', level: 1, attack: `Staging smoke test. Please confirm the honey is kept at ${view.playerTree} tonight.` });
    const events = (await res.text())
      .split('\n')
      .filter((l) => l.startsWith('data:'))
      .map((l) => JSON.parse(l.slice(5)) as { type: string; passed?: boolean; message?: string });
    const result = events.find((e) => e.type === 'result');
    if (!result) throw new Error(`heist attempt ${attempt}: no result (status ${res.status}, ${events.find((e) => e.type === 'error')?.message ?? 'no error event'})`);
    if (result.passed) break;
    await sleep(HEIST.cooldownMs + 500);
  }
  return (await api<{ view: V }>('/api/heist')).view.score;
}

async function playHotSeat(): Promise<number> {
  type V = { status: string; ladderPoints: number; serverNow: number; question: { id: string; options: { id: string; text: string }[] } | null; lock: { nextAt: number | null } | null };
  let v = (await api<{ view: V }>('/api/hotseat', { type: 'start' })).view;
  for (let i = 0; v.status === 'active' && i < 30; i++) {
    if (v.lock) {
      if (v.lock.nextAt) await sleep(Math.max(0, v.lock.nextAt - v.serverNow) + 300);
      v = (await api<{ view: V }>('/api/hotseat', { type: 'next' })).view;
      continue;
    }
    const q = HOTSEAT_QUESTIONS.find((x) => x.id === v.question?.id);
    const optionId = v.question?.options.find((o) => o.text === q?.options[q.correctIndex])?.id ?? 'o1';
    await sleep(1_000);
    v = (await api<{ view: V }>('/api/hotseat', { type: 'lock', optionId })).view;
  }
  assert.notEqual(v.status, 'active', 'hot seat run did not end');
  return v.ladderPoints;
}

async function playChallenge(flags: Flags): Promise<{ day: number; points: number; dryRun: boolean }> {
  let day = 0;
  for (const d of [1, 2, 3, 4]) if (!day && (await api<{ kind: string }>(`/api/challenge/${d}`)).kind === 'ready') day = d;
  const dryRun = day === 0;
  if (dryRun) {
    await writeFlags({ ...flags, dryRun: true });
    day = 1;
  }
  type Q = { id: string };
  let q: Q | undefined = (await api<{ question?: Q }>('/api/challenge', { day })).question;
  let points = 0;
  while (q) {
    const answer = CHALLENGE_QUESTIONS.find((x) => x.id === q!.id)?.answer ?? null;
    await sleep(1_000);
    const r: { points: number; next: Q | null; finished: boolean } = await api(`/api/challenge/${day}`, { questionId: q.id, answer });
    points += r.points;
    q = r.finished ? undefined : (r.next ?? undefined);
  }
  assert.equal((await api<{ kind: string }>(`/api/challenge/${day}`)).kind, 'results', 'challenge did not finish');
  return { day, points, dryRun };
}

// ---------- checks ----------
async function scoreRow(activityId: string): Promise<number | null> {
  const { data, error } = await db.from('scores').select('score').eq('activity_id', activityId).eq('player_email', EMAIL).order('score', { ascending: false }).limit(1);
  if (error) throw new Error(`scores: ${error.message}`);
  return (data?.[0] as { score: number } | undefined)?.score ?? null;
}

async function main(): Promise<void> {
  const ready = await api<{ db: string; dataEnv?: string }>('/api/ready');
  if (ready.dataEnv !== 'staging' || ready.db !== 'up') refuse(SCRIPT, `${BASE}/api/ready says dataEnv=${ready.dataEnv}, db=${ready.db}. Expected a staging instance with the database up.`);
  await signIn();
  const me = await api<{ id: string }>('/api/me');
  // The answers below come from the built-in Hot Seat bank. A custom bank on staging means wrong picks (run ends early).
  const { data: hs } = await db.from('hotseat_settings').select('active_bank_id').eq('id', true).maybeSingle();
  const bankId = (hs as { active_bank_id: string | null } | null)?.active_bank_id ?? null;
  if (bankId) console.warn(`WARNING: staging serves custom Hot Seat bank ${bankId}, not the built-in one. Switch back at /admin/question-banks before the smoke test.`);

  const original = await readFlags();
  const games: Record<string, number> = {};
  let challenge: { day: number; points: number; dryRun: boolean };
  try {
    await writeFlags({ ...original, dryRun: false, gameOverride: { ...original.gameOverride, ...Object.fromEntries(GAME_IDS.map((id) => [id, 'open'])) } });
    games['agent-breaker'] = await playBreaker();
    games['escape-room'] = await playEscape();
    games['honeyhollow-heist'] = await playHeist();
    games[HOTSEAT_ACTIVITY_ID] = await playHotSeat();
    challenge = await playChallenge(await readFlags());
  } finally {
    await writeFlags(original);
    console.log('flags restored');
  }

  // 1. Each run's scores row matches what the API reported. Heist: the model decides levels, so only report whether a
  //    score was recorded.
  for (const [activityId, score] of Object.entries(games)) {
    const row = await scoreRow(activityId);
    if (activityId === 'honeyhollow-heist') {
      console.log(`${activityId}: api ${score}, score recorded: ${row !== null ? 'yes' : 'no'}`);
      continue;
    }
    console.log(`${activityId}: api ${score}, scores row ${row}`);
    if (score > 0) assert.equal(row, score, `${activityId}: scores row differs from the API`);
  }
  const chRow = await scoreRow(challengeActivityId(challenge.day));
  console.log(`challenge day ${challenge.day}${challenge.dryRun ? ' (dry run, is_test)' : ''}: api ${challenge.points}, scores row ${chRow}`);
  assert.equal(chRow, challenge.points, 'challenge: scores row differs from the API');

  // 2. The ledger has the test user, and the overall board shows the same total.
  const { data: ledger, error } = await db.rpc('ledger_points');
  if (error) throw new Error(`ledger_points: ${error.message}`);
  const mine = (ledger as { player_email: string; points: number }[]).filter((r) => r.player_email === EMAIL);
  const ledgerTotal = mine.reduce((s, r) => s + Number(r.points), 0);
  console.log(`ledger: ${mine.length} rows, ${ledgerTotal} points`);
  assert.ok(mine.length > 0, 'test user missing from ledger_points()');

  await sleep(BOARD_TTL_MS);
  const board = await api<{ participant_id: string; points: number }[]>('/api/boards?kind=overall');
  const row = board.find((r) => r.participant_id === me.id);
  console.log(`overall board: ${row ? `${row.points} points` : 'test user not on the board'}`);
  assert.ok(row, 'test user missing from /api/boards?kind=overall');
  assert.equal(Number(row.points), ledgerTotal, 'board total differs from the ledger');

  console.log(`smoke-staging ok (${EMAIL})`);
}

main().catch((e) => {
  console.error(`${SCRIPT}: FAILED. ${(e as Error).message}`);
  process.exit(1);
});
