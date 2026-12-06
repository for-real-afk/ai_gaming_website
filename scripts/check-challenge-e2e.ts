// Daily challenge, Monday end to end, three players on the server's own clock (mock store, Date.now stubbed):
//  A: 5/5 fast            B: right/wrong/slow/timeout mix            C: refresh, double submit, closed tab mid-run, reload after finishing
// Expected points are worked out here from the CHALLENGE constants in points.ts (not from the engine), then the
// same scores go through the SQL ledger (PGlite, all migrations + prod seed) and must come out equal (cap included).
// Also: locked before Monday 20:05, closed after Tuesday 16:00, no answer in any question sent before answering.
// Run: npx tsx --conditions=react-server scripts/check-challenge-e2e.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CHALLENGE } from '../src/lib/points';
import { toMinutes } from '../src/lib/event';
import { CHALLENGE_QUESTIONS } from '../src/lib/challenge/questions';
import { FEEDBACK_MS, QUESTION_MS } from '../src/lib/challenge/shared';
import { answerQuestion, dayState, startChallenge } from '../src/lib/challenge/service';
import type { Player } from '../src/lib/breaker/team';
import { migratedDb } from './check-rls';

process.env.NEXT_PUBLIC_DATA_SOURCE = 'mock';
delete process.env.DRY_RUN;

let clock = Date.parse('2026-12-07T14:40:00Z'); // Mon 20:10 IST
Date.now = () => clock;
const wait = (ms: number) => (clock += ms);
const MON_2010 = { date: '2026-12-07', minutes: toMinutes('20:10') };

const player = (k: string): Player => ({ email: `${k}@mediamint.com`, playerKey: `${k}@mediamint.com`, displayName: k, isAdmin: false });
const answerOf = (id: string) => CHALLENGE_QUESTIONS.find((q) => q.id === id)!.answer;
const LEAK_KEYS = ['answer', 'correctOptionId', 'correctText', 'explanation', 'correct'];

/** Points for one right answer with `remainingMs` left, from points.ts alone. */
const right = (remainingMs: number) => CHALLENGE.correct + Math.min(CHALLENGE.speedMax, Math.floor(remainingMs / CHALLENGE.speedStepMs) * CHALLENGE.speedPerStep);

function assertNoLeak(q: object, where: string): void {
  for (const k of LEAK_KEYS) assert.ok(!(k in q), `${where}: question sent with "${k}" before it was answered`);
}

async function current(p: Player): Promise<{ id: string }> {
  const s = await dayState(p, 1, MON_2010);
  assert.equal(s.kind, 'playing', `${p.displayName} should be mid-run`);
  if (s.kind !== 'playing') throw new Error('unreachable');
  assertNoLeak(s.question, `${p.displayName} q${s.question.index}`);
  return s.question;
}

/** Answers the current question after `afterMs` (counted from when it started, feedback pause included). */
async function play(p: Player, afterMs: number, how: 'right' | 'wrong' | 'timeout') {
  const q = await current(p);
  wait(afterMs);
  const given = how === 'right' ? answerOf(q.id) : how === 'wrong' ? 'zzz' : null;
  const r = await answerQuestion(p, 1, q.id, given);
  if (r.next) assertNoLeak(r.next, `${p.displayName} next`);
  wait(FEEDBACK_MS);
  return r;
}

async function finalScore(p: Player): Promise<number> {
  const s = await dayState(p, 1, MON_2010);
  assert.equal(s.kind, 'results', `${p.displayName} should be finished`);
  return s.kind === 'results' ? s.results.score : -1;
}

