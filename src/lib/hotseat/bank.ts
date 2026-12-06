// Hot Seat question banks: the shared model, the built-in bank (fallback and test bank), and CSV/JSON import
// with validation. Pure: no storage here (see store.ts).
//
// Option ids are o1..o4 in source order (option_a..option_d). Each player sees them shuffled, so anything that
// names an option (the AI hint) writes it as {opt:oN} (or {A}..{D} in an import) and the server swaps in the
// player's own letter.
import { LEVELS } from './config';
import { HOTSEAT_QUESTIONS } from './questions';
import { parseCsv } from '@/lib/csv';

export { parseCsv };

export const OPTION_IDS = ['o1', 'o2', 'o3', 'o4'] as const;
export type OptionId = (typeof OPTION_IDS)[number];

export interface BankOption {
  id: OptionId;
  text: string;
}
export interface AiHint {
  /** Names at most one option, as {opt:oN}. */
  text: string;
  confidence: number;
  isWrong: boolean;
}
export interface BankQuestion {
  id: string;
  level: number;
  evidence: string | null;
  question: string;
  options: readonly BankOption[];
  correctId: OptionId;
  explanation: string;
  /** null: Ask the AI falls back to a hedged hint for the level (see hedgedHint). */
  aiHint: AiHint | null;
  /** Crowd Pulse simulation: share of the crowd on the correct option. */
  crowdBias: number;
}
export interface Bank {
  id: string;
  name: string;
  createdAt: string;
  questions: readonly BankQuestion[];
}

export const BUILTIN_BANK_ID = 'builtin';
export const QUESTION_MAX_CHARS = 300;
/** A level needs this many questions for Swap Question (one to play, one to swap in). */
export const SWAP_NEEDS_PER_LEVEL = 2;
export const FULL_LEVEL = 3;

