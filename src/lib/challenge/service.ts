import 'server-only';
// Daily AI challenge service. The server owns the clock and the score:
//  - one attempt per player per day (unique row); no going back
//  - each question's timer runs on the server from question_started_at; refreshing doesn't reset it
//  - answers are never sent before the question is answered
//  - finishing writes one row to scores (activity challenge-<day>), which feeds the overall ledger
import { serviceClient } from '@/lib/breaker/store-supabase';
import { BreakerError } from '@/lib/breaker/service';
import { IS_SUPABASE, type Player } from '@/lib/breaker/team';
import { overallBoard } from '@/lib/boards';
import { initialState } from '@/lib/demo/seed';
import { formatTime, istNow, toMinutes, weekMinutes, type IstNow } from '@/lib/event';
import { getFlags } from '@/lib/flags';
import { challengeWindow, type WindowEdits } from '@/lib/windowEdits';
import { isDryRun } from '@/lib/gameWindow';
import { answerText, breakdown, correctText, isCorrect, pickQuestions, questionPoints, streakLength, toPublic, totalOf, type RecordedAnswer } from './engine';
import { CHALLENGE_QUESTIONS, type ChallengeQuestion } from './questions';
import { challengeBank } from '@/lib/questions/banks';
import {
  CHALLENGE_DAYS,
  challengeActivityId,
  FEEDBACK_MS,
  QUESTION_MS,
  QUESTIONS_PER_ATTEMPT,
  isChallengeDay,
  themeOf,
  weekdayOf,
  type AnswerResult,
  type Breakdown,
  type ChallengeResults,
  type ChallengeSummary,
  type DayState,
  type DaySummary,
  type RecapItem,
} from './shared';

/** Network allowance before an answer counts as late. */
const GRACE_MS = 1500;
const MAX_ANSWER_LENGTH = 40;
const QUESTION_CACHE_MS = 60_000;

interface Attempt {
  playerKey: string;
  day: number;
  questionIds: string[];
  currentIndex: number;
  startedAt: number;
  /** ms epoch; may be in the future by the feedback pause. */
  questionStartedAt: number;
  answers: RecordedAnswer[];
  score: number | null;
  breakdown: Breakdown | null;
  finishedAt: number | null;
  rankBefore: number | null;
  rankAfter: number | null;
}

/* ---------- time (dev override: ?date=YYYY-MM-DD&t=HH:MM, never in production) ---------- */

export function serverNow(params?: URLSearchParams): IstNow {
  const real = istNow();
  if (!params || process.env.NODE_ENV === 'production') return real;
  const d = params.get('date') ?? params.get('d');
  const t = params.get('t');
  return {
    date: d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : real.date,
    minutes: t && /^\d{1,2}:\d{2}$/.test(t) ? toMinutes(t) : real.minutes,
  };
}

/* ---------- storage ---------- */

interface Store {
  get(playerKey: string, day: number): Promise<Attempt | null>;
  list(playerKey: string): Promise<Attempt[]>;
  /** false when an attempt for that player/day already exists. */
  create(a: Attempt): Promise<boolean>;
  /** Optimistic: only saves if the stored attempt is still unfinished at `expectedIndex`. */
  save(a: Attempt, expectedIndex: number): Promise<boolean>;
  saveRanks(a: Attempt): Promise<void>;
  writeScore(playerKey: string, day: number, points: number): Promise<void>;
  /** Every question of the day, active or not (attempts keep their ids). */
  questions(day: number): Promise<{ all: ChallengeQuestion[]; active: ChallengeQuestion[] }>;
  overallRank(playerKey: string): Promise<number | null>;
}

const g = globalThis as unknown as { __challengeAttempts?: Map<string, Attempt> };
const mem = (g.__challengeAttempts ??= new Map<string, Attempt>());
const memKey = (k: string, day: number) => `${k}|${day}`;

/** Mock only (Supabase: admin_reset_test_runs): drop one player's attempts, one day or all. */
export function forgetMockAttempts(k: string, day: number | null): number {
  let n = 0;
  for (const [key, a] of mem) if (a.playerKey === k && (day === null || a.day === day) && mem.delete(key)) n++;
  return n;
}

