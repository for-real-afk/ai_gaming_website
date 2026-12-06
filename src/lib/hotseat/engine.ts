// The Hot Seat run engine. Pure: every function takes the run + bank + now (ms) and returns a new run.
// The server owns the clock: a question's deadline is fixed when it is shown, lifelines extend it by their
// animation time, and anything that arrives after deadline + grace is a timeout (catchUp).
// Per-player shuffle: option order is seeded by `${runId}:${questionId}`, so it is stable across refresh/resume.
import {
  AUTO_ADVANCE_MS,
  CROWD_MIN_REAL,
  LADDER,
  LEVELS,
  LIFELINES,
  SWAP_FROM_LEVEL,
  WALK_AWAY_FROM_LEVEL,
  safePointsAt,
  suspenseMs,
  toEventPoints,
  walkAwayPointsAt,
  type LifelineId,
  GRACE_MS,
} from './config';
import { hedgedHint, type Bank, type BankQuestion, type OptionId } from './bank';

export { GRACE_MS };
/** Host walk-in + first line before Q1's clock starts. */
export const INTRO_LEAD_MS = 3_000;
/** Host line + question typing before each later question's clock starts. */
export const QUESTION_LEAD_MS = 1_200;
/** Correct/wrong reveal animation after the suspense. */
export const REVEAL_MS = 500;
/** Extra pause on a checkpoint celebration. */
export const CHECKPOINT_EXTRA_MS = 2_000;

export type RunStatus = 'active' | 'won' | 'lost' | 'walked';

export interface LiveQuestion {
  questionId: string;
  /** Option ids in this player's display order (A, B, C, D). */
  order: OptionId[];
  shownAt: number;
  deadlineAt: number;
  removed: OptionId[];
  /** Crowd Pulse shares by option id (0..1), once used on this question. players = null: simulated. */
  crowd: { shares: Partial<Record<OptionId, number>>; players: number | null } | null;
  /** Ask the AI, raw ({opt:oN} tokens; rendered per player in the view). */
  hint: { text: string; confidence: number } | null;
  lifelines: LifelineId[];
}
export interface LockState {
  /** null: the clock ran out. */
  optionId: OptionId | null;
  at: number;
  correct: boolean;
  revealAt: number;
  /** When the next question starts by itself (correct answers below Q12 only). */
  nextAt: number | null;
}
export interface AnswerRecord {
  level: number;
  questionId: string;
  optionId: OptionId | null;
  correct: boolean;
  ms: number;
  lifelines: LifelineId[];
}
export interface Run {
  id: string;
  playerKey: string;
  windowId: string;
  isTest: boolean;
  bankId: string;
  status: RunStatus;
  level: number;
  live: LiveQuestion | null;
  lock: LockState | null;
  used: LifelineId[];
  /** Every question id drawn this run (Swap draws a fresh one). */
  drawn: string[];
  answers: AnswerRecord[];
  ladderPoints: number;
  startedAt: number;
  endedAt: number | null;
}

export class HotSeatRuleError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}
const fail = (code: string, message: string): never => {
  throw new HotSeatRuleError(code, message);
};

