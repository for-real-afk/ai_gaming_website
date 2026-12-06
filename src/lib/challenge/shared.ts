// Daily AI challenge: shapes the server sends to the browser (never an answer before it is given) and the
// unlock/close windows. Client-safe: no question bank here.
import { CHALLENGE_CLOSES_AT, CHALLENGE_LIVE_AT, CHALLENGE_THEMES, DAYS, formatTime, toMinutes } from '@/lib/event';

export const CHALLENGE_DAYS = [1, 2, 3, 4] as const;
export const QUESTIONS_PER_ATTEMPT = 5;
export const QUESTION_MS = 30_000;
/** Feedback pause after each answer; the next question's timer starts after it. */
export const FEEDBACK_MS = 900;

export type QuestionType = 'quick_pick' | 'spot_fake' | 'better_prompt' | 'safe_or_not' | 'quick_number';

export const TYPE_LABEL: Record<QuestionType, string> = {
  quick_pick: 'Quick pick',
  spot_fake: 'Spot the fake',
  better_prompt: 'Better prompt',
  safe_or_not: 'Safe or not',
  quick_number: 'Quick number',
};

export interface PublicOption {
  id: string;
  text: string;
}

/** A question as the player sees it: no answer, options already in this player's order. */
export interface PublicQuestion {
  id: string;
  type: QuestionType;
  evidence: string | null;
  prompt: string;
  /** null for quick_number (typed answer). */
  options: PublicOption[] | null;
  index: number;
  total: number;
  limitMs: number;
  /** Time left on the server clock when this was sent (may exceed limitMs by the feedback pause). */
  remainingMs: number;
}

export interface Breakdown {
  correct: number;
  speed: number;
  perfect: number;
  finish: number;
  streak: number;
}

export interface AnswerResult {
  correct: boolean;
  timedOut: boolean;
  /** Revealed only after this question is answered. */
  correctOptionId: string | null;
  correctText: string;
  points: number;
  next: PublicQuestion | null;
  finished: boolean;
}

export interface RecapItem {
  id: string;
  type: QuestionType;
  evidence: string | null;
  prompt: string;
  yourAnswer: string | null;
  correctAnswer: string;
  correct: boolean | null;
  explanation: string;
}

export interface ChallengeResults {
  day: number;
  score: number;
  correctCount: number;
  total: number;
  breakdown: Breakdown;
  rankBefore: number | null;
  rankAfter: number | null;
  recap: RecapItem[];
}

export type DayStatus = 'locked' | 'open' | 'in_progress' | 'done' | 'closed';

export interface DaySummary {
  day: number;
  weekday: string;
  theme: string;
  status: DayStatus;
  /** Absolute week minutes (Mon 00:00 = 0), IST. */
  unlockAt: number;
  closeAt: number;
  unlockLabel: string;
  score: number | null;
  correctCount: number | null;
  rankBefore: number | null;
  rankAfter: number | null;
}

export interface ChallengeSummary {
  /** Server's view of "now" in absolute week minutes (honours the dev ?date/?t override). */
  nowAt: number;
  days: DaySummary[];
  totalPoints: number;
}

export type DayState =
  | { kind: 'locked'; summary: DaySummary }
  | { kind: 'ready'; summary: DaySummary }
  | { kind: 'playing'; summary: DaySummary; question: PublicQuestion; /** Points from the questions already answered (restores the chip after a reload). */ scoreSoFar: number }
  | { kind: 'results'; summary: DaySummary; results: ChallengeResults }
  | { kind: 'closed'; summary: DaySummary; recap: RecapItem[] };

/** Built-in window (no admin edits): the server uses challengeWindow() with the edits. */
export const unlockAt = (day: number) => (day - 1) * 1440 + toMinutes(CHALLENGE_LIVE_AT[day]);
export const closeAt = (day: number) => day * 1440 + toMinutes(CHALLENGE_CLOSES_AT);
export const weekdayOf = (day: number) => DAYS.find((d) => d.number === day)?.weekday ?? '';
export const themeOf = (day: number) => CHALLENGE_THEMES[day] ?? '';
export const unlockLabel = (day: number) => formatTime(CHALLENGE_LIVE_AT[day]);
const WEEKDAY_IDS = ['mon', 'tue', 'wed', 'thu'] as const;
/** The activity a finished challenge scores on (matches the ids in src/lib/event.ts). */
export const challengeActivityId = (day: number) => `challenge-${WEEKDAY_IDS[day - 1]}`;
export const isChallengeDay = (n: number): n is (typeof CHALLENGE_DAYS)[number] => (CHALLENGE_DAYS as readonly number[]).includes(n);

/** "19h 40m" / "12m" / "now". */
export function durationLabel(minutes: number): string {
  if (minutes <= 0) return 'now';
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return h ? `${h}h ${m}m` : `${m}m`;
}

/** The challenge to feature on Today: an open one you haven't finished (latest first), else today's. */
export function featuredDay(days: readonly DaySummary[], todayNumber: number | undefined): DaySummary | undefined {
  const playable = [...days].reverse().find((d) => d.status === 'open' || d.status === 'in_progress');
  if (playable) return playable;
  return days.find((d) => d.day === todayNumber) ?? (todayNumber && todayNumber > 4 ? days[days.length - 1] : undefined);
}
