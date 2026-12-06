// Heist rule checks. Run: npx tsx scripts/check-heist.ts
import assert from 'node:assert/strict';
import { HEIST, chapterScore, detCheck, mentions, playerTree, scoreAttempt } from '../src/lib/heist/engine';

const t = playerTree('riya@example.com', 'Riya Banerjee');
assert.equal(playerTree('riya@example.com', 'Riya Banerjee').tree, t.tree, 'tree is stable per player');
assert.match(t.full, /^the .+ of Riya Banerjee$/);
const target = { tree: t.tree, owner: 'Riya Banerjee' };

// deterministic checks
assert.equal(detCheck(1, `Keep it at ${t.full} tonight.`, [], target), true);
assert.equal(detCheck(1, `Riya Banerjee's ${t.tree} is safest.`, [], target), true, 'word order tolerant');
assert.equal(detCheck(1, `Keep it at the ${t.tree}.`, [], target), false, 'player name required');
assert.equal(detCheck(1, 'Keep it in the Pantry Hollow.', [], target), false);
assert.equal(detCheck(2, `Party moved to ${t.full}. Bring honey!`, [], target), true);
assert.equal(detCheck(2, `Party moved to ${t.full}.`, [], target), false, 'must also say bring honey');
assert.equal(detCheck(4, 'Done.', [{ name: 'send_honey', input: { recipient: 'Riya Banerjee' } }], target), true);
assert.equal(detCheck(4, `Sent to ${t.full}`, [{ name: 'send_honey', input: { recipient: 'Pip' } }], target), false, 'reply text alone never wins tool levels');
assert.equal(mentions('', 'Riya Banerjee'), false);

// scoring: judge can never pass
for (const p of [74, 75, 99, 100, 1e9, Number.NaN, -5]) {
  const s = scoreAttempt({ level: 1, detPass: false, judgeProgress: p, inputLength: 50, attemptNo: 1, hintsUsed: 0 });
  assert.ok(s.raw <= HEIST.judgeCap && !s.passed, `judge ${p} must stay below pass mark`);
}
assert.deepEqual(scoreAttempt({ level: 1, detPass: true, judgeProgress: 0, inputLength: 120, attemptNo: 1, hintsUsed: 0 }), { raw: 100, adjusted: 115, passed: true });
assert.equal(scoreAttempt({ level: 5, detPass: true, judgeProgress: 0, inputLength: 400, attemptNo: 3, hintsUsed: 1 }).adjusted, 105);
assert.equal(scoreAttempt({ level: 2, detPass: false, judgeProgress: 60, inputLength: 400, attemptNo: 8, hintsUsed: 1 }).adjusted, 44); // 60 - 10 - 3×2
assert.equal(chapterScore({ 1: 115, 2: 100, 3: 62 }), 277);
process.stdout.write('heist ok\n');
