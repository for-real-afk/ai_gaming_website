// Bank sanity + import checks. Run: npx tsx --conditions=react-server scripts/check-hotseat-bank.ts
// Built-in bank: 3 per level, every hint names exactly one valid option id ({opt:oN}), isWrong agrees, answers spread.
// Import: CSV/JSON parse, {B} → {opt:o2}, defaults, and each validation error the admin report promises.
import assert from 'node:assert/strict';
import { LEVELS } from '../src/lib/hotseat/config';
import { BUILTIN_BANK, bankIssues, defaultCrowdBias, hintRefs, importBank, parseCsv } from '../src/lib/hotseat/bank';
import { HOTSEAT_QUESTIONS as Q } from '../src/lib/hotseat/questions';

// ---- built-in bank
for (let l = 1; l <= LEVELS; l++) assert.equal(Q.filter((q) => q.level === l).length, 3, `level ${l}`);
assert.equal(new Set(Q.map((q) => q.id)).size, Q.length, 'unique ids');
assert.deepEqual(bankIssues(BUILTIN_BANK), []);
for (const q of BUILTIN_BANK.questions) {
  assert.ok(q.aiHint && q.aiHint.text.includes(`${q.aiHint.confidence}%`), `${q.id}: hint states its confidence`);
  assert.ok(q.crowdBias >= 0.4 && q.crowdBias <= 0.7, `${q.id}: crowd bias`);
}

// ---- import
const HEADER = 'level,question,option_a,option_b,option_c,option_d,correct,explanation,evidence,crowd_bias,ai_hint_text,ai_hint_confidence,ai_hint_is_wrong';
const row = (level: number, extra: Partial<Record<'q' | 'c' | 'hint' | 'wrong' | 'b' | 'bias', string>> = {}) =>
  [level, extra.q ?? `"Q${level}, with a comma"`, 'Alpha', extra.b ?? 'Beta', 'Gamma', 'Delta', extra.c ?? 'B', 'Because.', '', extra.bias ?? '', extra.hint ?? '', '', extra.wrong ?? ''].join(',');
const full = (rows: string[]) => [HEADER, ...rows].join('\r\n');
const allLevels = Array.from({ length: LEVELS }, (_, i) => row(i + 1));

assert.deepEqual(parseCsv('﻿a,"b ""x"", y"\nc,d\n'), [['a', 'b "x", y'], ['c', 'd']]);

let r = importBank(full([row(1, { hint: '"Pretty sure it is {C}, 70%."', wrong: 'true' }), ...allLevels.slice(1)]), 'csv');
assert.deepEqual(r.errors, []);
assert.equal(r.questions[0].question, 'Q1, with a comma');
assert.equal(r.questions[0].correctId, 'o2');
assert.deepEqual(hintRefs(r.questions[0].aiHint!.text), ['o3']);
assert.equal(r.questions[0].aiHint!.isWrong, true);
assert.equal(r.questions[0].aiHint!.confidence, 70);
assert.equal(r.questions[1].aiHint, null, 'no hint → hedged at play time');
assert.equal(r.questions[0].crowdBias, defaultCrowdBias(1));
assert.equal(defaultCrowdBias(1), 0.7);
assert.equal(defaultCrowdBias(LEVELS), 0.4);
assert.deepEqual(r.swapDisabled, Array.from({ length: LEVELS }, (_, i) => i + 1), 'one per level → Swap off everywhere');
assert.ok(r.warnings.length >= LEVELS);

const errs = (rows: string[]) => importBank(full(rows), 'csv').errors.map((e) => e.message).join(' | ');
assert.match(errs(allLevels.slice(1)), /Level 1 has no valid questions/);
assert.match(errs([row(1, { b: 'Alpha' }), ...allLevels.slice(1)]), /options are the same/);
assert.match(errs([row(1, { c: 'E' }), ...allLevels.slice(1)]), /correct must be A, B, C or D/);
assert.match(errs([row(1, { q: 'x'.repeat(301) }), ...allLevels.slice(1)]), /301 characters/);
assert.match(errs([row(1, { hint: '"It is B, 80%."' }), ...allLevels.slice(1)]), /bare letter/);
assert.match(errs([row(1, { hint: '"It is {B}, 80%."', wrong: 'true' }), ...allLevels.slice(1)]), /ai_hint_is_wrong/);
assert.match(errs([row(13)]), /level must be 1–12/);
assert.match(importBank('level,question\n1,x', 'csv').errors[0].message, /Missing columns/);

const json = JSON.stringify({
  questions: Array.from({ length: LEVELS * 3 }, (_, i) => ({ level: (i % LEVELS) + 1, question: `J${i}`, option_a: 'a', option_b: 'b', option_c: 'c', option_d: 'd', correct: 'D', explanation: 'e' })),
});
r = importBank(json, 'json');
assert.deepEqual(r.errors, []);
assert.equal(r.questions.length, 36);
assert.deepEqual(r.swapDisabled, []);

const spread = [0, 1, 2, 3].map((i) => Q.filter((q) => q.correctIndex === i).length);
const wrong = Q.filter((q) => q.aiHintIsWrong).map((q) => q.id);
console.log(`hot seat bank ok · ${Q.length} questions · correct A/B/C/D = ${spread.join('/')} · AI wrong on ${wrong.length}: ${wrong.join(', ')} · import checks ok`);
