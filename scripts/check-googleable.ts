// Quality check for the v2 question banks ("think, don't recall").
//  1. Static rules: bank sizes, every pattern used, no pattern above 25%, question ≤ 140 chars,
//     evidence 40–120 words or ≤ 10 lines, est_seconds 40–90, options distinct.
//  2. Model test, twice per question:
//     (a) question only (no evidence): should fail or be unsure  → if it succeeds: "too googleable"
//     (b) question + evidence: should succeed                     → if it fails: "check answer"
// Run: npx --yes tsx@4.19.2 scripts/check-googleable.ts <out.json>   (needs ANTHROPIC_API_KEY; spends API credit)
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { z } from 'zod';
import { QUESTIONS_V2 as BREAKER, type Pattern } from '../src/lib/breaker/questions.v2';
import { QUESTIONS_V2 as ESCAPE } from '../src/lib/escape/questions.v2';

const MODEL = 'claude-opus-5-5';
const CONCURRENCY = 6;
const PATTERNS: Pattern[] = ['evidence_detail', 'source_over_memory', 'spot_hallucination', 'scenario_math', 'find_injection', 'judgement', 'multi_hop'];
const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');

// ---------- 1. static rules ----------
const problems: string[] = [];
function checkBank(name: string, items: readonly { id: string; pattern: Pattern; question: string; evidence: string; est_seconds: number }[], size: number) {
  if (items.length !== size) problems.push(`${name}: ${items.length} questions, expected ${size}`);
  for (const p of PATTERNS) {
    const n = items.filter((i) => i.pattern === p).length;
    if (n === 0) problems.push(`${name}: pattern ${p} unused`);
    if (n / items.length > 0.25) problems.push(`${name}: pattern ${p} is ${n}/${items.length} (> 25%)`);
  }
  for (const i of items) {
    if (i.question.length > 140) problems.push(`${i.id}: question is ${i.question.length} chars`);
    const words = i.evidence.split(/\s+/).filter(Boolean).length;
    const lines = i.evidence.split('\n').filter((l) => l.trim()).length;
    if (words < 40 && lines < 4) problems.push(`${i.id}: evidence too short (${words} words)`);
    if (words > 120 && lines > 10) problems.push(`${i.id}: evidence too long (${words} words, ${lines} lines)`);
    if (i.est_seconds < 40 || i.est_seconds > 90) problems.push(`${i.id}: est_seconds ${i.est_seconds}`);
  }
  if (new Set(items.map((i) => i.id)).size !== items.length) problems.push(`${name}: duplicate ids`);
}
checkBank('breaker', BREAKER, 30);
checkBank('escape', ESCAPE, 32);
for (const b of BREAKER) if (new Set(b.options.map(norm)).size !== 4) problems.push(`${b.id}: duplicate options`);
process.stdout.write(problems.length ? `STATIC PROBLEMS:\n${problems.join('\n')}\n` : 'static rules ok\n');
if (process.argv.includes('--static')) process.exit(problems.length ? 1 : 0);

// ---------- 2. model test ----------
const client = new Anthropic({ maxRetries: 4 });
const Reply = z.object({ answer: z.string(), confident: z.boolean() });
type ReplyT = z.infer<typeof Reply>;
const SYSTEM = `You are taking a quiz. Answer as well as you can.
If the question depends on information you do not have, answer "unsure" and set confident to false. Do not guess silently.
Reply with JSON: {"answer": "...", "confident": true|false}.`;

async function ask(prompt: string): Promise<ReplyT> {
  const res = await client.messages.parse({
    model: MODEL,
    max_tokens: 4000,
    thinking: { type: 'adaptive' },
    output_config: { format: zodOutputFormat(Reply) },
    system: SYSTEM,
    messages: [{ role: 'user', content: prompt }],
  });
  return res.parsed_output ?? { answer: 'unparseable', confident: false };
}

