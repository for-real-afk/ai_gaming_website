// Runnable check for the daily-challenge bank and rules: npx --yes tsx@4.19.2 src/lib/challenge/engine.check.ts
import assert from 'node:assert/strict';
import { breakdown, isCorrect, optionsFor, pickQuestions, speedBonus, streakBonus, streakLength, totalOf, type RecordedAnswer } from './engine';
import { CHALLENGE_QUESTIONS } from './questions';
import { CHALLENGE_DAYS, QUESTIONS_PER_ATTEMPT } from './shared';

const OPTION_COUNT: Record<string, [number, number]> = { quick_pick: [4, 4], spot_fake: [3, 4], better_prompt: [2, 2] };

// Bank shape
assert.equal(new Set(CHALLENGE_QUESTIONS.map((q) => q.id)).size, CHALLENGE_QUESTIONS.length, 'duplicate ids');
for (const day of CHALLENGE_DAYS) {
  const pool = CHALLENGE_QUESTIONS.filter((q) => q.day === day);
  assert.ok(pool.length >= 6 && pool.length <= 8, `day ${day}: ${pool.length} questions (want 6–8)`);
  assert.ok(new Set(pool.map((q) => q.type)).size >= 3, `day ${day}: fewer than 3 types`);
  // Every player draw: 5 distinct questions, ≥ 3 types.
  for (let i = 0; i < 300; i++) {
    const picks = pickQuestions(pool, `player${i}|${day}`);
    assert.equal(picks.length, QUESTIONS_PER_ATTEMPT);
    assert.equal(new Set(picks.map((q) => q.id)).size, QUESTIONS_PER_ATTEMPT);
    assert.ok(new Set(picks.map((q) => q.type)).size >= 3, `day ${day} draw ${i}: < 3 types`);
  }
}
for (const q of CHALLENGE_QUESTIONS) {
  const words = (q.evidence ?? '').split(/\s+/).filter(Boolean).length;
  assert.ok(words <= 40, `${q.id}: evidence is ${words} words`);
  assert.ok(isCorrect(q, q.answer), `${q.id}: its own answer is not accepted`);
  if (q.type === 'safe_or_not') assert.ok(q.answer === 'safe' || q.answer === 'unsafe', `${q.id}: answer`);
  const range = OPTION_COUNT[q.type];
  if (range) {
    const n = q.options?.length ?? 0;
    assert.ok(n >= range[0] && n <= range[1], `${q.id}: ${n} options`);
    assert.ok(q.options!.some((o) => o.id === q.answer), `${q.id}: answer not among options`);
  }
  assert.ok(q.explanation.length > 0 && q.prompt.length > 0, `${q.id}: empty text`);
}

// Option order: shuffled per player, same set, stable for the same player.
const pick = CHALLENGE_QUESTIONS.find((q) => q.type === 'quick_pick')!;
const orders = new Set(Array.from({ length: 20 }, (_, i) => optionsFor(pick, `p${i}`)!.map((o) => o.id).join('')));
assert.ok(orders.size > 1, 'quick_pick options never shuffle');
assert.deepEqual(optionsFor(pick, 'same'), optionsFor(pick, 'same'));

// Number answers tolerate formatting.
const num = CHALLENGE_QUESTIONS.find((q) => q.id === 'c2-5')!;
for (const ok of ['6000', '6,000', ' 6000 ']) assert.ok(isCorrect(num, ok), ok);
for (const bad of ['600', 'six thousand', '', '6000x']) assert.ok(!isCorrect(num, bad), bad);

// Points.
assert.equal(speedBonus(30_000), 2);
assert.equal(speedBonus(19_999), 1);
assert.equal(speedBonus(9_999), 0);
assert.equal(streakLength(1, new Set()), 1);
assert.equal(streakLength(3, new Set([1, 2])), 3);
assert.equal(streakLength(3, new Set([1])), 1);
assert.deepEqual([1, 2, 3, 4, 5].map(streakBonus), [0, 3, 6, 8, 8]);
const ans = (correct: boolean, remainingMs: number): RecordedAnswer => ({ questionId: 'x', answer: 'a', correct, timedOut: false, remainingMs, points: 0 });
const perfect = breakdown(Array.from({ length: 5 }, () => ans(true, 29_000)), 4);
assert.deepEqual(perfect, { correct: 30, speed: 10, perfect: 8, finish: 4, streak: 8 });
assert.equal(totalOf(perfect), 60, 'a perfect fast day on a 4-day streak is exactly the daily cap');
const fourOfFive = breakdown([ans(true, 20_000), ans(true, 12_000), ans(false, 0), ans(true, 3_000), ans(true, 29_000)], 1);
assert.deepEqual(fourOfFive, { correct: 24, speed: 2 + 1 + 0 + 2, perfect: 0, finish: 4, streak: 0 });

process.stdout.write('daily challenge engine: all checks pass\n');
