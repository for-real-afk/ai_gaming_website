// Hot Seat engine checks: shuffle stable per run, server timers, lock/advance, checkpoints, walk away, lifelines,
// hint letters follow the shuffle, crowd real vs simulated. Run: npx tsx --conditions=react-server scripts/check-hotseat.ts
import assert from 'node:assert/strict';
import { LADDER, LIFELINES, suspenseMs, toEventPoints } from '../src/lib/hotseat/config';
import { BUILTIN_BANK as bank, hintRefs } from '../src/lib/hotseat/bank';
import { GAME_MAX_POINTS } from '../src/lib/points';
import { GRACE_MS, INTRO_LEAD_MS, QUESTION_LEAD_MS, advance, catchUp, lockIn, newRun, questionOf, toPercents, toView, useLifeline, walkAway, type Run } from '../src/lib/hotseat/engine';

const T0 = 1_000_000;
const start = (id = 'run-a') => newRun({ id, playerKey: 'p@x', windowId: 'hot-seat', isTest: false, bank, now: T0 });
const correctOf = (r: Run) => questionOf(bank, r.live!.questionId).correctId;
const wrongOf = (r: Run) => r.live!.order.find((o) => o !== correctOf(r) && !r.live!.removed.includes(o))!;
const throwsCode = (fn: () => unknown, code: string) => assert.throws(fn, (e: { code?: string }) => e.code === code);

// event points: 0 / 17 / 67 / 100 % of GAME_MAX_POINTS
assert.deepEqual([0, 1_000, 32_000, 125_000].map(toEventPoints), [0, 17, 67, 100].map((p) => Math.round((GAME_MAX_POINTS * p) / 100)));

// shuffle: stable for a run, differs between runs
let r = start();
assert.equal(r.live!.shownAt, T0 + INTRO_LEAD_MS);
assert.equal(r.live!.deadlineAt, T0 + INTRO_LEAD_MS + 30_000);
assert.deepEqual(start().live!.order, r.live!.order, 'same run id → same order');
const orders = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => start(id).live!.order.join());
assert.ok(new Set(orders).size > 1, 'different runs see different orders');

// no answer leaks before the lock
const v0 = toView(r, bank, T0);
assert.equal(v0.lock, null);
assert.ok(!JSON.stringify(v0).includes(questionOf(bank, r.live!.questionId).explanation));

// climb to Q5 (checkpoint) with correct answers, tapping "next" after the reveal
let now = r.live!.shownAt + 2_000;
for (let level = 1; level <= 5; level++) {
  r = lockIn(r, bank, correctOf(r), now);
  assert.equal(r.ladderPoints, LADDER[level - 1].points);
  const locked = r;
  throwsCode(() => advance(locked, bank, now + 10), 'too_soon');
  now = now + suspenseMs(level);
  r = advance(r, bank, now);
  assert.equal(r.level, level + 1);
  assert.equal(r.live!.shownAt, now + QUESTION_LEAD_MS);
  now = r.live!.shownAt + 1_000;
}
assert.equal(r.answers.length, 5);

// auto-advance via catchUp when the player does nothing after a correct lock
r = lockIn(r, bank, correctOf(r), now); // Q6 → 2,000
const nextAt = r.lock!.nextAt!;
assert.equal(catchUp(r, bank, nextAt - 1).level, 6);
r = catchUp(r, bank, nextAt);
assert.equal(r.level, 7);

// Ask the AI extends the deadline and names this player's letter for the option it means
const before = r.live!.deadlineAt;
now = r.live!.shownAt + 1_000;
r = useLifeline(r, bank, 'ask_ai', now);
assert.equal(r.live!.deadlineAt, before + LIFELINES.find((l) => l.id === 'ask_ai')!.animMs);
const meant = hintRefs(questionOf(bank, r.live!.questionId).aiHint!.text)[0];
const letter = 'ABCD'[r.live!.order.indexOf(meant as never)];
const view = toView(r, bank, now);
assert.ok(!view.hint!.text.includes('{opt:'), 'tokens rendered');
assert.ok(new RegExp(`\\b${letter}\\b`).test(view.hint!.text), `hint names this player's letter ${letter}: ${view.hint!.text}`);
const afterAsk = r;
throwsCode(() => useLifeline(afterAsk, bank, 'ask_ai', now), 'lifeline');

