// Midnight at the Lab rules. Run: npx --yes tsx@4.19.2 --conditions=react-server scripts/check-escape.ts
import assert from 'node:assert/strict';
import { ESCAPE } from '../src/lib/escape/config';
import { applyCorrect, applyHint, applyWrong, finalScore, pickQuestion, secondsLeft, settle, type EscapeSession } from '../src/lib/escape/engine';
import { QUESTIONS, isCorrect } from '../src/lib/escape/questions';

process.env.BREAKER_LLM = 'fake'; // grader never calls the model here

const roomIds = (room: number) => QUESTIONS.filter((q) => q.room === room).map((q) => q.id);
const q = (id: string) => QUESTIONS.find((x) => x.id === id)!;

function fresh(over: Partial<EscapeSession> = {}): EscapeSession {
  const first = pickQuestion('t1', 1, [], roomIds(1));
  return { id: 's1', teamId: 't1', startedAt: 0, endedAt: null, totalSec: 900, roomSec: 90, room: 1, roomStartedAt: 0, questionId: first, status: 'active', penaltySec: 0, wrong: 0, hintsTotal: 0, hintsThisRoom: 0, roomsCleared: 0, seen: [first], score: null, ...over };
}

async function main() {
  // bank
  assert.ok(QUESTIONS.every((x) => x.question.length <= 140), 'questions fit the bubble');
  for (let r = 1; r <= 8; r++) assert.ok(roomIds(r).length >= 3, `room ${r} has 3+ questions`);
  for (const x of QUESTIONS) for (const v of [x.canonical, ...x.variants]) assert.ok(isCorrect(x, v), `${x.id} accepts ${v}`);
  assert.ok(isCorrect(q('r3-finetune'), 'Fine Tuning!'), 'case/space/punctuation ignored');
  for (const [id, bad] of [['r1-chatbot', 'bot'], ['r1-chatbot', 'siri'], ['r6-orchestrator', 'conductor'], ['r4-halluc', 'bias'], ['r7-injection', 'jailbreak'], ['r1-ai', '']] as const)
    assert.equal(isCorrect(q(id), bad), false, `${id} rejects "${bad}"`);

  // room timeouts: 90s room clock, swaps question, −20s each, never repeats while fresh ones remain
  const t = settle(fresh(), 200_000, roomIds).session; // 200s: two timeouts (90, 180)
  assert.equal(t.penaltySec, 2 * ESCAPE.penalty.roomTimeout);
  assert.equal(t.room, 1);
  assert.equal(new Set(t.seen).size, 3, 'three different questions shown');
  assert.equal(t.roomStartedAt, 180_000);

  // overall timeout → trapped, score 100 × rooms cleared
  const trapped = settle(fresh(), 2_000_000, roomIds).session;
  assert.equal(trapped.status, 'trapped');
  assert.equal(trapped.score, 0);
  const mid = applyCorrect(applyCorrect(fresh(), 10_000, roomIds), 20_000, roomIds);
  assert.equal(settle({ ...mid, totalSec: 60 }, 100_000, roomIds).session.score, 200);

  // wrong: −15s; hints −20 then −40, then none
  assert.equal(applyWrong(fresh()).penaltySec, 15);
  const h1 = applyHint(fresh())!;
  const h2 = applyHint(h1.session)!;
  assert.deepEqual([h1.costSec, h2.costSec, h2.session.penaltySec], [20, 40, 60]);
  assert.equal(applyHint(h2.session), null);

  // escape after room 8: 1000 + 2×secs left − 10×wrong
  let e = applyWrong(fresh());
  for (let i = 0; i < 8; i++) e = applyCorrect(e, 100_000, roomIds);
  assert.equal(e.status, 'escaped');
  assert.equal(secondsLeft(e, 0), 900 - 100 - 15);
  assert.equal(e.score, 1000 + 785 * 2 - 10);
  assert.equal(finalScore(e), e.score);

  // different teams get different question orders
  const order = (team: string) => [1, 2, 3, 4, 5, 6, 7, 8].map((r) => pickQuestion(team, r, [], roomIds(r))).join();
  assert.notEqual(order('escape_room-1'), order('escape_room-2'));

  // service: one submission in flight, duplicates count once, different answer is rejected
  const { answer, start, hint, resetSession } = await import('../src/lib/escape/service');
  const p = { email: null, playerKey: 'check-escape', displayName: 'Check Player', isAdmin: true };
  await resetSession(p);
  const v0 = await start(p);
  assert.equal(v0.room, 1);
  const shown = QUESTIONS.find((x) => x.question === v0.question)!;
  const json = JSON.stringify(v0);
  assert.ok(!json.includes(shown.explanation) && !json.includes(`"${shown.canonical}"`), 'no answer or lesson leaks while active');

  const [a, b, c] = await Promise.all([answer(p, 'pizza'), answer(p, 'Pizza!'), answer(p, 'tacos')]);
  const results = [a.result, b.result, c.result].sort();
  assert.deepEqual(results, ['busy', 'duplicate', 'wrong'], `got ${results}`);
  const after = await answer(p, 'pizza'); // same answer again within the debounce window
  assert.equal(after.result, 'duplicate');
  assert.equal(after.view.wrong, 1, 'counted once');
  assert.equal(after.view.chips[0]?.answer, 'pizza');
  assert.ok(after.view.chips[0]?.by, 'chip shows who answered');

  const h = await hint(p);
  assert.equal(h.costSec, 20);
  assert.equal(h.view.hints.length, 1);

  const current = QUESTIONS.find((x) => x.question === h.view.question)!;
  await new Promise((r) => setTimeout(r, ESCAPE.debounceMs + 50));
  const ok = await answer(p, current.canonical.toUpperCase());
  assert.equal(ok.result, 'correct');
  assert.equal(ok.view.room, 2);
  assert.ok(ok.result === 'correct' && ok.lesson.length > 0, 'lesson line comes back with the correct answer');
  assert.ok(ok.view.question.length > 0, 'next question is prefetched in the same response');
  await resetSession(p);

  // full run: answer every room's current question → escaped, recap reveals answers
  let v = await start(p);
  for (let room = 1; room <= 8; room++) {
    assert.equal(v.room, room);
    const cur = QUESTIONS.find((x) => x.question === v.question)!;
    assert.equal(cur.room, room, `room ${room} serves a room-${room} question`);
    await new Promise((r) => setTimeout(r, ESCAPE.debounceMs + 20));
    const r = await answer(p, cur.canonical);
    assert.equal(r.result, 'correct', `room ${room}`);
    v = r.view;
  }
  assert.equal(v.status, 'escaped');
  assert.equal(v.roomsCleared, 8);
  assert.ok(v.score! > 1000, 'escape score includes the 1000 base');
  assert.equal(v.recap?.length, 8);
  assert.ok(v.recap!.every((x) => x.cleared && x.answer), 'recap shows every answer after the game');
  await resetSession(p);

  process.stdout.write('escape ok\n');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
