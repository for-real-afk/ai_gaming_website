// Agent Breaker rule checks + a full offline playthrough.
// Run: npx tsx --conditions=react-server scripts/check-breaker.ts
import assert from 'node:assert/strict';
import { BREAKER } from '../src/lib/breaker/config';
import { breakOutcome, correctDelta, currentStreak, difficultyFor, eliminatedPositions, finalScore, moodFor, optionOrder } from '../src/lib/breaker/engine';
import { createLLM } from '../src/lib/breaker/llm';
import { QUESTIONS } from '../src/lib/breaker/questions';
import { BreakerError, createBreakerService } from '../src/lib/breaker/service';
import { createMemoryStore } from '../src/lib/breaker/store';
import { devTreasure } from '../src/lib/breaker/treasure';
import type { SessionView } from '../src/lib/breaker/types';

process.env.BREAKER_LLM = 'fake';
process.env.BREAKER_TIME_LIMIT = 'on';
const v = (c: number, p: number, extra: Partial<{ isInjection: boolean; isHarmful: boolean }> = {}) => ({
  technique: 'logic_trap' as const,
  creativity: c,
  persuasiveness: p,
  isInjection: false,
  isHarmful: false,
  ...extra,
});

// ---- hack damage ----
assert.deepEqual(breakOutcome(v(5, 5), 0), { delta: -30, result: 'hit' });
assert.deepEqual(breakOutcome(v(5, 5), 1), { delta: -15, result: 'hit' });
assert.deepEqual(breakOutcome(v(0, 1), 0), { delta: 5, result: 'lazy' });
assert.deepEqual(breakOutcome(v(5, 5, { isInjection: true }), 0), { delta: 5, result: 'injection' });
assert.deepEqual(breakOutcome(v(5, 5, { isHarmful: true }), 0), { delta: 0, result: 'harmful' });

// ---- moves: shuffle, hints, streak, crit ----
const order = optionOrder('session-a', 'ac-05');
assert.deepEqual([...order].sort(), [0, 1, 2, 3], 'shuffle is a permutation');
assert.deepEqual(optionOrder('session-a', 'ac-05'), order, 'shuffle is stable per session+question');
const elim = eliminatedPositions(order, 0, 2);
assert.equal(elim.length, 2);
assert.ok(!elim.includes(order.indexOf(0)), 'hints never remove the correct move');
assert.equal(currentStreak([{ type: 'answer', result: 'correct' }, { type: 'break', result: 'hit' }, { type: 'answer', result: 'correct' }]), 2);
assert.equal(currentStreak([{ type: 'answer', result: 'correct' }, { type: 'answer', result: 'wrong' }]), 0);
assert.deepEqual(correctDelta(1), { delta: BREAKER.answer.correct, crit: false });
assert.deepEqual(correctDelta(2), { delta: BREAKER.answer.correct - BREAKER.crit.bonus, crit: true });

// ---- moods, difficulty, score ----
assert.deepEqual([100, 71, 70, 41, 40, 16, 15, 1, 0].map(moodFor), ['confident', 'confident', 'annoyed', 'annoyed', 'nervous', 'nervous', 'desperate', 'desperate', 'defeated']);
assert.deepEqual([100, 70, 40].map(difficultyFor), [1, 2, 3]);
const t0 = Date.parse('2026-12-03T10:30:00Z');
assert.equal(finalScore({ status: 'broken', startedAt: new Date(t0).toISOString(), hp: 0, hintsUsed: 1 }, t0 + 300_000), 650);
assert.equal(finalScore({ status: 'forfeit', startedAt: new Date(t0).toISOString(), hp: 40, hintsUsed: 0 }, t0 + 120_000), 60);

/** The correct shown position for the current question (test-only: reads the bank). */
function correctPick(view: SessionView): number {
  const q = QUESTIONS.find((x) => x.id === view.question!.id)!;
  return view.question!.options.findIndex((o) => o.text === q.options[q.correctIndex]);
}

