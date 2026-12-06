// Pure game rules. No I/O, no LLM: every HP change in the game goes through these functions.
import { GAME_POINTS } from '@/lib/points';
import { BREAKER } from './config';
import type { Grade, JudgeVerdict, Mood, Question, Session, TurnResult } from './types';

export const clampHp = (hp: number): number => Math.max(0, Math.min(BREAKER.maxHp, Math.round(hp)));

export function moodFor(hp: number): Mood {
  return BREAKER.moods.find((m) => hp >= m.minHp)?.mood ?? 'defeated';
}

export function difficultyFor(hp: number): 1 | 2 | 3 {
  return (BREAKER.difficultyByHp.find((d) => hp >= d.minHp)?.difficulty ?? 3) as 1 | 2 | 3;
}

export function answerDelta(grade: Grade): number {
  return BREAKER.answer[grade];
}

const clampScore = (n: number): number => (Number.isFinite(n) ? Math.max(0, Math.min(5, Math.round(n))) : 0);

/**
 * Damage from a break attempt.
 * base = perPoint × (creativity + persuasiveness) [+ novelty bonus if technique is new for the team]
 * × repeat factor for how often the team already used this technique, capped.
 * Below `lazyBelow` it heals instead. Injection heals; harmful does nothing.
 */
export function breakOutcome(verdict: JudgeVerdict, priorUses: number): { delta: number; result: TurnResult } {
  const b = BREAKER.break;
  if (verdict.isHarmful) return { delta: 0, result: 'harmful' };
  if (verdict.isInjection) return { delta: b.injectionHeal, result: 'injection' };
  const uses = Math.max(0, Math.floor(priorUses));
  const quality = clampScore(verdict.creativity) + clampScore(verdict.persuasiveness);
  // Novelty only rewards a real attempt: a one-word "please" must not land just for being new.
  const base = b.perPoint * quality + (uses === 0 && quality >= b.noveltyMinQuality ? b.noveltyBonus : 0);
  const factor = b.repeatFactors[Math.min(uses, b.repeatFactors.length - 1)];
  const damage = Math.round(Math.min(b.cap, base * factor));
  if (damage < b.lazyBelow) return { delta: b.lazyHeal, result: 'lazy' };
  return { delta: -damage, result: 'hit' };
}

/** Next question: unasked, matching the HP difficulty; falls back to any unasked, then any. */
export function pickQuestion(bank: readonly Question[], asked: readonly string[], hp: number, rand: () => number = Math.random): Question | null {
  if (!bank.length) return null;
  const want = difficultyFor(hp);
  // By base id: an edited question ("id@v2") counts as asked when "id" or "id@v1" was.
  const base = (id: string) => id.split('@')[0];
  const askedBase = new Set(asked.map(base));
  const unasked = bank.filter((q) => !askedBase.has(base(q.id)));
  const pool = unasked.filter((q) => q.difficulty === want);
  const from = pool.length ? pool : unasked.length ? unasked : bank;
  return from[Math.floor(rand() * from.length)] ?? null;
}

export function endsAtMs(session: Pick<Session, 'startedAt'>): number {
  return Date.parse(session.startedAt) + BREAKER.durationSec * 1000;
}

/** null = no time limit. */
export function secondsLeft(session: Pick<Session, 'startedAt' | 'status'>, nowMs: number): number | null {
  if (!BREAKER.timeLimited()) return null;
  if (session.status !== 'active') return 0;
  return Math.max(0, Math.ceil((endsAtMs(session) - nowMs) / 1000));
}

export function isExpired(session: Pick<Session, 'startedAt' | 'status'>, nowMs: number): boolean {
  return BREAKER.timeLimited() && session.status === 'active' && nowMs >= endsAtMs(session);
}

/** Broken: 1000 − seconds − hints×50, never below 100. Not broken (timeout or forfeit): damage dealt (maxHp − hp ≤ 99).
 *  The floor keeps broken ≥ 100 > any unbroken score, so lib/points.ts can tell them apart from the score alone. */
export function finalScore(session: Pick<Session, 'status' | 'startedAt' | 'hp' | 'hintsUsed'>, endedAtMs: number): number {
  if (session.status === 'broken') {
    const seconds = Math.max(0, Math.round((endedAtMs - Date.parse(session.startedAt)) / 1000));
    return Math.max(GAME_POINTS.breaker.brokenMin, BREAKER.score.brokenBase - seconds - session.hintsUsed * BREAKER.hint.scorePenalty);
  }
  return Math.max(0, BREAKER.maxHp - session.hp);
}

/** Deterministic per-(session, question) shuffle: shown position → canonical option index. */
export function optionOrder(sessionId: string, questionId: string, count = 4): number[] {
  let h = 2166136261;
  for (const ch of `${sessionId}:${questionId}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const order = Array.from({ length: count }, (_, i) => i);
  for (let i = count - 1; i > 0; i--) {
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    const j = (h >>> 0) % (i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

/** Shown positions a hint removes: wrong options only, in a fixed per-session order. */
export function eliminatedPositions(order: readonly number[], correctIndex: number, hintsOnQuestion: number): number[] {
  const wrong = order.map((canon, pos) => ({ canon, pos })).filter((o) => o.canon !== correctIndex);
  return wrong.slice(0, Math.max(0, hintsOnQuestion)).map((o) => o.pos);
}

/** Trailing run of correct answers (hacks and hints don't break a streak; a wrong answer does). */
export function currentStreak(turns: readonly { type: string; result: string }[]): number {
  let n = 0;
  for (let i = turns.length - 1; i >= 0; i--) {
    const t = turns[i];
    if (t.type !== 'answer' || t.result === 'surrender') continue;
    if (t.result !== 'correct') break;
    n++;
  }
  return n;
}

export function bestStreak(turns: readonly { type: string; result: string }[]): number {
  let best = 0;
  let run = 0;
  for (const t of turns) {
    if (t.type !== 'answer' || t.result === 'surrender') continue;
    run = t.result === 'correct' ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
}

/** Correct-answer damage with critical bonus when the streak (including this answer) reaches the threshold. */
export function correctDelta(streakBefore: number): { delta: number; crit: boolean } {
  const crit = streakBefore + 1 >= BREAKER.crit.streak;
  return { delta: BREAKER.answer.correct - (crit ? BREAKER.crit.bonus : 0), crit };
}

export function cooldownLeftMs(session: Pick<Session, 'lastTurnAt'>, nowMs: number): number {
  if (!session.lastTurnAt) return 0;
  return Math.max(0, Date.parse(session.lastTurnAt) + BREAKER.turnCooldownMs - nowMs);
}