const memoryStore: Store = {
  async get(k, day) {
    return mem.get(memKey(k, day)) ?? null;
  },
  async list(k) {
    return [...mem.values()].filter((a) => a.playerKey === k);
  },
  async create(a) {
    if (mem.has(memKey(a.playerKey, a.day))) return false;
    mem.set(memKey(a.playerKey, a.day), a);
    return true;
  },
  async save(a, expectedIndex) {
    const cur = mem.get(memKey(a.playerKey, a.day));
    if (!cur || cur.finishedAt !== null || cur.currentIndex !== expectedIndex) return false;
    mem.set(memKey(a.playerKey, a.day), a);
    return true;
  },
  async saveRanks(a) {
    mem.set(memKey(a.playerKey, a.day), a);
  },
  async writeScore() {
    /* the mock ledger reads finished attempts directly (overallRank below; the browser syncs via recordChallenge) */
  },
  async questions(day) {
    const all = CHALLENGE_QUESTIONS.filter((q) => q.day === day);
    return { all, active: all };
  },
  async overallRank(k) {
    // Preview ledger: the seeded demo week plus this server's finished attempts.
    const base = initialState();
    const mine = [...mem.values()].filter((a) => a.finishedAt !== null).map((a) => ({ dayNumber: a.day, userId: a.playerKey, points: a.score ?? 0, at: new Date(a.finishedAt ?? 0).toISOString() }));
    return overallBoard({ ...base, challengeScores: [...base.challengeScores, ...mine] }).find((r) => r.id === k)?.rank ?? null;
  },
};

/* Supabase rows */

interface AttemptRow {
  player_email: string;
  day: number;
  question_ids: string[];
  current_index: number;
  started_at: string;
  question_started_at: string;
  answers: RecordedAnswer[] | null;
  score: number | null;
  breakdown: Breakdown | null;
  finished_at: string | null;
  rank_before: number | null;
  rank_after: number | null;
}

const ms = (iso: string | null) => (iso ? Date.parse(iso) : null);
const iso = (t: number | null) => (t === null ? null : new Date(t).toISOString());

const fromRow = (r: AttemptRow): Attempt => ({
  playerKey: r.player_email,
  day: r.day,
  questionIds: r.question_ids,
  currentIndex: r.current_index,
  startedAt: ms(r.started_at)!,
  questionStartedAt: ms(r.question_started_at)!,
  answers: Array.isArray(r.answers) ? r.answers : [],
  score: r.score,
  breakdown: r.breakdown,
  finishedAt: ms(r.finished_at),
  rankBefore: r.rank_before,
  rankAfter: r.rank_after,
});

const toRow = (a: Attempt): AttemptRow => ({
  player_email: a.playerKey,
  day: a.day,
  question_ids: a.questionIds,
  current_index: a.currentIndex,
  started_at: iso(a.startedAt)!,
  question_started_at: iso(a.questionStartedAt)!,
  answers: a.answers,
  score: a.score,
  breakdown: a.breakdown,
  finished_at: iso(a.finishedAt),
  rank_before: a.rankBefore,
  rank_after: a.rankAfter,
});

interface QuestionRow {
  id: string;
  day: number;
  type: ChallengeQuestion['type'];
  evidence: string | null;
  prompt: string;
  options: { id: string; text: string }[] | null;
  answer: string;
  explanation: string;
  active: boolean;
}

const questionCache = new Map<number, { at: number; all: ChallengeQuestion[]; active: ChallengeQuestion[] }>();