const OPT_TOKEN = /\{opt:(o[1-4])\}/g;
/** A bare letter used as an answer ("… it's B.", "C, 85%"): not allowed in hints, it would not survive the shuffle. */
const hasBareLetter = (text: string) => /(?<![{\w])[A-D](?=[,.…])/.test(text.replace(OPT_TOKEN, ''));

/** Option ids a hint names. */
export const hintRefs = (text: string): string[] => [...text.matchAll(OPT_TOKEN)].map((m) => m[1]);

/** Default crowd bias by level: 70% at Q1 sliding to 40% at Q12. */
export const defaultCrowdBias = (level: number): number => Math.round((0.7 - ((level - 1) / (LEVELS - 1)) * 0.3) * 100) / 100;

/** Hedged hints (name no option) for questions without their own hint, by level band. */
const HEDGED: readonly { upTo: number; lines: readonly string[] }[] = [
  { upTo: 4, lines: ['Read it again slowly. The safe, boring answer is usually right at this level. I’m only about 50% on which, though.'] },
  { upTo: 9, lines: ['Two of these look close to me. Check the numbers in the case file before you lock anything. Maybe 40% sure of anything.'] },
  { upTo: LEVELS, lines: ['Honestly? This one’s past me. Trust the evidence, not what sounds clever. I’d be guessing, 30% at best.'] },
];

/** A hint that names no option, or null when no hedged hint fits this level (Ask the AI is then unavailable). */
export function hedgedHint(level: number, seed: number): AiHint | null {
  const lines = HEDGED.find((b) => level <= b.upTo)?.lines ?? [];
  if (!lines.length) return null;
  const text = lines[seed % lines.length];
  return { text, confidence: Number(text.match(/(\d{1,3})%/)?.[1] ?? 40), isWrong: false };
}

/* ---------- built-in bank ---------- */

export const BUILTIN_BANK: Bank = {
  id: BUILTIN_BANK_ID,
  name: 'Built-in bank (36 questions, fallback and test)',
  createdAt: '2026-12-05T00:00:00.000Z',
  questions: HOTSEAT_QUESTIONS.map((q) => ({
    id: q.id,
    level: q.level,
    evidence: q.evidence ?? null,
    question: q.question,
    options: q.options.map((text, i) => ({ id: OPTION_IDS[i], text })),
    correctId: OPTION_IDS[q.correctIndex],
    explanation: q.explanation,
    aiHint: { text: q.aiHintText, confidence: q.aiHintConfidence, isWrong: q.aiHintIsWrong },
    crowdBias: q.crowdBias,
  })),
};

/* ---------- import ---------- */

export interface ImportIssue {
  /** 1-based data row (the CSV header is not counted), or null for bank-wide issues. */
  row: number | null;
  message: string;
}
export interface ImportReport {
  /** Empty when there are errors. */
  questions: BankQuestion[];
  errors: ImportIssue[];
  warnings: ImportIssue[];
  perLevel: number[];
  /** Levels where Swap Question will be disabled. */
  swapDisabled: number[];
}

export const REQUIRED_COLUMNS = ['level', 'question', 'option_a', 'option_b', 'option_c', 'option_d', 'correct', 'explanation'] as const;
export const OPTIONAL_COLUMNS = ['evidence', 'crowd_bias', 'ai_hint_text', 'ai_hint_confidence', 'ai_hint_is_wrong'] as const;
type Column = (typeof REQUIRED_COLUMNS)[number] | (typeof OPTIONAL_COLUMNS)[number];
type RawRow = Partial<Record<Column, string>>;

const norm = (h: string) => h.trim().toLowerCase().replace(/[\s-]+/g, '_');

function rowsFromCsv(text: string): { rows: RawRow[]; errors: ImportIssue[] } {
  const [header, ...body] = parseCsv(text);
  if (!header) return { rows: [], errors: [{ row: null, message: 'The file is empty.' }] };
  const cols = header.map(norm);
  const missing = REQUIRED_COLUMNS.filter((c) => !cols.includes(c));
  if (missing.length) return { rows: [], errors: [{ row: null, message: `Missing column${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}.` }] };
  return { rows: body.map((r) => Object.fromEntries(cols.map((c, i) => [c, r[i] ?? '']))), errors: [] };
}

function rowsFromJson(text: string): { rows: RawRow[]; errors: ImportIssue[] } {
  let data: unknown;
  try {
    data = JSON.parse(text.replace(/^﻿/, ''));
  } catch {
    return { rows: [], errors: [{ row: null, message: 'Not valid JSON.' }] };
  }
  const list = Array.isArray(data) ? data : (data as { questions?: unknown } | null)?.questions;
  if (!Array.isArray(list)) return { rows: [], errors: [{ row: null, message: 'JSON must be an array of questions, or { "questions": [...] }.' }] };
  const rows = list.map((o) =>
    Object.fromEntries(Object.entries((o ?? {}) as Record<string, unknown>).map(([k, v]) => [norm(k), v == null ? '' : String(v)])),
  );
  return { rows, errors: [] };
}

const TRUE = ['true', 'yes', '1'];
const FALSE = ['false', 'no', '0'];

/** Validate one row; pushes errors and returns the question (without its id) or null. */
export function rowToQuestion(r: RawRow, err: (m: string) => void): Omit<BankQuestion, 'id'> | null {
  const get = (c: Column) => (r[c] ?? '').trim();
  let ok = true;
  const fail = (m: string) => {
    ok = false;
    err(m);
  };

  const level = Number(get('level'));
  if (!Number.isInteger(level) || level < 1 || level > LEVELS) {
    fail(`level must be 1–${LEVELS} (got "${get('level')}").`);
    return null;
  }
  const question = get('question');
  const explanation = get('explanation');
  const texts = (['option_a', 'option_b', 'option_c', 'option_d'] as const).map(get);
  if (!question) fail('question is empty.');
  if (question.length > QUESTION_MAX_CHARS) fail(`question is ${question.length} characters (max ${QUESTION_MAX_CHARS}).`);
  if (!explanation) fail('explanation is empty.');
  if (texts.some((t) => !t)) fail('all four options are required.');
  else if (new Set(texts.map((t) => t.toLowerCase())).size !== 4) fail('two or more options are the same.');
  const correctIdx = get('correct').length === 1 ? 'ABCD'.indexOf(get('correct').toUpperCase()) : -1;
  if (correctIdx < 0) fail(`correct must be A, B, C or D (got "${get('correct')}").`);

  let crowdBias = defaultCrowdBias(level);
  if (get('crowd_bias')) {
    const n = Number(get('crowd_bias').replace('%', ''));
    const v = n > 1 ? n / 100 : n;
    if (!Number.isFinite(v) || v < 0.25 || v > 0.95) fail(`crowd_bias must be 25%–95% (got "${get('crowd_bias')}").`);
    else crowdBias = v;
  }

  let aiHint: AiHint | null = null;
  const hintRaw = get('ai_hint_text');
  if (hintRaw) {
    const text = hintRaw.replace(/\{([A-D])\}/g, (_, l: string) => `{opt:${OPTION_IDS['ABCD'.indexOf(l)]}}`);
    if (hasBareLetter(text)) fail('ai_hint_text names a bare letter; write it as {B} so it follows each player’s shuffle.');
    const refs = hintRefs(text);
    if (refs.length > 1) fail('ai_hint_text names more than one option.');
    const isWrong = refs.length === 1 && correctIdx >= 0 && refs[0] !== OPTION_IDS[correctIdx];
    const flag = get('ai_hint_is_wrong').toLowerCase();
    if (flag && !TRUE.includes(flag) && !FALSE.includes(flag)) fail('ai_hint_is_wrong must be true or false.');
    else if (flag && TRUE.includes(flag) !== isWrong) fail(`ai_hint_is_wrong is "${flag}" but the hint names ${refs.length ? `the ${isWrong ? 'wrong' : 'right'} option` : 'no option'}.`);
    const confidence = Number((get('ai_hint_confidence') || text.match(/(\d{1,3})%/)?.[1] || '60').replace('%', ''));
    if (!Number.isInteger(confidence) || confidence < 0 || confidence > 100) fail('ai_hint_confidence must be a whole number 0–100.');
    aiHint = { text, confidence, isWrong };
  }

  if (!ok) return null;
  return {
    level,
    evidence: get('evidence') || null,
    question,
    options: texts.map((text, i) => ({ id: OPTION_IDS[i], text })),
    correctId: OPTION_IDS[correctIdx],
    explanation,
    aiHint,
    crowdBias,
  };
}

/** Parse + validate an upload. */
export function importBank(text: string, format: 'csv' | 'json'): ImportReport {
  const { rows, errors } = format === 'csv' ? rowsFromCsv(text) : rowsFromJson(text);
  const warnings: ImportIssue[] = [];
  const questions: BankQuestion[] = [];
  const perLevel: number[] = Array(LEVELS).fill(0);

  rows.forEach((r, idx) => {
    const q = rowToQuestion(r, (message) => errors.push({ row: idx + 1, message }));
    if (!q) return;
    perLevel[q.level - 1]++;
    questions.push({ id: `L${q.level}-${perLevel[q.level - 1]}`, ...q });
  });

  const swapDisabled: number[] = [];
  if (rows.length) {
    perLevel.forEach((count, i) => {
      const level = i + 1;
      if (count === 0) errors.push({ row: null, message: `Level ${level} has no valid questions.` });
      else if (count < FULL_LEVEL) {
        if (count < SWAP_NEEDS_PER_LEVEL) swapDisabled.push(level);
        warnings.push({ row: null, message: `Level ${level} has ${count} question${count > 1 ? 's' : ''} (3 recommended)${count < SWAP_NEEDS_PER_LEVEL ? '; Swap Question is disabled there' : ''}.` });
      }
    });
  } else if (!errors.length) errors.push({ row: null, message: 'No questions found.' });
  const noHint = questions.filter((q) => !q.aiHint).length;
  if (noHint) warnings.push({ row: null, message: `${noHint} question${noHint > 1 ? 's have' : ' has'} no AI hint; Ask the AI gives a hedged hint that names no option.` });

  return { questions: errors.length ? [] : questions, errors, warnings, perLevel, swapDisabled };
}

/** Model-level checks for a bank already built (the built-in bank's check script). */
export function bankIssues(bank: Bank): string[] {
  const out: string[] = [];
  for (const q of bank.questions) {
    const ids: string[] = q.options.map((o) => o.id);
    if (q.options.length !== 4 || new Set(ids).size !== 4) out.push(`${q.id}: needs 4 options with distinct ids`);
    if (new Set(q.options.map((o) => o.text)).size !== 4) out.push(`${q.id}: duplicate option text`);
    if (!ids.includes(q.correctId)) out.push(`${q.id}: correctId ${q.correctId} is not an option`);
    if (q.question.length > QUESTION_MAX_CHARS) out.push(`${q.id}: question too long`);
    if (!q.aiHint) continue;
    const refs = hintRefs(q.aiHint.text);
    if (refs.length !== 1) out.push(`${q.id}: hint names ${refs.length} options (built-in hints name exactly one)`);
    if (refs.some((r) => !ids.includes(r))) out.push(`${q.id}: hint references a missing option id`);
    if (hasBareLetter(q.aiHint.text)) out.push(`${q.id}: hint names a bare letter`);
    if (refs.length === 1 && (refs[0] !== q.correctId) !== q.aiHint.isWrong) out.push(`${q.id}: aiHint.isWrong disagrees with the option it names`);
  }
  return out;
}