async function main(): Promise<void> {
  const [a, b, c, d] = ['asha', 'bilal', 'chen', 'dev'].map(player);

  // Window: Monday unlocks at 20:05, closes Tuesday 16:00.
  await assert.rejects(startChallenge(d, 1, { date: '2026-12-07', minutes: toMinutes('20:04') }), /hasn’t unlocked/);
  await assert.rejects(startChallenge(d, 1, { date: '2026-12-08', minutes: toMinutes('16:00') }), /has closed/);

  // A: five right answers, 4 s each (26 s left: full speed bonus) = 5 x 8 + perfect + finish.
  await startChallenge(a, 1, MON_2010);
  for (let i = 0; i < 5; i++) await play(a, 4_000, 'right');
  const expectA = 5 * right(QUESTION_MS - 4_000) + CHALLENGE.perfect + CHALLENGE.finish;
  assert.equal(await finalScore(a), expectA, 'A');

  // B: right at 15 s, wrong, right at 25 s, timeout (answered 40 s late), right at 1 s.
  await startChallenge(b, 1, MON_2010);
  await play(b, 15_000, 'right');
  await play(b, 3_000, 'wrong');
  await play(b, 25_000, 'right');
  const timedOut = await play(b, 40_000, 'right'); // a right answer after the deadline still counts as a timeout
  assert.equal(timedOut.timedOut, true, 'B: late answer is a timeout');
  await play(b, 1_000, 'right');
  const expectB = right(15_000) + 0 + right(5_000) + 0 + right(29_000) + CHALLENGE.finish;
  assert.equal(await finalScore(b), expectB, 'B');

  // C: right at 9 s, refresh keeps the same question and clock, double submit is refused, tab closed for 5 minutes.
  await startChallenge(c, 1, MON_2010);
  await play(c, 9_000, 'right');
  const q2 = await current(c);
  wait(6_000);
  const again = await current(c);
  assert.equal(again.id, q2.id, 'C: refresh resumes the same question');
  const reloaded = await dayState(c, 1, MON_2010);
  assert.equal(reloaded.kind === 'playing' && reloaded.scoreSoFar, right(21_000), 'C: reload restores the running total');
  assert.ok((again as { remainingMs: number }).remainingMs <= QUESTION_MS - 6_000 + FEEDBACK_MS, 'C: refresh does not reset the timer');
  await answerQuestion(c, 1, q2.id, answerOf(q2.id)); // 6 s + the feedback pause after Q1
  await assert.rejects(answerQuestion(c, 1, q2.id, answerOf(q2.id)), /already answered/, 'C: double submit');
  await startChallenge(c, 1, MON_2010).then((s) => assert.equal(s.kind, 'playing', 'C: start again resumes, never restarts'));
  wait(5 * 60_000); // Q3 runs out with nobody watching; Q4 starts when C comes back
  await play(c, 2_000, 'right');
  await play(c, 2_000, 'right');
  const expectC = right(21_000) + right(QUESTION_MS - 6_000 + FEEDBACK_MS) + 0 + right(28_000) + right(28_000) + CHALLENGE.finish;
  assert.equal(await finalScore(c), expectC, 'C');
  // Reload after finishing: results with the same score; Start again shows results, never a second run.
  wait(60_000);
  const after = await dayState(c, 1, MON_2010);
  assert.equal(after.kind, 'results', 'C: reload after finishing shows results');
  assert.equal((await startChallenge(c, 1, MON_2010)).kind, 'results', 'C: start after finishing does not replay');
  assert.equal(await finalScore(c), expectC, 'C: score unchanged after reload');

  // The same scores through the SQL ledger (plus one over the cap) match points.ts.
  const db = await migratedDb();
  await db.exec(readFileSync('deploy/prod-seed.sql', 'utf8'));
  const rows: [string, number][] = [
    [a.playerKey, expectA],
    [b.playerKey, expectB],
    [c.playerKey, expectC],
    [d.playerKey, CHALLENGE.dayCap + 10],
  ];
  for (const [email, score] of rows) await db.query(`insert into public.scores (activity_id, player_email, score) values ('challenge-mon', $1, $2)`, [email, score]);
  const { rows: ledger } = await db.query<{ player_email: string; points: string }>(
    `select player_email, sum(points) points from public.ledger_points() where day_number = 1 group by 1`,
  );
  for (const [email, score] of rows) {
    const got = Number(ledger.find((r) => r.player_email === email)?.points);
    assert.equal(got, Math.min(score, CHALLENGE.dayCap), `SQL ledger for ${email}`);
  }

  console.log(`challenge e2e ok (Monday: A ${expectA}, B ${expectB}, C ${expectC}; ledger = points.ts, cap ${CHALLENGE.dayCap})`);
}

// Exit explicitly: with Date.now stubbed, interval-based caches never see time pass and keep the process alive.
main().then(() => process.exit(0)).catch((e) => {
  console.error(e);
  process.exit(1);
});
