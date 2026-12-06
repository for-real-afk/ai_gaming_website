// Daily AI challenge rules: picking, per-player option order, grading, points. Pure functions (no I/O).
// Self-check: npx --yes tsx@4.19.2 src/lib/challenge/engine.check.ts
import { CHALLENGE } from '@/lib/points';
import type { ChallengeQuestion } from './questions';
import { QUESTION_MS, QUESTIONS_PER_ATTEMPT, type Breakdown, type PublicOption, type PublicQuestion } from './shared';

const P = CHALLENGE;

/** One answer as stored on the attempt. */
export interface RecordedAnswer {
  questionId: string;
  /** Option id, 'safe'/'unsafe', the typed number, or null (timed out / no answer). */
  answer: string | null;
  correct: boolean;
  timedOut: boolean;
  remainingMs: number;
  points: number;
}

/* ---------- seeded randomness (same player + day → same picks and order) ---------- */

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function rng(seed: string): () => number {
  let a = hash(seed);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<T>(xs: readonly T[], seed: string): T[] {
  const r = rng(seed);
  const out = [...xs];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** `n` random questions from the day's pool, covering at least 3 types when the pool has them. */
export function pickQuestions(pool: readonly ChallengeQuestion[], seed: string, n = QUESTIONS_PER_ATTEMPT): ChallengeQuestion[] {
  const order = shuffled(pool, seed);
  const picked: ChallengeQuestion[] = [];
  const types = new Set<string>();
  for (const q of order) {
    if (types.size >= 3) break;
    if (!types.has(q.type)) {
      picked.push(q);
      types.add(q.type);
    }
  }
  for (const q of order) if (picked.length < n && !picked.includes(q)) picked.push(q);
  return shuffled(picked, `${seed}:order`);
}

/* ---------- options ---------- */

const SAFE_OPTIONS: readonly PublicOption[] = [
  { id: 'safe', text: 'Safe' },
  { id: 'unsafe', text: 'Unsafe' },
];

/** The player's option order. Safe/Unsafe stay fixed; spot-the-fake chips keep the summary's order; the rest shuffle. */
export function optionsFor(q: ChallengeQuestion, seed: string): PublicOption[] | null {
  if (q.type === 'quick_number') return null;
  if (q.type === 'safe_or_not') return [...SAFE_OPTIONS];
  const opts = (q.options ?? []).map((o) => ({ id: o.id, text: o.text }));
  return q.type === 'spot_fake' ? opts : shuffled(opts, `${seed}:${q.id}`);
}

export function toPublic(q: ChallengeQuestion, seed: string, index: number, remainingMs: number): PublicQuestion {
  return {
    id: q.id,
    type: q.type,
    evidence: q.evidence ?? null,
    prompt: q.prompt,
    options: optionsFor(q, seed),
    index,
    total: QUESTIONS_PER_ATTEMPT,
    limitMs: QUESTION_MS,
    remainingMs,
  };
}

/* ---------- grading ---------- */

/** "6,000", " 6000 ", "₹6000" → 6000. null if it isn't a number. */
export function parseNumber(s: string): number | null {
  const cleaned = s.replace(/[\s,₹$%]/g, '');
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
  return Number(cleaned);
}

export function isCorrect(q: ChallengeQuestion, answer: string | null): boolean {
  if (answer === null) return false;
  if (q.type === 'quick_number') {
    const n = parseNumber(answer);
    return n !== null && Math.abs(n - Number(q.answer)) < 1e-9;
  }
  return answer === q.answer;
}

/** Human-readable answer for the recap. */
export function answerText(q: ChallengeQuestion, answer: string | null): string | null {
  if (answer === null) return null;
  if (q.type === 'quick_number') return answer;
  if (q.type === 'safe_or_not') return answer === 'safe' ? 'Safe' : answer === 'unsafe' ? 'Unsafe' : answer;
  return q.options?.find((o) => o.id === answer)?.text ?? answer;
}

export const correctText = (q: ChallengeQuestion) => answerText(q, q.answer) ?? q.answer;

/* ---------- points ---------- */

export function speedBonus(remainingMs: number): number {
  return Math.min(P.speedMax, Math.floor(Math.max(0, remainingMs) / P.speedStepMs) * P.speedPerStep);
}

/** Points for one question: CHALLENGE.correct + speed when correct, else 0. */
export const questionPoints = (correct: boolean, remainingMs: number) => (correct ? P.correct + speedBonus(remainingMs) : 0);

/** Consecutive finished days ending with `day` (today counts as the first). */
export function streakLength(day: number, finishedDays: ReadonlySet<number>): number {
  let n = 1;
  while (finishedDays.has(day - n)) n++;
  return n;
}

export const streakBonus = (length: number) => P.streak[Math.min(length, P.streak.length) - 1] ?? 0;

export function breakdown(answers: readonly RecordedAnswer[], streak: number): Breakdown {
  const right = answers.filter((a) => a.correct);
  return {
    correct: right.length * P.correct,
    speed: right.reduce((s, a) => s + speedBonus(a.remainingMs), 0),
    perfect: right.length === QUESTIONS_PER_ATTEMPT ? P.perfect : 0,
    finish: P.finish,
    streak: streakBonus(streak),
  };
}

export const totalOf = (b: Breakdown) => Math.min(P.dayCap, b.correct + b.speed + b.perfect + b.finish + b.streak);