const supabaseStore: Store = {
  async get(k, day) {
    const { data, error } = await serviceClient().from('challenge_attempts').select('*').eq('player_email', k).eq('day', day).maybeSingle();
    if (error) throw new Error(`challenge get: ${error.message}`);
    return data ? fromRow(data as AttemptRow) : null;
  },
  async list(k) {
    const { data, error } = await serviceClient().from('challenge_attempts').select('*').eq('player_email', k);
    if (error) throw new Error(`challenge list: ${error.message}`);
    return (data as AttemptRow[]).map(fromRow);
  },
  async create(a) {
    const { error } = await serviceClient().from('challenge_attempts').insert(toRow(a));
    if (error?.code === '23505') return false;
    if (error) throw new Error(`challenge create: ${error.message}`);
    return true;
  },
  async save(a, expectedIndex) {
    const { data, error } = await serviceClient()
      .from('challenge_attempts')
      .update(toRow(a))
      .eq('player_email', a.playerKey)
      .eq('day', a.day)
      .eq('current_index', expectedIndex)
      .is('finished_at', null)
      .select('day');
    if (error) throw new Error(`challenge save: ${error.message}`);
    return (data ?? []).length === 1;
  },
  async saveRanks(a) {
    const { error } = await serviceClient()
      .from('challenge_attempts')
      .update({ rank_before: a.rankBefore, rank_after: a.rankAfter })
      .eq('player_email', a.playerKey)
      .eq('day', a.day);
    if (error) throw new Error(`challenge ranks: ${error.message}`);
  },
  async writeScore(k, day, points) {
    const { error } = await serviceClient().from('scores').insert({ activity_id: challengeActivityId(day), player_email: k, score: points });
    if (error && error.code !== '23505') throw new Error(`challenge score: ${error.message}`);
  },
  async questions(day) {
    const hit = questionCache.get(day);
    if (hit && Date.now() - hit.at < QUESTION_CACHE_MS) return hit;
    const { data, error } = await serviceClient().from('challenge_questions').select('id, day, type, evidence, prompt, options, answer, explanation, active').eq('day', day);
    if (error) throw new Error(`challenge questions: ${error.message}`);
    const rows = (data ?? []) as QuestionRow[];
    const all: ChallengeQuestion[] = rows.map((r) => ({
      id: r.id,
      day: r.day as ChallengeQuestion['day'],
      type: r.type,
      evidence: r.evidence ?? undefined,
      prompt: r.prompt,
      options: Array.isArray(r.options) ? r.options : undefined,
      answer: r.answer,
      explanation: r.explanation,
    }));
    const activeIds = new Set(rows.filter((r) => r.active).map((r) => r.id));
    const entry = { at: Date.now(), all, active: all.filter((q) => activeIds.has(q.id)) };
    questionCache.set(day, entry);
    return entry;
  },
  async overallRank(k) {
    const { data, error } = await serviceClient().rpc('overall_leaderboard');
    if (error || !Array.isArray(data)) return null;
    const row = (data as { participant_id: string; rank: number }[]).find((r) => r.participant_id === k);
    return row?.rank ?? null;
  },
};

const store = (): Store => (IS_SUPABASE ? supabaseStore : memoryStore);

/** Admin → Questions: every day's built-in rows (challenge_questions on Supabase, this file's bank in mock mode). */
export async function builtinChallengeQuestions(): Promise<{ all: ChallengeQuestion[]; active: ChallengeQuestion[] }> {
  const days = await Promise.all([1, 2, 3, 4].map((d) => store().questions(d)));
  return { all: days.flatMap((d) => d.all), active: days.flatMap((d) => d.active) };
}

/* ---------- helpers ---------- */

/** What decides a day's window: open for everyone (dry run) or this organiser (test mode), edited times, overrides. */
interface Controls {
  open: boolean;
  edits: WindowEdits | undefined;
  override: Record<string, 'open' | 'closed'>;
}
async function controls(p: Player): Promise<Controls> {
  const [dryRun, flags] = await Promise.all([isDryRun(), getFlags()]);
  return { open: dryRun || !!p.testMode, edits: flags.windows, override: p.testMode ? {} : flags.gameOverride ?? {} };
}

/** Dry run / test mode open every day; then Admin → Games overrides; then the (edited) window. */
function windowOf(day: number, at: number, c: Controls): 'locked' | 'open' | 'closed' {
  if (c.open) return 'open';
  const o = c.override[challengeActivityId(day)];
  if (o) return o;
  const w = challengeWindow(day, c.edits);
  if (at < w.unlockAt) return 'locked';
  return at < w.closeAt ? 'open' : 'closed';
}

function summarize(day: number, at: number, a: Attempt | null, c: Controls): DaySummary {
  const status: DaySummary['status'] = a?.finishedAt ? 'done' : a ? 'in_progress' : windowOf(day, at, c);
  const w = challengeWindow(day, c.edits);
  return {
    day,
    weekday: weekdayOf(day),
    theme: themeOf(day),
    status,
    unlockAt: w.unlockAt,
    closeAt: w.closeAt,
    unlockLabel: formatTime(w.opens),
    score: a?.score ?? null,
    correctCount: a?.finishedAt ? a.answers.filter((x) => x.correct).length : null,
    rankBefore: a?.rankBefore ?? null,
    rankAfter: a?.rankAfter ?? null,
  };
}

const seedOf = (a: Pick<Attempt, 'playerKey' | 'day'>) => `${a.playerKey}|${a.day}`;

/** The day's bank with Admin → Questions edits: all = every servable version (lookups by served id), active = draw from. */
async function dayQuestions(s: Store, day: number): Promise<{ all: ChallengeQuestion[]; active: ChallengeQuestion[] }> {
  const { all, active } = await s.questions(day);
  const bank = await challengeBank(all, active);
  return { all: [...bank.byId.values()], active: bank.pool.filter((q) => q.day === day) };
}