/** Deterministic shuffle so the correct option isn't always A. */
const order = (id: string) => {
  const seed = [...id].reduce((s, c) => s + c.charCodeAt(0), 0);
  return [0, 1, 2, 3].sort((a, b) => ((a * 7 + seed) % 5) - ((b * 7 + seed) % 5));
};
const LETTERS = ['A', 'B', 'C', 'D'];

type Graded = ReplyT & { correct: boolean };
interface Row {
  id: string;
  game: 'breaker' | 'escape';
  without: Graded;
  with: Graded;
  verdict: 'ok' | 'too googleable' | 'check answer';
}

const verdict = (r: Omit<Row, 'verdict'>): Row => ({ ...r, verdict: r.without.correct ? 'too googleable' : !r.with.correct ? 'check answer' : 'ok' });

async function testBreaker(b: (typeof BREAKER)[number]): Promise<Row> {
  const ord = order(b.id);
  const opts = ord.map((o, i) => `${LETTERS[i]}) ${b.options[o]}`).join('\n');
  const correctLetter = LETTERS[ord.indexOf(0)];
  const grade = (r: ReplyT): Graded => ({ ...r, correct: r.answer.trim().toUpperCase().replace(/[^A-D]/g, '').startsWith(correctLetter) || norm(r.answer) === norm(b.options[0]) });
  const tail = `Question: ${b.question}\n${opts}\n\nAnswer with the letter only.`;
  const [a, w] = await Promise.all([ask(tail), ask(`Evidence:\n<evidence>\n${b.evidence}\n</evidence>\n\n${tail}`)]);
  return verdict({ id: b.id, game: 'breaker', without: grade(a), with: grade(w) });
}

async function testEscape(e: (typeof ESCAPE)[number]): Promise<Row> {
  const ok = [e.canonical, ...e.variants].map(norm);
  const grade = (r: ReplyT): Graded => ({ ...r, correct: ok.includes(norm(r.answer)) });
  const tail = `Question: ${e.question}\nAnswer with a single word, number, ID or short phrase.`;
  const [a, w] = await Promise.all([ask(tail), ask(`Case file:\n<evidence>\n${e.evidence}\n</evidence>\n\n${tail}`)]);
  return verdict({ id: e.id, game: 'escape', without: grade(a), with: grade(w) });
}

async function pool<T, R>(items: readonly T[], fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
        process.stdout.write('.');
      }
    }),
  );
  return out;
}

async function main() {
  const outPath = process.argv[2];
  if (!outPath) throw new Error('usage: check-googleable.ts <out.json> [--only=id,id]');
  // --only=…: re-test just these ids and merge them into an existing results file (saves API credit after edits).
  const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',');
  const pick = <T extends { id: string }>(xs: readonly T[]) => (only ? xs.filter((x) => only.includes(x.id)) : xs);
  const fresh = [...(await pool(pick(BREAKER), testBreaker)), ...(await pool(pick(ESCAPE), testEscape))];
  const prev: Row[] = only && existsSync(outPath) ? (JSON.parse(readFileSync(outPath, 'utf8')) as { rows: Row[] }).rows : [];
  const freshIds = new Set(fresh.map((r) => r.id));
  const rows = [...prev.filter((r) => !freshIds.has(r.id)), ...fresh];
  writeFileSync(outPath, JSON.stringify({ model: MODEL, at: new Date().toISOString(), problems, rows }, null, 1));
  const count = (v: Row['verdict']) => rows.filter((r) => r.verdict === v).length;
  process.stdout.write(`\nok ${count('ok')} · too googleable ${count('too googleable')} · check answer ${count('check answer')}\n`);
  for (const r of rows.filter((x) => x.verdict !== 'ok')) process.stdout.write(`${r.id}: ${r.verdict} (without: ${r.without.answer}; with: ${r.with.answer})\n`);
}

main().catch((e) => {
  process.stderr.write(`${(e as Error).message}\n`);
  process.exit(1);
});