/* ---------- seeded randomness ---------- */

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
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
function shuffled<T>(items: readonly T[], seed: string): T[] {
  const out = [...items];
  const r = rng(seed);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/* ---------- bank lookups ---------- */

export const questionOf = (bank: Bank, id: string): BankQuestion =>
  bank.questions.find((q) => q.id === id) ?? fail('bank', `Question ${id} is not in bank ${bank.id}.`);
const atLevel = (bank: Bank, level: number) => bank.questions.filter((q) => q.level === level);
const unusedAt = (bank: Bank, level: number, drawn: readonly string[]) => atLevel(bank, level).filter((q) => !drawn.includes(q.id));

function draw(run: Run, bank: Bank, level: number): BankQuestion {
  const pool = unusedAt(bank, level, run.drawn);
  const from = pool.length ? pool : atLevel(bank, level);
  if (!from.length) fail('bank', `The active bank has no question at level ${level}.`);
  return from[Math.floor(rng(`${run.id}:draw:${level}:${run.drawn.length}`)() * from.length)];
}

function show(run: Run, bank: Bank, level: number, shownAt: number): Run {
  const q = draw(run, bank, level);
  const live: LiveQuestion = {
    questionId: q.id,
    order: shuffled(
      q.options.map((o) => o.id),
      `${run.id}:${q.id}`,
    ),
    shownAt,
    deadlineAt: shownAt + LADDER[level - 1].timerSec * 1000,
    removed: [],
    crowd: null,
    hint: null,
    lifelines: [],
  };
  return { ...run, level, live, lock: null, drawn: [...run.drawn, q.id] };
}

/* ---------- actions ---------- */

export function newRun(p: { id: string; playerKey: string; windowId: string; isTest: boolean; bank: Bank; now: number }): Run {
  const run: Run = {
    id: p.id,
    playerKey: p.playerKey,
    windowId: p.windowId,
    isTest: p.isTest,
    bankId: p.bank.id,
    status: 'active',
    level: 1,
    live: null,
    lock: null,
    used: [],
    drawn: [],
    answers: [],
    ladderPoints: 0,
    startedAt: p.now,
    endedAt: null,
  };
  return show(run, p.bank, 1, p.now + INTRO_LEAD_MS);
}

const finish = (run: Run, status: Exclude<RunStatus, 'active'>, ladderPoints: number, at: number): Run => ({ ...run, status, ladderPoints, endedAt: at });

function record(run: Run, optionId: OptionId | null, correct: boolean, at: number): Run {
  const live = run.live!;
  const answer: AnswerRecord = { level: run.level, questionId: live.questionId, optionId, correct, ms: Math.max(0, at - live.shownAt), lifelines: live.lifelines };
  return { ...run, answers: [...run.answers, answer] };
}

/** Applies anything the clock has decided since the last call: timeouts and auto-advance. */
export function catchUp(run: Run, bank: Bank, now: number): Run {
  if (run.status !== 'active' || !run.live) return run;
  if (!run.lock && now > run.live.deadlineAt + GRACE_MS) {
    const at = run.live.deadlineAt;
    const timedOut = record(run, null, false, at);
    return finish({ ...timedOut, lock: { optionId: null, at, correct: false, revealAt: at, nextAt: null } }, 'lost', safePointsAt(run.level), at);
  }
  if (run.lock?.correct && run.lock.nextAt !== null && now >= run.lock.nextAt) {
    // Shown at nextAt + lead, so a player who comes back late still gets the whole timer from "now" at most.
    return catchUp(show(run, bank, run.level + 1, Math.max(run.lock.nextAt, now) + QUESTION_LEAD_MS), bank, now);
  }
  return run;
}

function assertAnswering(run: Run, now: number): LiveQuestion {
  if (run.status !== 'active' || !run.live) return fail('over', 'This run is over.');
  if (run.lock) return fail('locked', 'This question is already locked.');
  if (now > run.live.deadlineAt + GRACE_MS) return fail('timeout', 'Time is up on this question.');
  return run.live;
}

export function lockIn(run0: Run, bank: Bank, optionId: string, now: number): Run {
  const run = catchUp(run0, bank, now);
  const live = assertAnswering(run, now);
  const id = live.order.find((o) => o === optionId) ?? fail('bad_option', 'That option is not on this question.');
  if (live.removed.includes(id)) fail('bad_option', 'That option was zapped by Split Circuit.');
  const correct = questionOf(bank, live.questionId).correctId === id;
  const revealAt = now + suspenseMs(run.level);
  const answered = record(run, id, correct, now);
  const lock = (nextAt: number | null): LockState => ({ optionId: id, at: now, correct, revealAt, nextAt });
  if (!correct) return finish({ ...answered, lock: lock(null) }, 'lost', safePointsAt(run.level), now);
  const points = LADDER[run.level - 1].points;
  if (run.level === LEVELS) return finish({ ...answered, lock: lock(null) }, 'won', points, now);
  const nextAt = revealAt + REVEAL_MS + AUTO_ADVANCE_MS + (LADDER[run.level - 1].checkpoint ? CHECKPOINT_EXTRA_MS : 0);
  return { ...answered, ladderPoints: points, lock: lock(nextAt) };
}

/** "Next question" tapped before the auto-advance: allowed once the reveal has played. */
export function advance(run0: Run, bank: Bank, now: number): Run {
  const run = catchUp(run0, bank, now);
  if (run.status !== 'active') return fail('over', 'This run is over.');
  if (!run.lock) return run; // already advanced (by catchUp or a double tap)
  if (now < run.lock.revealAt) return fail('too_soon', 'Wait for the reveal.');
  return show(run, bank, run.level + 1, now + QUESTION_LEAD_MS);
}

export function walkAway(run0: Run, bank: Bank, now: number): Run {
  const run = catchUp(run0, bank, now);
  assertAnswering(run, now);
  if (run.level < WALK_AWAY_FROM_LEVEL) return fail('no_walk', `Walk away opens at Q${WALK_AWAY_FROM_LEVEL}.`);
  return finish(run, 'walked', walkAwayPointsAt(run.level), now);
}

/** The window closed with this run still open: it ends at the rung already reached (no timeout loss). */
export function closeRun(run: Run, now: number): Run {
  return run.status === 'active' ? finish(run, 'walked', run.ladderPoints, now) : run;
}

/* ---------- lifelines ---------- */

export interface LifelineStatus {
  state: 'ready' | 'used' | 'unavailable';
  /** Tooltip when unavailable. */
  reason?: string;
}

export function lifelineStatus(run: Run, bank: Bank, id: LifelineId): LifelineStatus {
  if (run.used.includes(id)) return { state: 'used' };
  if (!run.live) return { state: 'unavailable', reason: 'No question on screen.' };
  if (id === 'swap') {
    if (run.level < SWAP_FROM_LEVEL) return { state: 'unavailable', reason: `Swap Question opens at Q${SWAP_FROM_LEVEL}.` };
    if (!unusedAt(bank, run.level, run.drawn).length) return { state: 'unavailable', reason: 'No other question at this level in the current bank.' };
  }
  if (id === 'ask_ai' && !questionOf(bank, run.live.questionId).aiHint && !hedgedHint(run.level, 0)) {
    return { state: 'unavailable', reason: 'The AI has nothing useful to say on this one.' };
  }
  return { state: 'ready' };
}

/** Real picks on a question by option id (other players' locked answers, test runs excluded). */
export type PickCounts = Partial<Record<OptionId, number>>;

function normalise(shares: Partial<Record<OptionId, number>>, keep: readonly OptionId[]): Partial<Record<OptionId, number>> {
  const total = keep.reduce((s, id) => s + (shares[id] ?? 0), 0) || 1;
  return Object.fromEntries(keep.map((id) => [id, (shares[id] ?? 0) / total]));
}

function crowdShares(run: Run, q: BankQuestion, live: LiveQuestion, picks: PickCounts): NonNullable<LiveQuestion['crowd']> {
  const keep = live.order.filter((id) => !live.removed.includes(id));
  const players = Object.values(picks).reduce((s, n) => s + (n ?? 0), 0);
  if (players >= CROWD_MIN_REAL) return { shares: normalise(picks, keep), players };
  const r = rng(`${run.id}:crowd:${q.id}`);
  const wrong = keep.filter((id) => id !== q.correctId);
  const weights = wrong.map(() => 0.3 + r());
  const wsum = weights.reduce((a, b) => a + b, 0) || 1;
  const shares: Partial<Record<OptionId, number>> = { [q.correctId]: q.crowdBias };
  wrong.forEach((id, i) => (shares[id] = ((1 - q.crowdBias) * weights[i]) / wsum));
  return { shares: normalise(shares, keep), players: null };
}

/** `aiHint`: Ask the AI's line from the model (service), else the bank's hint or a hedged one. */
export function useLifeline(run0: Run, bank: Bank, id: LifelineId, now: number, picks: PickCounts = {}, aiHint?: LiveQuestion['hint']): Run {
  const run = catchUp(run0, bank, now);
  const live = assertAnswering(run, now);
  const status = lifelineStatus(run, bank, id);
  if (status.state !== 'ready') fail('lifeline', status.reason ?? 'That lifeline is used.');
  const q = questionOf(bank, live.questionId);
  const animMs = LIFELINES.find((l) => l.id === id)!.animMs;
  const used = [...run.used, id];

  if (id === 'swap') return show({ ...run, used }, bank, run.level, now + animMs);

  const next: LiveQuestion = { ...live, deadlineAt: live.deadlineAt + animMs, lifelines: [...live.lifelines, id] };
  if (id === 'split') {
    next.removed = shuffled(
      live.order.filter((o) => o !== q.correctId),
      `${run.id}:split:${q.id}`,
    ).slice(0, 2);
    if (live.crowd) next.crowd = { ...live.crowd, shares: normalise(live.crowd.shares, live.order.filter((o) => !next.removed.includes(o))) };
  }
  if (id === 'crowd') next.crowd = crowdShares(run, q, next, picks);
  if (id === 'ask_ai') next.hint = aiHint ?? q.aiHint ?? hedgedHint(run.level, hash(`${run.id}:${q.id}`));
  return { ...run, used, live: next };
}

/* ---------- the player's view (never the answer before the lock) ---------- */

export const LETTERS = ['A', 'B', 'C', 'D'] as const;

/** {opt:oN} → this player's letter for that option. */
export const renderHint = (text: string, order: readonly OptionId[]): string =>
  text.replace(/\{opt:(o[1-4])\}/g, (_, id: OptionId) => LETTERS[order.indexOf(id)] ?? '?');

/** Whole-number percentages that add up to 100 (largest remainder). */
export function toPercents(shares: readonly number[]): number[] {
  const raw = shares.map((s) => s * 100);
  const out = raw.map(Math.floor);
  const byRemainder = raw.map((v, i) => [v - Math.floor(v), i] as const).sort((a, b) => b[0] - a[0]);
  let left = 100 - out.reduce((a, b) => a + b, 0);
  for (let k = 0; left > 0 && byRemainder.length; k++, left--) out[byRemainder[k % byRemainder.length][1]]++;
  return out;
}

export interface HotSeatQuestionView {
  id: string;
  level: number;
  evidence: string | null;
  text: string;
  options: { id: OptionId; letter: string; text: string; removed: boolean }[];
  shownAt: number;
  deadlineAt: number;
  timerSec: number;
}
export interface HotSeatLockView {
  optionId: OptionId | null;
  letter: string | null;
  correct: boolean;
  correctId: OptionId;
  correctLetter: string;
  explanation: string;
  revealAt: number;
  nextAt: number | null;
}
export interface HotSeatView {
  runId: string;
  status: RunStatus;
  isTest: boolean;
  level: number;
  ladderPoints: number;
  eventPoints: number;
  safePoints: number;
  /** Points kept if you walk away now; null when walking away isn't offered. */
  walkAwayPoints: number | null;
  serverNow: number;
  question: HotSeatQuestionView | null;
  lifelines: Record<LifelineId, LifelineStatus>;
  /** Crowd Pulse in this player's letter order (zapped options left out). */
  crowd: { letter: string; percent: number }[] | null;
  /** null: early estimate (fewer than CROWD_MIN_REAL real picks). */
  crowdPlayers: number | null;
  hint: { text: string; confidence: number } | null;
  lock: HotSeatLockView | null;
  answered: number;
}

export function toView(run: Run, bank: Bank, now: number): HotSeatView {
  const live = run.live;
  const q = live ? questionOf(bank, live.questionId) : null;
  const letterOf = (id: OptionId | null) => (id && live ? LETTERS[live.order.indexOf(id)] : null);
  const answering = run.status === 'active' && !!live && !run.lock;
  const crowdIds = live?.crowd ? live.order.filter((id) => !live.removed.includes(id)) : [];
  const percents = live?.crowd ? toPercents(crowdIds.map((id) => live.crowd!.shares[id] ?? 0)) : [];
  return {
    runId: run.id,
    status: run.status,
    isTest: run.isTest,
    level: run.level,
    ladderPoints: run.ladderPoints,
    eventPoints: toEventPoints(run.ladderPoints),
    safePoints: safePointsAt(run.level),
    walkAwayPoints: answering && run.level >= WALK_AWAY_FROM_LEVEL ? walkAwayPointsAt(run.level) : null,
    serverNow: now,
    question:
      live && q
        ? {
            id: q.id,
            level: run.level,
            evidence: q.evidence,
            text: q.question,
            options: live.order.map((id, i) => ({ id, letter: LETTERS[i], text: q.options.find((o) => o.id === id)!.text, removed: live.removed.includes(id) })),
            shownAt: live.shownAt,
            deadlineAt: live.deadlineAt,
            timerSec: LADDER[run.level - 1].timerSec,
          }
        : null,
    lifelines: Object.fromEntries(LIFELINES.map((l) => [l.id, lifelineStatus(run, bank, l.id)])) as Record<LifelineId, LifelineStatus>,
    crowd: live?.crowd ? crowdIds.map((id, i) => ({ letter: LETTERS[live.order.indexOf(id)], percent: percents[i] })) : null,
    crowdPlayers: live?.crowd?.players ?? null,
    hint: live?.hint ? { text: renderHint(live.hint.text, live.order), confidence: live.hint.confidence } : null,
    lock:
      run.lock && q && live
        ? {
            optionId: run.lock.optionId,
            letter: letterOf(run.lock.optionId),
            correct: run.lock.correct,
            correctId: q.correctId,
            correctLetter: letterOf(q.correctId)!,
            explanation: q.explanation,
            revealAt: run.lock.revealAt,
            nextAt: run.lock.nextAt,
          }
        : null,
    answered: run.answers.length,
  };
}
