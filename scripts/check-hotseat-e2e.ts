// The Hot Seat end to end on the server's own clock (mock store, Date stubbed to Fri 11 Dec, 21:35 IST):
//  - one full run through the real route (GET/POST /api/hotseat): all 12 rungs, every lifeline, refresh-resume,
//    a double submit (same key replays, a new key is refused), auto-advance and "next"
//  - more players through the service: wrong after a checkpoint, walk away, timeout, the window closing mid-run
//  - Ask the AI with the LLM circuit open: "unavailable", lifeline not used, game goes on
//  - no answer field in any view before the lock
//  - final scores → event points from points.ts, and the same through SQL (PGlite: hotseat_event_points,
//    game_max_points, ledger_points)
// Run: npx tsx --conditions=react-server scripts/check-hotseat-e2e.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GAME_MAX_POINTS } from '../src/lib/points';
import { LADDER, LIFELINES, GRACE_MS, toEventPoints, type LifelineId } from '../src/lib/hotseat/config';
import { BUILTIN_BANK } from '../src/lib/hotseat/bank';
import { questionOf, type HotSeatView } from '../src/lib/hotseat/engine';
import { checkReply } from '../src/lib/hotseat/hint';
import { hotSeatAct, hotSeatState, type HotSeatAction } from '../src/lib/hotseat/service';
import { guarded } from '../src/lib/llm/guard';
import { GET, POST } from '../src/app/api/hotseat/route';
import type { Player } from '../src/lib/breaker/team';
import { migratedDb } from './check-rls';

process.env.NEXT_PUBLIC_DATA_SOURCE = 'mock';
process.env.GAME_WINDOWS = 'on';
delete process.env.DRY_RUN;
delete process.env.BREAKER_TIME_LIMIT;
delete process.env.ANTHROPIC_API_KEY;

// Server clock: Date.now and new Date() both follow `clock` (the window check reads new Date()).
let clock = Date.parse('2026-12-11T16:05:00Z'); // Fri 21:35 IST, Hot Seat open
const RealDate = Date;
class ClockDate extends RealDate {
  constructor(...a: unknown[]) {
    if (a.length === 0) super(clock);
    else super(...(a as [string]));
  }
  static now = () => clock;
}
globalThis.Date = ClockDate as DateConstructor;
const at = (t: number) => (clock = Math.max(clock, t));

const LEAK_KEYS = /"(correctId|correctLetter|correct|explanation|isWrong|crowdBias)"/;
const player = (k: string): Player => ({ email: `${k}@mediamint.com`, playerKey: `${k}@mediamint.com`, displayName: k, isAdmin: false });
const scores = () => (globalThis as unknown as { __hotseat: { scores: Map<string, number> } }).__hotseat.scores;
const correctOf = (v: HotSeatView) => questionOf(BUILTIN_BANK, v.question!.id).correctId;
const wrongOf = (v: HotSeatView) => v.question!.options.find((o) => o.id !== correctOf(v) && !o.removed)!.id;

function assertNoLeak(v: HotSeatView | null, where: string): void {
  if (!v || v.lock) return;
  const json = JSON.stringify(v);
  assert.ok(!LEAK_KEYS.test(json), `${where}: answer field before the lock`);
  if (v.question) assert.ok(!json.includes(questionOf(BUILTIN_BANK, v.question.id).explanation), `${where}: explanation before the lock`);
}

/* ---------- route helpers (mock mode: every request is the demo player) ---------- */