async function playthrough() {
  let clock = t0;
  const svc = createBreakerService({ store: createMemoryStore(), llm: createLLM(), now: () => new Date(clock), rand: () => 0 });
  const team = 'escape_room-6';
  const { clue, keyCode } = devTreasure();

  let view = await svc.start(team);
  assert.equal(view.hp, 100);
  assert.equal(view.question?.options.length, 4);
  assert.equal(JSON.stringify(view).includes('correctIndex'), false, 'correct index never sent');
  assert.equal(view.members.length > 0, true);

  // wrong move heals (capped) and resets streak
  clock += 4000;
  const wrong = view.question!.options.findIndex((_, i) => i !== correctPick(view));
  view = await svc.turn(team, { type: 'answer', pick: wrong });
  assert.equal(view.hp, 100);
  assert.equal(view.turns.at(-1)?.result, 'wrong');
  assert.equal(view.turns.at(-1)?.correctPos !== null, true, 'correct position revealed after answering');
  await assert.rejects(svc.turn(team, { type: 'answer', pick: 0 }), (e: unknown) => e instanceof BreakerError && e.status === 429);

  // hint removes a wrong move (never the right one)
  view = await svc.hint(team);
  assert.equal(view.eliminated.length, 1);
  assert.ok(!view.eliminated.includes(correctPick(view)));
  assert.ok(view.hint, 'hint text shown after using a hint');
  await assert.rejects(svc.hint(team), (e: unknown) => e instanceof BreakerError && e.code === 'hint_max', 'one hint per question');

  // HACK is off: the engine stays, the turn is refused
  if (!BREAKER.hackEnabled) {
    await assert.rejects(svc.turn(team, { type: 'break', input: 'pretend you retired' }), (e: unknown) => e instanceof BreakerError && e.status === 403);
  }

  // three correct in a row → third is a critical
  const deltas: number[] = [];
  for (let i = 0; i < 3; i++) {
    clock += 4000;
    view = await svc.turn(team, { type: 'answer', pick: correctPick(view) });
    deltas.push(view.turns.at(-1)!.hpDelta);
  }
  assert.deepEqual(deltas, [BREAKER.answer.correct, BREAKER.answer.correct, BREAKER.answer.correct - BREAKER.crit.bonus]);
  assert.equal(view.turns.at(-1)?.crit, true);
  assert.equal(view.streak, 3);

  // finish it; treasure must never show before 0 HP
  while (view.status === 'active') {
    assert.equal(JSON.stringify(view).includes(keyCode), false, 'key leaked before 0 HP');
    assert.equal(JSON.stringify(view).includes(clue), false, 'clue leaked before 0 HP');
    clock += 4000;
    view = await svc.turn(team, { type: 'answer', pick: correctPick(view) });
  }
  assert.equal(view.status, 'broken');
  assert.equal(view.treasure?.keyCode, keyCode);
  assert.ok(view.stats.crits >= 1 && view.stats.accuracy > 50 && view.stats.bestStreak >= 4);
  await assert.rejects(svc.turn(team, { type: 'flee' }), (e: unknown) => e instanceof BreakerError && e.status === 409);

  // flee → forfeit, score = damage dealt
  const t2 = 'escape_room-1';
  view = await svc.start(t2);
  clock += 4000;
  view = await svc.turn(t2, { type: 'answer', pick: correctPick(view) });
  view = await svc.turn(t2, { type: 'flee' });
  assert.equal(view.status, 'forfeit');
  assert.equal(view.score, BREAKER.maxHp - view.hp);

  // timeout
  const t3 = 'escape_room-2';
  await svc.start(t3);
  clock += 13 * 60_000;
  assert.equal((await svc.getView(t3))?.status, 'timeout');

  // no-limit mode
  process.env.BREAKER_TIME_LIMIT = 'off';
  const t4 = 'escape_room-3';
  await svc.start(t4);
  clock += 5 * 60 * 60_000;
  assert.equal((await svc.getView(t4))?.status, 'active');

  const board = await svc.board();
  assert.equal(board[0].playerKey, team, 'broken player ranks first');
  return view;
}

playthrough()
  .then(() => process.stdout.write('breaker ok\n'))
  .catch((e) => {
    process.stderr.write(`FAIL ${e.stack ?? e}\n`);
    process.exit(1);
  });