function questionAt(a: Attempt, all: readonly ChallengeQuestion[], index: number): ChallengeQuestion {
  const q = all.find((x) => x.id === a.questionIds[index]);
  if (!q) throw new Error(`challenge: question ${a.questionIds[index]} missing`);
  return q;
}

function publicCurrent(a: Attempt, all: readonly ChallengeQuestion[], nowMs: number) {
  const remaining = Math.min(QUESTION_MS + FEEDBACK_MS, QUESTION_MS - (nowMs - a.questionStartedAt));
  return toPublic(questionAt(a, all, a.currentIndex), seedOf(a), a.currentIndex, Math.max(0, remaining));
}

/** Record an answer (or a timeout) for the current question and move on. */
function applyAnswer(a: Attempt, q: ChallengeQuestion, answer: string | null, nowMs: number): { next: Attempt; rec: RecordedAnswer } {
  const elapsed = nowMs - a.questionStartedAt;
  const late = elapsed > QUESTION_MS + GRACE_MS;
  const remainingMs = Math.max(0, QUESTION_MS - Math.max(0, elapsed));
  const given = late ? null : answer;
  const correct = isCorrect(q, given);
  const rec: RecordedAnswer = {
    questionId: q.id,
    answer: given,
    correct,
    timedOut: given === null,
    remainingMs: correct ? remainingMs : 0,
    points: questionPoints(correct, remainingMs),
  };
  return { rec, next: { ...a, answers: [...a.answers, rec], currentIndex: a.currentIndex + 1, questionStartedAt: nowMs + FEEDBACK_MS } };
}

/** Last answer saved: score it, write the ledger row, note the rank change. */
async function finish(s: Store, a: Attempt, expectedIndex: number, nowMs: number): Promise<Attempt | null> {
  const others = await s.list(a.playerKey);
  const finishedDays = new Set(others.filter((o) => o.finishedAt !== null && o.day !== a.day).map((o) => o.day));
  const b = breakdown(a.answers, streakLength(a.day, finishedDays));
  const rankBefore = await s.overallRank(a.playerKey).catch(() => null);
  const done: Attempt = { ...a, breakdown: b, score: totalOf(b), finishedAt: nowMs, rankBefore };
  if (!(await s.save(done, expectedIndex))) return null;
  await s.writeScore(a.playerKey, a.day, done.score!);
  const ranked = { ...done, rankAfter: await s.overallRank(a.playerKey).catch(() => null) };
  await s.saveRanks(ranked);
  return ranked;
}

/** If the current question's time ran out while nobody was looking (closed tab), count it and move on. */
async function catchUp(s: Store, a: Attempt, all: readonly ChallengeQuestion[], nowMs: number): Promise<Attempt> {
  if (a.finishedAt !== null || nowMs - a.questionStartedAt <= QUESTION_MS + GRACE_MS) return a;
  const { next } = applyAnswer(a, questionAt(a, all, a.currentIndex), null, nowMs);
  // The next question starts now (the player is back), not after a feedback pause they won't see.
  const resumed = { ...next, questionStartedAt: nowMs };
  const saved = resumed.currentIndex >= QUESTIONS_PER_ATTEMPT ? await finish(s, resumed, a.currentIndex, nowMs) : (await s.save(resumed, a.currentIndex)) ? resumed : null;
  return saved ?? ((await s.get(a.playerKey, a.day)) as Attempt);
}

const recapItem = (q: ChallengeQuestion, given: string | null, correct: boolean | null): RecapItem => ({
  id: q.id,
  type: q.type,
  evidence: q.evidence ?? null,
  prompt: q.prompt,
  yourAnswer: answerText(q, given),
  correctAnswer: correctText(q),
  correct,
  explanation: q.explanation,
});

function results(a: Attempt, all: readonly ChallengeQuestion[]): ChallengeResults {
  return {
    day: a.day,
    score: a.score ?? 0,
    correctCount: a.answers.filter((x) => x.correct).length,
    total: QUESTIONS_PER_ATTEMPT,
    breakdown: a.breakdown ?? { correct: 0, speed: 0, perfect: 0, finish: 0, streak: 0 },
    rankBefore: a.rankBefore,
    rankAfter: a.rankAfter,
    recap: a.questionIds.map((id, i) => {
      const given = a.answers.find((x) => x.questionId === id);
      return recapItem(questionAt(a, all, i), given?.answer ?? null, given?.correct ?? false);
    }),
  };
}

