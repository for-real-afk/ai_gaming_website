// The Hot Seat: AI Edition. Every number in one place (client-safe: no answers here).
import { GAME_MAX_POINTS, GAME_POINTS, hotSeatPoints } from '@/lib/points';

export const HOTSEAT_ACTIVITY_ID = 'hot-seat';

/** Ladder, Q1 → Q12. `points` are show points (for drama); event points come from `toEventPoints`. */
export const LADDER: readonly { level: number; points: number; timerSec: number; checkpoint?: true }[] = [
  { level: 1, points: 100, timerSec: 30 },
  { level: 2, points: 200, timerSec: 30 },
  { level: 3, points: 300, timerSec: 30 },
  { level: 4, points: 500, timerSec: 30 },
  { level: 5, points: 1_000, timerSec: 30, checkpoint: true },
  { level: 6, points: 2_000, timerSec: 45 },
  { level: 7, points: 4_000, timerSec: 45 },
  { level: 8, points: 8_000, timerSec: 45 },
  { level: 9, points: 16_000, timerSec: 45 },
  { level: 10, points: 32_000, timerSec: 45, checkpoint: true },
  { level: 11, points: 64_000, timerSec: 60 },
  { level: 12, points: 125_000, timerSec: 60 },
];
export const LEVELS = LADDER.length;
export const TOP_PRIZE = LADDER[LEVELS - 1].points;

/** Walk away is offered from this question on (you keep the points of the last question you got right). */
export const WALK_AWAY_FROM_LEVEL = 2;
/** Swap Question is offered from this question on. */
export const SWAP_FROM_LEVEL = 6;

/** Suspense after "Lock it", by question. Never longer than this. */
export function suspenseMs(level: number): number {
  if (level <= 4) return 800;
  if (level <= 9) return 1_500;
  return 2_500;
}

/** Question text types at 12 ms per character, capped at 600 ms (tap shows it all). */
export const TYPE_MS_PER_CHAR = 12;
export const TYPE_MAX_MS = 600;
export const OPTION_STAGGER_MS = 120;
export const EXPLANATION_MS = 1_500;
export const AUTO_ADVANCE_MS = 2_000;
export const AMBER_UNDER_SEC = 10;
export const RED_UNDER_SEC = 5;

export type LifelineId = 'split' | 'crowd' | 'ask_ai' | 'swap';
export const LIFELINES: readonly { id: LifelineId; name: string; icon: string; blurb: string; animMs: number }[] = [
  { id: 'split', name: 'Split Circuit', icon: '✂', blurb: '50:50. Zaps away two wrong options.', animMs: 900 },
  { id: 'crowd', name: 'Crowd Pulse', icon: '📊', blurb: 'Simulated crowd: an estimate, not real players’ answers. It can be wrong.', animMs: 1_600 },
  { id: 'ask_ai', name: 'Ask the AI', icon: '🤖', blurb: 'A 20-second call to a bot colleague. It can be wrong.', animMs: 20_000 },
  { id: 'swap', name: 'Swap Question', icon: '🔄', blurb: `A new question at the same level (from Q${SWAP_FROM_LEVEL}).`, animMs: 900 },
];
/** After the deadline, the server still takes a lock this long (network slack). */
export const GRACE_MS = 1_500;
/** Ask the AI: the model that phrases the hint (the server picks which option it leans to and how sure it is). */
export const AI_HINT_MODEL = 'claude-haiku-5-5';
/** Engine only: real picks above this count. The service never passes real picks, so players always see a simulated crowd. */
export const CROWD_MIN_REAL = 20;

/** Final show points → event points. Values live in lib/points.ts (GAME_POINTS.hotSeatAnchorsPct). */
export const EVENT_POINTS_ANCHORS_PCT = GAME_POINTS.hotSeatAnchorsPct;
/** Same anchors in event points, for display. */
export const EVENT_POINTS_ANCHORS = EVENT_POINTS_ANCHORS_PCT.map(([x, pct]) => [x, (GAME_MAX_POINTS * pct) / 100] as const);
export const toEventPoints = hotSeatPoints;

/** Points you drop to on a wrong answer or timeout at `level`: the last checkpoint you passed. */
export function safePointsAt(level: number): number {
  const passed = LADDER.filter((r) => r.checkpoint && r.level < level);
  return passed.length ? passed[passed.length - 1].points : 0;
}

/** Points you keep if you walk away at `level` (= the last question you got right). */
export const walkAwayPointsAt = (level: number): number => (level > 1 ? LADDER[level - 2].points : 0);