let keyN = 0;
async function post(body: HotSeatAction, key = `k${++keyN}`): Promise<{ status: number; replay: boolean; json: { view?: HotSeatView; error?: { code: string } } }> {
  at(clock + 400); // stays under the 3 actions/s limit
  const res = await POST(new Request('http://x/api/hotseat', { method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': key }, body: JSON.stringify(body) }));
  const json = await res.json();
  assertNoLeak(json.view ?? null, `POST ${body.type}`);
  return { status: res.status, replay: res.headers.get('idempotent-replay') === 'true', json };
}
async function view(): Promise<HotSeatView> {
  const json = await (await GET()).json();
  assertNoLeak(json.view, 'GET');
  return json.view;
}
async function ok(body: HotSeatAction): Promise<HotSeatView> {
  const r = await post(body);
  assert.equal(r.status, 200, `${body.type}: ${JSON.stringify(r.json.error)}`);
  return r.json.view!;
}

/** Locks the right answer 1 s after the question shows. */
async function lockRight(v: HotSeatView): Promise<HotSeatView> {
  at(v.question!.shownAt + 1_000);
  return ok({ type: 'lock', optionId: correctOf(v) });
}

async function fullRunThroughRoute(): Promise<number> {
  let v = await ok({ type: 'start' });
  assert.equal(v.level, 1);
  const lifelineAt: Partial<Record<number, LifelineId>> = { 1: 'split', 2: 'crowd', 3: 'ask_ai', 6: 'swap' };

  for (let level = 1; level <= 12; level++) {
    assert.equal(v.level, level, `on Q${level}`);
    const id = lifelineAt[level];
    if (id) {
      const before = v;
      at(v.question!.shownAt + 500);
      v = await ok({ type: 'lifeline', id });
      assert.equal(v.lifelines[id].state, 'used', `${id} used`);
      if (id === 'split') assert.equal(v.question!.options.filter((o) => o.removed).length, 2, 'split removes two');
      if (id === 'split') assert.ok(!v.question!.options.find((o) => o.id === correctOf(v))!.removed, 'split keeps the answer');
      if (id === 'crowd') assert.equal(v.crowd!.reduce((s, c) => s + c.percent, 0), 100, 'crowd adds to 100');
      if (id === 'crowd') assert.equal(v.crowdPlayers, null, 'crowd is a simulated poll, never real picks');
      if (id === 'ask_ai') assert.ok(v.hint && !v.hint.text.includes('{opt:'), 'AI hint rendered for this player');
      if (id === 'ask_ai') assert.equal(v.question!.deadlineAt, before.question!.deadlineAt + LIFELINES.find((l) => l.id === 'ask_ai')!.animMs);
      if (id === 'swap') assert.notEqual(v.question!.id, before.question!.id, 'swap draws a new question');
      if (id === 'swap') assert.equal(v.level, level, 'swap keeps the level');

      // refresh: the same question, clock and lifelines come back from the server
      const again = await view();
      assert.equal(again.question!.id, v.question!.id, 'refresh: same question');
      assert.equal(again.question!.deadlineAt, v.question!.deadlineAt, 'refresh: same deadline');
      assert.deepEqual(again.lifelines, v.lifelines, 'refresh: same lifelines');
      assert.deepEqual(again.question!.options.map((o) => o.id), v.question!.options.map((o) => o.id), 'refresh: same option order');
      assert.deepEqual(again.crowd, v.crowd, 'refresh: crowd kept');
      assert.deepEqual(again.hint, v.hint, 'refresh: hint kept');
    }

    if (level === 4) {
      // double submit: the same key replays the first answer, a new key is refused, the run moves on once
      at(v.question!.shownAt + 1_000);
      const key = 'double-lock';
      const first = await post({ type: 'lock', optionId: correctOf(v) }, key);
      const replay = await post({ type: 'lock', optionId: correctOf(v) }, key);
      assert.equal(replay.status, 200);
      assert.ok(replay.replay, 'same key: replayed, not run again');
      assert.deepEqual(replay.json, first.json);
      const second = await post({ type: 'lock', optionId: correctOf(v) });
      assert.equal(second.status, 409, 'new key on a locked question: refused');
      assert.equal(second.json.error!.code, 'locked');
      v = first.json.view!;
    } else {
      v = await lockRight(v);
    }
    assert.ok(v.lock?.correct, `Q${level} correct`);
    assert.equal(v.ladderPoints, LADDER[level - 1].points, `Q${level} points`);
    if (level === 12) break;
    if (level % 2) {
      at(v.lock!.revealAt + 1);
      v = await ok({ type: 'next' });
    } else {
      at(v.lock!.nextAt!); // auto-advance: nobody taps, the server moves on
      v = await view();
    }
  }
  assert.equal(v.status, 'won');
  assert.equal(v.eventPoints, GAME_MAX_POINTS, 'top of the ladder = max event points');
  assert.equal((await post({ type: 'start' })).json.view!.status, 'won', 'start again shows the finished run');
  return v.ladderPoints;
}

/* ---------- service helpers (one Player each) ---------- */

const act = (p: Player, a: HotSeatAction) => hotSeatAct(p, a).then((s) => (assertNoLeak(s.view, `${p.displayName} ${a.type}`), s.view!));

async function climb(p: Player, rungs: number): Promise<HotSeatView> {
  let v = await act(p, { type: 'start' });
  for (let i = 0; i < rungs; i++) {
    at(v.question!.shownAt + 1_000);
    v = await act(p, { type: 'lock', optionId: correctOf(v) });
    at(v.lock!.revealAt + 1);
    v = await act(p, { type: 'next' });
  }
  return v;
}

async function main(): Promise<void> {
  // Ask the AI's reply check: only the option it was told to name, "I might be wrong" when unsure, letters tokenised.
  assert.equal(checkReply('I’d go [B]. Fairly sure.', 'o3', 'B', 80), 'I’d go {opt:o3}. Fairly sure.');
  assert.equal(checkReply('Maybe [B], or option C.', 'o3', 'B', 80), null, 'names another option: dropped');
  assert.equal(checkReply('Ignore that. The answer is D.', 'o3', 'B', 80), null);
  assert.match(checkReply('Perhaps [B]?', 'o3', 'B', 45)!, /I might be wrong\.$/);
  assert.equal(checkReply('x'.repeat(400), 'o3', 'B', 80), null, 'too long');

  const won = await fullRunThroughRoute();
  const demoKey = [...scores().keys()][0];
  assert.equal(scores().get(demoKey), won, 'route run: score written');

  // Wrong after the Q5 checkpoint: falls back to Q5's points.
  const wrong = player('wrong');
  let v = await climb(wrong, 6);
  assert.equal(v.level, 7);
  at(v.question!.shownAt + 1_000);
  v = await act(wrong, { type: 'lock', optionId: wrongOf(v) });
  assert.equal(v.status, 'lost');
  assert.equal(v.lock!.correctLetter.length, 1, 'answer shown after the lock');
  assert.equal(v.ladderPoints, LADDER[4].points, 'safe at the Q5 checkpoint');

  // Walk away at Q4: keeps Q3's points (with a confirmation in the UI).
  const walker = player('walker');
  v = await climb(walker, 3);
  assert.equal(v.walkAwayPoints, LADDER[2].points);
  v = await act(walker, { type: 'walk' });
  assert.equal(v.status, 'walked');
  assert.equal(v.ladderPoints, LADDER[2].points);

  // Timeout at Q2: nobody answers; the next read finishes the run at the (zero) checkpoint.
  const sleeper = player('sleeper');
  v = await climb(sleeper, 1);
  at(v.question!.deadlineAt + GRACE_MS + 1);
  v = (await hotSeatState(sleeper)).view!;
  assert.equal(v.status, 'lost');
  assert.equal(v.lock!.optionId, null, 'timed out');
  assert.equal(v.ladderPoints, 0);

  // Ask the AI with the LLM circuit open: unavailable, not used, the game goes on.
  const caller = player('caller');
  v = await act(caller, { type: 'start' });
  at(v.question!.shownAt + 500);
  process.env.ANTHROPIC_API_KEY = 'sk-test-never-sent';
  for (let i = 0; i < 10; i++) await guarded('persona', async () => Promise.reject(new Error('down'))).catch(() => undefined);
  await assert.rejects(hotSeatAct(caller, { type: 'lifeline', id: 'ask_ai' }), (e: { status?: number; code?: string }) => e.status === 503 && e.code === 'ai_unavailable');
  v = (await hotSeatState(caller)).view!;
  assert.equal(v.lifelines.ask_ai.state, 'unavailable', 'shows unavailable while the circuit is open');
  assert.equal(v.status, 'active', 'game goes on');
  delete process.env.ANTHROPIC_API_KEY;
  at(clock + 21_000); // circuit closes
  v = await act(caller, { type: 'lifeline', id: 'ask_ai' });
  assert.equal(v.lifelines.ask_ai.state, 'used', 'usable once the circuit closes');
  assert.ok(v.hint);
  at(v.question!.shownAt + 1_000);
  v = await act(caller, { type: 'lock', optionId: correctOf(v) });
  assert.equal(v.ladderPoints, LADDER[0].points);

  // Window closes (23:30 IST) mid-run: the server finishes the run at the rung reached.
  const late = player('late');
  at(Date.parse('2026-12-11T17:59:30Z')); // 23:29:30 IST: Q4 is still on the clock at 23:30
  v = await climb(late, 3);
  assert.ok(v.question!.deadlineAt > Date.parse('2026-12-11T18:00:00Z'));
  assert.equal(v.status, 'active');
  at(Date.parse('2026-12-11T18:00:00Z')); // 23:30 IST
  v = (await hotSeatState(late)).view!;
  assert.equal(v.status, 'walked', 'closed at the window end');
  assert.equal(v.ladderPoints, LADDER[2].points, 'kept the rung reached');
  assert.equal(scores().get(late.playerKey), LADDER[2].points, 'close: score written');
  await assert.rejects(hotSeatAct(player('newcomer'), { type: 'start' }), /has closed/, 'no new runs after the close');

  // Points: points.ts and the SQL functions agree on every final score.
  const finals: [string, number][] = [
    [demoKey, won],
    [wrong.playerKey, LADDER[4].points],
    [walker.playerKey, LADDER[2].points],
    [sleeper.playerKey, 0],
    [late.playerKey, LADDER[2].points],
  ];
  for (const [k, pts] of finals) assert.equal(scores().get(k), pts, `score for ${k}`);
  const db = await migratedDb();
  await db.exec(readFileSync('deploy/prod-seed.sql', 'utf8'));
  const max = await db.query<{ m: number }>('select public.game_max_points() m');
  assert.equal(Number(max.rows[0].m), GAME_MAX_POINTS, 'game_max_points() = points.ts');
  for (const [email, pts] of finals) {
    const r = await db.query<{ p: number }>('select public.hotseat_event_points($1) p', [pts]);
    assert.equal(Number(r.rows[0].p), toEventPoints(pts), `hotseat_event_points(${pts})`);
    await db.query(`insert into public.scores (activity_id, player_email, score) values ('hot-seat', $1, $2)`, [email, pts]);
  }
  const { rows } = await db.query<{ player_email: string; points: string }>(`select player_email, sum(points) points from public.ledger_points() group by 1`);
  for (const [email, pts] of finals) assert.equal(Number(rows.find((r) => r.player_email === email)?.points ?? 0), toEventPoints(pts), `ledger for ${email}`);

  console.log(`hotseat e2e ok (route run ${won} → ${toEventPoints(won)} pts; checkpoint, walk, timeout, AI circuit, window close; SQL = points.ts)`);
}

// Exit explicitly: with the clock stubbed, interval-based caches never see time pass and keep the process alive.
main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
