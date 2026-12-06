// Draft Agent Breaker trivia (DRAFT_QUESTIONS): stays out of the live pool until reviewed, every draft has an
// evidence card and four distinct options, and the number answers are recomputed from points.ts / the engine.
// Run: npx tsx --conditions=react-server scripts/check-breaker-drafts.ts
import assert from 'node:assert/strict';
import { DRAFT_QUESTIONS, QUESTIONS } from '../src/lib/breaker/questions';
import { breakdown, streakLength, totalOf, type RecordedAnswer } from '../src/lib/challenge/engine';
import { CHALLENGE, CHALLENGE_DAY_MAX, GAME_MAX_POINTS } from '../src/lib/points';
import { CHALLENGE_LIVE_AT, CHALLENGE_CLOSES_AT, GAME_WINDOWS, HOT_SEAT_CLOSES_AT } from '../src/lib/windows';

const live = new Set(QUESTIONS.map((q) => q.id));
const answer = (id: string) => DRAFT_QUESTIONS.find((q) => q.id === id)!.options[0];
const rec = (correct: boolean, remainingMs: number): RecordedAnswer => ({ questionId: 'x', answer: 'x', correct, timedOut: false, remainingMs, points: 0 });

assert.equal(DRAFT_QUESTIONS.length, 24);
assert.equal(new Set(DRAFT_QUESTIONS.map((q) => q.id)).size, 24, 'draft ids unique');
for (const q of DRAFT_QUESTIONS) {
  assert.equal(q.needs_review, true, `${q.id} must be needs_review`);
  assert.ok(!live.has(q.id), `${q.id}: drafts never ship live; switch them live in Admin → Questions`);
  assert.ok(q.evidence && q.evidence.length <= 200, `${q.id}: evidence card missing or too long`);
  assert.equal(new Set(q.options).size, 4, `${q.id}: options must be 4 distinct`);
  assert.ok(q.question.length <= 140, `${q.id}: question over 140 chars`);
}

// The facts the cards quote are still the config's facts.
assert.equal(GAME_WINDOWS['agent-breaker'].opens, '21:30');
assert.equal(GAME_WINDOWS['agent-breaker'].closes, '16:00');
assert.equal(HOT_SEAT_CLOSES_AT, '23:30');
assert.deepEqual([CHALLENGE_LIVE_AT[1], CHALLENGE_LIVE_AT[2], CHALLENGE_CLOSES_AT], ['20:05', '18:00', '16:00']);
assert.deepEqual([CHALLENGE.correct, CHALLENGE.speedStepMs, CHALLENGE.speedMax, CHALLENGE.perfect, CHALLENGE.finish], [6, 10_000, 2, 8, 4]);
assert.deepEqual(CHALLENGE.streak, [0, 3, 6, 8]);

// tw-04: 3 right with 12 s left, 2 wrong, first day.
const b4 = breakdown([rec(true, 12_000), rec(true, 12_000), rec(true, 12_000), rec(false, 0), rec(false, 0)], 1);
assert.equal(String(totalOf(b4)), answer('tw-04'));
// tw-05: 5/5 with 25 s left each, first day.
assert.equal(String(totalOf(breakdown(Array.from({ length: 5 }, () => rec(true, 25_000)), 1))), answer('tw-05'));
// tw-06: 4 game nights + 4 challenge days.
assert.equal(String(4 * GAME_MAX_POINTS + 4 * CHALLENGE_DAY_MAX), answer('tw-06'));
// tw-07: Mon, Tue, Thu played; Thursday's streak.
const thu = streakLength(4, new Set([1, 2]));
assert.equal(CHALLENGE.streak[thu - 1] === 0 ? '0' : `+${CHALLENGE.streak[thu - 1]}`, answer('tw-07'));

// dw-*: arithmetic from the doc's facts.
assert.equal(String(3 * 6), answer('dw-02')); // Tue–Thu, 6 booths a night
assert.equal(String(4), answer('dw-09')); // Mon–Thu
assert.equal(String(3 + 4 + 3), answer('dw-10')); // top 3 + 4 daily + 3 games
const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const open = 24 * 60 - mins(GAME_WINDOWS['agent-breaker'].opens) + mins(GAME_WINDOWS['agent-breaker'].closes);
assert.equal(`${Math.floor(open / 60)} h ${open % 60} min`, answer('dw-12'));
assert.equal(CHALLENGE_LIVE_AT[1], answer('dw-01'));

console.log(`breaker drafts ok (${DRAFT_QUESTIONS.length} drafts, none built in live, answers match points.ts)`);
