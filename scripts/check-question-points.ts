// Every question bank must teach the current point rules: any point value a question states for a known rule must equal
// src/lib/points.ts, and rules that no longer earn points (Bazaar feedback, kickoff) must not be given a value.
// Scans all text of every question (evidence, question, options, hints, explanation).
// Run: npx --yes tsx@4.19.2 --conditions=react-server scripts/check-question-points.ts
import assert from 'node:assert/strict';
import { QUESTIONS as BREAKER } from '../src/lib/breaker/questions';
import { QUESTIONS_V2 as BREAKER_V2 } from '../src/lib/breaker/questions.v2';
import { CHALLENGE_QUESTIONS } from '../src/lib/challenge/questions';
import { QUESTIONS as ESCAPE } from '../src/lib/escape/questions';
import { QUESTIONS_V2 as ESCAPE_V2 } from '../src/lib/escape/questions.v2';
import { HOTSEAT_QUESTIONS } from '../src/lib/hotseat/questions';
import { CHALLENGE, GAME_MAX_POINTS } from '../src/lib/points';

/** Phrasings of a rule → the value points.ts gives it. Add a row when a question states a rule a new way. */
const RULES: readonly { rule: string; re: RegExp; expected: number }[] = [
  { rule: 'challenge: per right answer', re: /(\d+) points? (?:per|for each|a) right answer/gi, expected: CHALLENGE.correct },
  { rule: 'challenge: finishing', re: /\+(\d+) for finishing/gi, expected: CHALLENGE.finish },
  { rule: 'challenge: 5/5', re: /\+(\d+) for (?:5\/5|all 5|all five)/gi, expected: CHALLENGE.perfect },
  { rule: 'challenge: streak day 2', re: /\+(\d+) (?:on|for) (?:your |the )?(?:2nd|second) day/gi, expected: CHALLENGE.streak[1] },
  { rule: 'challenge: streak day 3', re: /\+(\d+) (?:on|for) (?:your |the )?(?:3rd|third) day/gi, expected: CHALLENGE.streak[2] },
  { rule: 'challenge: streak day 4', re: /\+(\d+) (?:on|for) (?:your |the )?(?:4th|fourth) day/gi, expected: CHALLENGE.streak[3] },
  { rule: 'challenge: daily cap', re: /(?:max|up to|capped at) (\d+)(?: points)? (?:a|per) day/gi, expected: CHALLENGE.dayCap },
  { rule: 'game: max per game', re: /(?:each game|a game night|per game)[^.\n]{0,30}?(?:up to|max|worth) (\d+)/gi, expected: GAME_MAX_POINTS },
];
/** Sources that earn nothing now: any number of points attached to them is wrong. */
const NO_POINTS: readonly { rule: string; re: RegExp }[] = [
  { rule: 'Bazaar feedback earns no points', re: /(?:bazaar )?feedback:? \d+ points?|\d+ points? per booth/gi },
  { rule: 'the kickoff earns no points', re: /kickoff:? \d+ points?/gi },
  { rule: 'old flat challenge rule', re: /daily challenge: \d+ points each/gi },
];

const strings = (v: unknown): string[] =>
  typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(strings) : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : [];

function problems(text: string): string[] {
  const out: string[] = [];
  for (const r of RULES) for (const m of text.matchAll(r.re)) if (Number(m[1]) !== r.expected) out.push(`${r.rule}: says ${m[1]}, points.ts says ${r.expected} (“${m[0]}”)`);
  for (const r of NO_POINTS) for (const m of text.matchAll(r.re)) out.push(`${r.rule} (“${m[0]}”)`);
  return out;
}

// The patterns must actually fire (otherwise the check passes vacuously).
assert.equal(problems('Daily challenge: 10 points per right answer, +5 for finishing, +10 for 5/5, max 90 a day').length, 4);
assert.equal(problems('Bazaar feedback: 2 points per booth. Kickoff: 5 points').length, 2);
assert.equal(problems('Feedback earns 2 points per booth').length, 1);
assert.deepEqual(problems(`${CHALLENGE.correct} points per right answer, +${CHALLENGE.finish} for finishing, +${CHALLENGE.streak[1]} on your 2nd day`), []);

const banks = { BREAKER, BREAKER_V2, ESCAPE, ESCAPE_V2, CHALLENGE_QUESTIONS, HOTSEAT_QUESTIONS } as Record<string, readonly { id: string }[]>;
const bad: string[] = [];
let n = 0;
for (const [bank, qs] of Object.entries(banks))
  for (const q of qs) {
    n++;
    for (const p of problems(strings(q).join('\n'))) bad.push(`${bank} ${q.id}: ${p}`);
  }
assert.deepEqual(bad, [], `\n${bad.join('\n')}`);
console.log(`question points ok: ${n} questions in ${Object.keys(banks).length} banks match points.ts`);
