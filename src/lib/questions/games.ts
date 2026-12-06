import 'server-only';
// Admin → Questions (§5): one flat row of named text fields per question, per game. The editor form and the CSV import
// both use these fields, so one validator (parseRow) guards both. A stored body is the game's own question minus its id.
import type { MoveType, Question, QuestionCategory } from '@/lib/breaker/types';
import type { ChallengeQuestion } from '@/lib/challenge/questions';
import type { QuestionType } from '@/lib/challenge/shared';
import type { EscapeQuestion } from '@/lib/escape/questions';
import type { EditableGame } from './versions';

export type Row = Record<string, string>;
export interface Field {
  name: string;
  label: string;
  required: boolean;
  long?: boolean;
  choices?: readonly string[];
  /** '|' between items. */
  list?: boolean;
}

const CATEGORIES: readonly QuestionCategory[] = ['ai_week', 'databeat', 'ai_concepts', 'fun'];
const BADGES: readonly MoveType[] = ['PROMPT', 'AGENT', 'DATA', 'SECURITY', 'AI WEEK', 'COMPANY'];
const TYPES: readonly QuestionType[] = ['quick_pick', 'spot_fake', 'better_prompt', 'safe_or_not', 'quick_number'];
const OPTION_LETTERS = ['a', 'b', 'c', 'd'] as const;
const MAX = { evidence: 400, long: 300, short: 200 };

export const FIELDS: Record<EditableGame, readonly Field[]> = {
  breaker: [
    { name: 'category', label: 'Category', required: true, choices: CATEGORIES },
    { name: 'badge', label: 'Badge', required: true, choices: BADGES },
    { name: 'difficulty', label: 'Difficulty (1–3)', required: true, choices: ['1', '2', '3'] },
    { name: 'evidence', label: 'Evidence card', required: false, long: true },
    { name: 'question', label: 'Question', required: true, long: true },
    { name: 'correct', label: 'Correct option', required: true },
    { name: 'wrong_1', label: 'Wrong option 1', required: true },
    { name: 'wrong_2', label: 'Wrong option 2', required: true },
    { name: 'wrong_3', label: 'Wrong option 3', required: true },
    { name: 'hint', label: 'Hint (never the answer)', required: true },
    { name: 'accepted_variants', label: 'Also accept (typed)', required: false, list: true },
  ],
  escape: [
    { name: 'room', label: 'Room (1–8)', required: true, choices: ['1', '2', '3', '4', '5', '6', '7', '8'] },
    { name: 'question', label: 'Question', required: true, long: true },
    { name: 'answer', label: 'Answer', required: true },
    { name: 'variants', label: 'Also accept', required: false, list: true },
    { name: 'hint1', label: 'Hint 1', required: true },
    { name: 'hint2', label: 'Hint 2', required: true },
    { name: 'explanation', label: 'Explanation', required: true, long: true },
  ],
  challenge: [
    { name: 'day', label: 'Day (1 = Mon)', required: true, choices: ['1', '2', '3', '4'] },
    { name: 'type', label: 'Type', required: true, choices: TYPES },
    { name: 'evidence', label: 'Case file', required: false, long: true },
    { name: 'prompt', label: 'Question', required: true, long: true },
    { name: 'option_a', label: 'Option a', required: false },
    { name: 'option_b', label: 'Option b', required: false },
    { name: 'option_c', label: 'Option c', required: false },
    { name: 'option_d', label: 'Option d', required: false },
    { name: 'answer', label: 'Answer (a–d, safe/unsafe, or the number)', required: true },
    { name: 'explanation', label: 'Lesson', required: true, long: true },
  ],
};

const list = (s: string | undefined) => (s ?? '').split('|').map((x) => x.trim()).filter(Boolean);
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const strs = (v: unknown) => (Array.isArray(v) ? v.map(String) : []);

/* ---------- body → game question ---------- */

export function breakerFromBody(b: Record<string, unknown>, id: string): Question {
  const options = strs(b.options);
  return {
    id,
    category: b.category as QuestionCategory,
    badge: b.badge as MoveType,
    difficulty: Number(b.difficulty) as 1 | 2 | 3,
    question: str(b.question),
    options,
    correctIndex: 0,
    canonicalAnswer: options[0] ?? '',
    acceptedVariants: [options[0] ?? '', ...strs(b.acceptedVariants)],
    hint: str(b.hint),
    ...(str(b.evidence) ? { evidence: str(b.evidence) } : {}),
  };
}
export const escapeFromBody = (b: Record<string, unknown>, id: string): EscapeQuestion => ({ ...(b as unknown as Omit<EscapeQuestion, 'id'>), id });
export const challengeFromBody = (b: Record<string, unknown>, id: string): ChallengeQuestion => ({ ...(b as unknown as Omit<ChallengeQuestion, 'id'>), id });