// Split Circuit: exactly two wrong options go; zapped options can't be locked
r = useLifeline(r, bank, 'split', now);
assert.equal(r.live!.removed.length, 2);
assert.ok(!r.live!.removed.includes(correctOf(r)));
const afterSplit = r;
throwsCode(() => lockIn(afterSplit, bank, afterSplit.live!.removed[0], now), 'bad_option');

// Crowd Pulse after Split: the two remaining options, adds to 100; simulated below 20 real picks
r = useLifeline(r, bank, 'crowd', now, { o1: 3 });
let cv = toView(r, bank, now);
assert.equal(cv.crowd!.length, 2);
assert.equal(cv.crowd!.reduce((s, c) => s + c.percent, 0), 100);
assert.equal(cv.crowdPlayers, null);
// ≥ 20 real picks: real shares, in this player's letter order
const keep = r.live!.order.filter((o) => !r.live!.removed.includes(o));
const real = useLifeline({ ...r, used: r.used.filter((u) => u !== 'crowd') }, bank, 'crowd', now, { [keep[0]]: 30, [keep[1]]: 10 });
cv = toView(real, bank, now);
assert.equal(cv.crowdPlayers, 40);
assert.deepEqual(cv.crowd, keep.map((o, i) => ({ letter: 'ABCD'[r.live!.order.indexOf(o)], percent: i === 0 ? 75 : 25 })));

// Swap: a different question at the same level, fresh full timer
r = lockIn(r, bank, correctOf(r), now); // Q7 → 4,000
now = r.lock!.revealAt;
r = advance(r, bank, now); // Q8
const oldQ = r.live!.questionId;
now = r.live!.shownAt + 500;
r = useLifeline(r, bank, 'swap', now);
assert.notEqual(r.live!.questionId, oldQ);
assert.equal(r.level, 8);
assert.equal(r.live!.deadlineAt - r.live!.shownAt, 45_000);

// walk away at Q8 keeps Q7's points
const walked = walkAway(r, bank, r.live!.shownAt + 1_000);
assert.equal(walked.status, 'walked');
assert.equal(walked.ladderPoints, 4_000);

// wrong at Q8 drops to the Q5 checkpoint
const lost = lockIn(r, bank, wrongOf(r), r.live!.shownAt + 1_000);
assert.equal(lost.status, 'lost');
assert.equal(lost.ladderPoints, 1_000);
assert.equal(toView(lost, bank, now).lock!.correct, false);
throwsCode(() => lockIn(lost, bank, correctOf(lost), now), 'over');

// timeout: server clock only; grace allowed, then a loss at the checkpoint
const t = r.live!.deadlineAt;
assert.equal(lockIn(r, bank, correctOf(r), t + GRACE_MS).status, 'active', 'inside grace');
const timedOut = catchUp(r, bank, t + GRACE_MS + 1);
assert.equal(timedOut.status, 'lost');
assert.equal(timedOut.ladderPoints, 1_000);
assert.equal(timedOut.answers.at(-1)!.optionId, null);
throwsCode(() => lockIn(r, bank, correctOf(r), t + GRACE_MS + 1), 'over');

// walk away is not offered at Q1
throwsCode(() => walkAway(start(), bank, T0 + INTRO_LEAD_MS + 10), 'no_walk');

// full win: 12 correct → 125,000 and the top event points
let w = start('winner');
let n = w.live!.shownAt;
for (let level = 1; level <= 12; level++) {
  w = lockIn(w, bank, correctOf(w), n + 100);
  if (level < 12) {
    n = w.lock!.revealAt;
    w = advance(w, bank, n);
    n = w.live!.shownAt;
  }
}
assert.equal(w.status, 'won');
assert.equal(w.ladderPoints, 125_000);
assert.equal(toView(w, bank, n).eventPoints, GAME_MAX_POINTS);

assert.deepEqual(toPercents([1 / 3, 1 / 3, 1 / 3]), [34, 33, 33]);
console.log('hot seat engine ok');
