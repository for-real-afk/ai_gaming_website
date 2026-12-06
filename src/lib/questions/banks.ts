import 'server-only';
// What each game plays from: its built-in bank (the fallback) with Admin → Questions edits laid over it (versions.ts).
// pool = draw from now; byId = look up what a session was served, by served id, even after later edits.
import { DRAFT_QUESTIONS } from '@/lib/breaker/questions';
import type { Question } from '@/lib/breaker/types';
import type { ChallengeQuestion } from '@/lib/challenge/questions';
import { QUESTIONS as ESCAPE_QUESTIONS, type EscapeQuestion } from '@/lib/escape/questions';
import { breakerFromBody, challengeFromBody, escapeFromBody } from './games';
import { overlay, type Overlaid } from './versions';

export interface Based<T> {
  q: T;
  live: boolean;
}

/** Breaker: the store's questions are live; drafts not in the store start as drafts (live off). */
export function breakerBase(live: readonly Question[]): Based<Question>[] {
  const ids = new Set(live.map((q) => q.id));
  return [...live.map((q) => ({ q, live: true })), ...DRAFT_QUESTIONS.filter((d) => !ids.has(d.id)).map((q) => ({ q, live: false }))];
}
export const escapeBase = (): Based<EscapeQuestion>[] => ESCAPE_QUESTIONS.map((q) => ({ q, live: true }));
/** Daily challenge: `all` / `active` from the store (challenge_questions.active on Supabase). */
export function challengeBase(all: readonly ChallengeQuestion[], active: readonly ChallengeQuestion[]): Based<ChallengeQuestion>[] {
  const on = new Set(active.map((q) => q.id));
  return all.map((q) => ({ q, live: on.has(q.id) }));
}

export const breakerBank = (live: readonly Question[]): Promise<Overlaid<Question>> => overlay('breaker', breakerBase(live), breakerFromBody);
export const escapeBank = (): Promise<Overlaid<EscapeQuestion>> => overlay('escape', escapeBase(), escapeFromBody);
export const challengeBank = (all: readonly ChallengeQuestion[], active: readonly ChallengeQuestion[]): Promise<Overlaid<ChallengeQuestion>> =>
  overlay('challenge', challengeBase(all, active), challengeFromBody);