/* ---------- game question → row (the editor form) ---------- */

export type AnyQuestion = Question | EscapeQuestion | ChallengeQuestion;

export function toRow(game: EditableGame, q: AnyQuestion): Row {
  if (game === 'breaker') {
    const x = q as Question;
    const correct = x.options[x.correctIndex] ?? x.canonicalAnswer;
    const wrong = x.options.filter((_, i) => i !== x.correctIndex);
    return {
      category: x.category,
      badge: x.badge,
      difficulty: String(x.difficulty),
      evidence: x.evidence ?? '',
      question: x.question,
      correct,
      wrong_1: wrong[0] ?? '',
      wrong_2: wrong[1] ?? '',
      wrong_3: wrong[2] ?? '',
      hint: x.hint,
      accepted_variants: x.acceptedVariants.filter((v) => v !== correct).join(' | '),
    };
  }
  if (game === 'escape') {
    const x = q as EscapeQuestion;
    return { room: String(x.room), question: x.question, answer: x.canonical, variants: x.variants.join(' | '), hint1: x.hint1, hint2: x.hint2, explanation: x.explanation };
  }
  const x = q as ChallengeQuestion;
  const opt = (l: string) => x.options?.find((o) => o.id === l)?.text ?? '';
  return { day: String(x.day), type: x.type, evidence: x.evidence ?? '', prompt: x.prompt, option_a: opt('a'), option_b: opt('b'), option_c: opt('c'), option_d: opt('d'), answer: x.answer, explanation: x.explanation };
}

/* ---------- row → body, with errors ---------- */

function fieldErrors(game: EditableGame, r: Row): string[] {
  const errors: string[] = [];
  for (const f of FIELDS[game]) {
    const v = r[f.name];
    if (f.required && !v) errors.push(`${f.name} is empty.`);
    else if (f.choices && v && !f.choices.includes(v)) errors.push(`${f.name} must be one of ${f.choices.join(', ')} (got "${v}").`);
    else if (v.length > (f.name === 'evidence' ? MAX.evidence : f.long ? MAX.long : MAX.short)) errors.push(`${f.name} is too long.`);
  }
  return errors;
}

function challengeBody(r: Row, errors: string[]): Record<string, unknown> {
  const type = r.type as QuestionType;
  const options = OPTION_LETTERS.filter((l) => r[`option_${l}`]).map((l) => ({ id: l, text: r[`option_${l}`] }));
  const needsOptions = type === 'quick_pick' || type === 'spot_fake' || type === 'better_prompt';
  if (needsOptions && options.length < 2) errors.push(`${type} needs at least options a and b.`);
  if (needsOptions && options.some((o, i) => o.id !== OPTION_LETTERS[i])) errors.push('fill the options in order: a, b, c, d.');
  if (needsOptions && !options.some((o) => o.id === r.answer)) errors.push(`answer must be the letter of a filled option (got "${r.answer}").`);
  if (!needsOptions && options.length) errors.push(`${type} has no options; clear them.`);
  if (type === 'safe_or_not' && !['safe', 'unsafe'].includes(r.answer)) errors.push('answer must be safe or unsafe.');
  if (type === 'quick_number' && !/^-?\d+(\.\d+)?$/.test(r.answer)) errors.push('answer must be a number.');
  if (r.evidence.split(/\s+/).filter(Boolean).length > 40) errors.push('case file is over 40 words.');
  return { day: Number(r.day), type, ...(r.evidence ? { evidence: r.evidence } : {}), prompt: r.prompt, ...(needsOptions ? { options } : {}), answer: r.answer, explanation: r.explanation };
}

export function parseRow(game: EditableGame, raw: Row): { body: Record<string, unknown> | null; errors: string[] } {
  const r: Row = Object.fromEntries(FIELDS[game].map((f) => [f.name, (raw[f.name] ?? '').trim()]));
  const errors = fieldErrors(game, r);
  if (errors.length) return { body: null, errors };
  let body: Record<string, unknown>;
  if (game === 'breaker') {
    const options = [r.correct, r.wrong_1, r.wrong_2, r.wrong_3];
    if (new Set(options.map((o) => o.toLowerCase())).size !== 4) errors.push('two or more options are the same.');
    if (r.hint.toLowerCase().includes(r.correct.toLowerCase())) errors.push('the hint contains the answer.');
    body = { category: r.category, badge: r.badge, difficulty: Number(r.difficulty), evidence: r.evidence || null, question: r.question, options, hint: r.hint, acceptedVariants: list(r.accepted_variants) };
  } else if (game === 'escape') {
    body = { room: Number(r.room), question: r.question, canonical: r.answer, variants: list(r.variants), hint1: r.hint1, hint2: r.hint2, explanation: r.explanation };
  } else body = challengeBody(r, errors);
  return errors.length ? { body: null, errors } : { body, errors };
}