function requireDay(day: number): void {
  if (!isChallengeDay(day)) throw new BreakerError(400, 'bad_day', 'There is no challenge that day.');
}

/* ---------- API ---------- */

export async function challengeSummary(p: Player, now: IstNow): Promise<ChallengeSummary> {
  const at = weekMinutes(now);
  const attempts = await store().list(p.playerKey);
  const c = await controls(p);
  const days = CHALLENGE_DAYS.map((d) => summarize(d, at, attempts.find((a) => a.day === d) ?? null, c));
  return { nowAt: at, days, totalPoints: days.reduce((s, d) => s + (d.score ?? 0), 0) };
}

export async function dayState(p: Player, day: number, now: IstNow): Promise<DayState> {
  requireDay(day);
  const s = store();
  const at = weekMinutes(now);
  const nowMs = Date.now();
  const { all, active } = await dayQuestions(s, day);
  let a = await s.get(p.playerKey, day);
  if (a && a.finishedAt === null) a = await catchUp(s, a, all, nowMs);
  const c = await controls(p);
  const summary = summarize(day, at, a, c);
  if (a?.finishedAt) return { kind: 'results', summary, results: results(a, all) };
  if (a) return { kind: 'playing', summary, question: publicCurrent(a, all, nowMs), scoreSoFar: a.answers.reduce((sum, x) => sum + x.points, 0) };
  const w = windowOf(day, at, c);
  if (w === 'locked') return { kind: 'locked', summary };
  if (w === 'closed') return { kind: 'closed', summary, recap: active.map((q) => recapItem(q, null, null)) };
  return { kind: 'ready', summary };
}

export async function startChallenge(p: Player, day: number, now: IstNow): Promise<DayState> {
  requireDay(day);
  const s = store();
  if (await s.get(p.playerKey, day)) return dayState(p, day, now); // one attempt per day: resume, never restart
  const w = windowOf(day, weekMinutes(now), await controls(p));
  if (w === 'locked') throw new BreakerError(403, 'not_live', 'This challenge hasn’t unlocked yet.');
  if (w === 'closed') throw new BreakerError(403, 'closed', 'This challenge has closed.');
  const { active } = await dayQuestions(s, day);
  if (active.length < QUESTIONS_PER_ATTEMPT) throw new Error(`challenge: day ${day} has only ${active.length} active questions`);
  const nowMs = Date.now();
  const seed = seedOf({ playerKey: p.playerKey, day });
  await s.create({
    playerKey: p.playerKey,
    day,
    questionIds: pickQuestions(active, seed).map((q) => q.id),
    currentIndex: 0,
    startedAt: nowMs,
    questionStartedAt: nowMs,
    answers: [],
    score: null,
    breakdown: null,
    finishedAt: null,
    rankBefore: null,
    rankAfter: null,
  }); // lost a race? the other request's attempt wins; dayState shows it
  return dayState(p, day, now);
}

export async function answerQuestion(p: Player, day: number, questionId: string, answer: string | null): Promise<AnswerResult> {
  requireDay(day);
  if (answer !== null && answer.length > MAX_ANSWER_LENGTH) throw new BreakerError(400, 'too_long', 'That answer is too long.');
  const s = store();
  const nowMs = Date.now();
  const { all } = await dayQuestions(s, day);
  const a = await s.get(p.playerKey, day);
  if (!a) throw new BreakerError(409, 'not_started', 'Start the challenge first.');
  if (a.finishedAt !== null) throw new BreakerError(409, 'finished', 'You’ve already finished this challenge.');
  const q = questionAt(a, all, a.currentIndex);
  if (q.id !== questionId) throw new BreakerError(409, 'out_of_sync', 'That question was already answered. Reloading…');

  const { next, rec } = applyAnswer(a, q, answer, nowMs);
  const last = next.currentIndex >= QUESTIONS_PER_ATTEMPT;
  const saved = last ? await finish(s, next, a.currentIndex, nowMs) : (await s.save(next, a.currentIndex)) ? next : null;
  if (!saved) throw new BreakerError(409, 'out_of_sync', 'That question was already answered. Reloading…');

  return {
    correct: rec.correct,
    timedOut: rec.timedOut,
    correctOptionId: q.type === 'quick_number' ? null : q.answer,
    correctText: correctText(q),
    points: rec.points,
    next: last ? null : publicCurrent(saved, all, nowMs),
    finished: last,
  };
}
