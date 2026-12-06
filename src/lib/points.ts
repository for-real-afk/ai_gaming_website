// How points work (individual, performance-based). One place for every value; the "How points work" page,
// the FAQ and the boards read from here. SQL mirror: supabase/migrations/0015_hot_seat.sql section 1
// (scripts/check-points-sql.ts compares the two on sample runs).
//
// Budget: 4 game nights × GAME_MAX_POINTS + 4 daily challenges × CHALLENGE_DAY_MAX = 240 + 240 = 480.

/** Each game turns your performance into 0…GAME_MAX_POINTS. [TBC: final value after the dry run] */
export const GAME_MAX_POINTS = 60;

export const GAME_IDS = { breaker: 'agent-breaker', heist: 'honeyhollow-heist', escape: 'escape-room', hotSeat: 'hot-seat' } as const;

/** Per-game conversion constants. The engines guarantee the score floors that make win/lose readable from the score. */
export const GAME_POINTS = {
  /** Broken: score ≥ 100 (engine floor). 36 + 24 × clamp((s − 130) / 870). Not broken: 30 × s / 100. */
  breaker: { brokenMin: 100, winBase: 36, winSpan: 24, winFrom: 130, winRange: 870, loseMax: 30, loseScale: 100 },
  /** Escaped: score ≥ 800 (engine floor). 36 + 24 × clamp((s − 1000) / 1800). Trapped: 30 × s / 800. */
  escape: { escapedMin: 800, winBase: 36, winSpan: 24, winFrom: 1000, winRange: 1800, loseMax: 30, loseScale: 800 },
  /** 36 × core cleared / 3 + 16 × bonus cleared / 2 + 8 × min(1, best-score sum / 590). */
  heist: { core: 36, coreLevels: 3, bonus: 16, bonusLevels: 2, quality: 8, qualityFull: 590 },
  /** Hot Seat ladder points → % of GAME_MAX_POINTS, linear between anchors. */
  hotSeatAnchorsPct: [
    [0, 0],
    [1_000, 17],
    [32_000, 67],
    [125_000, 100],
  ] as readonly (readonly [number, number])[],
} as const;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const capGame = (x: number) => Math.min(GAME_MAX_POINTS, Math.max(0, Math.round(x)));

export function breakerPoints(score: number): number {
  const c = GAME_POINTS.breaker;
  if (score >= c.brokenMin) return capGame(c.winBase + c.winSpan * clamp01((score - c.winFrom) / c.winRange));
  return capGame((c.loseMax * score) / c.loseScale);
}

export function escapePoints(score: number): number {
  const c = GAME_POINTS.escape;
  if (score >= c.escapedMin) return capGame(c.winBase + c.winSpan * clamp01((score - c.winFrom) / c.winRange));
  return capGame((c.loseMax * score) / c.loseScale);
}

export interface HeistResult {
  /** Levels 1–3 passed. */
  coreCleared: number;
  /** Levels 4–5 passed. */
  bonusCleared: number;
  /** Sum of the best score on each level (the chapter score). */
  bestSum: number;
}

export function heistPoints(r: HeistResult): number {
  const c = GAME_POINTS.heist;
  return capGame((c.core * r.coreCleared) / c.coreLevels + (c.bonus * r.bonusCleared) / c.bonusLevels + Math.min(c.quality, (c.quality * r.bestSum) / c.qualityFull));
}

/** Hot Seat final ladder points → event points. One division, so ties round the same way as the SQL. */
export function hotSeatPoints(ladderPoints: number): number {
  const a = GAME_POINTS.hotSeatAnchorsPct;
  if (ladderPoints <= a[0][0]) return 0;
  for (let i = 1; i < a.length; i++) {
    const [x0, p0] = a[i - 1];
    const [x1, p1] = a[i];
    if (ladderPoints <= x1) return capGame((GAME_MAX_POINTS * (p0 * (x1 - x0) + (ladderPoints - x0) * (p1 - p0))) / (100 * (x1 - x0)));
  }
  return GAME_MAX_POINTS;
}

/** Event points for one game result. The Heist needs its per-level progress; the others read the score alone. */
export function gamePoints(activityId: string, score: number, heist?: HeistResult): number {
  switch (activityId) {
    case GAME_IDS.breaker:
      return breakerPoints(score);
    case GAME_IDS.escape:
      return escapePoints(score);
    case GAME_IDS.hotSeat:
      return hotSeatPoints(score);
    case GAME_IDS.heist:
      return heistPoints(heist ?? { coreCleared: 0, bonusCleared: 0, bestSum: score });
    default:
      return 0;
  }
}

/** Daily AI challenge (Mon–Thu, 5 questions, 30 s each). Max 30 + 10 + 8 + 4 + 8 = 60, capped at 60. */
export const CHALLENGE = {
  correct: 6,
  /** +1 per full 10 seconds left on a right answer, up to +2. */
  speedPerStep: 1,
  speedStepMs: 10_000,
  speedMax: 2,
  perfect: 8,
  finish: 4,
  /** By consecutive day: 1st day 0, 2nd +3, 3rd +6, 4th +8. */
  streak: [0, 3, 6, 8],
  dayCap: 60,
} as const;

export const CHALLENGE_DAY_MAX = CHALLENGE.dayCap;

/**
 * Daily Champion (Mon–Thu), decided 6 Dec: the most daily-challenge points that day; a tie goes to whoever finished
 * first. `board` is the one switch: 'challenge' = that day's challenge points, 'day' = every point earned that day.
 */
export const DAILY_CHAMPION = {
  board: 'challenge',
  rule: 'The most daily-challenge points that day. On a tie, whoever finished first.',
} as const satisfies { board: 'challenge' | 'day'; rule: string };

/** One-line rule for the FAQ and the points page. */
export const CHALLENGE_POINTS_LABEL = `${CHALLENGE.correct} per right answer, +${CHALLENGE.speedPerStep} per full ${CHALLENGE.speedStepMs / 1000} seconds left (max +${CHALLENGE.speedMax}), +${CHALLENGE.perfect} for 5/5, +${CHALLENGE.finish} for finishing, streak +${CHALLENGE.streak[1]} / +${CHALLENGE.streak[2]} / +${CHALLENGE.streak[3]} for day 2 / 3 / 4 in a row; up to ${CHALLENGE.dayCap} a day`;

/** One-line rules per game, for the points page and the game pages. */
export const GAME_POINTS_LABELS: Record<string, string> = {
  [GAME_IDS.breaker]: `Break the Guardian: ${GAME_POINTS.breaker.winBase}–${GAME_MAX_POINTS} (faster and fewer hints = more). Not broken: up to ${GAME_POINTS.breaker.loseMax}, by damage dealt.`,
  [GAME_IDS.heist]: `${GAME_POINTS.heist.core / GAME_POINTS.heist.coreLevels} per core level cleared, ${GAME_POINTS.heist.bonus / GAME_POINTS.heist.bonusLevels} per bonus level, up to ${GAME_POINTS.heist.quality} more for your best scores.`,
  [GAME_IDS.escape]: `Escape: ${GAME_POINTS.escape.winBase}–${GAME_MAX_POINTS} (more time left = more). Trapped: up to ${GAME_POINTS.escape.loseMax}, by rooms cleared.`,
  [GAME_IDS.hotSeat]: `Your ladder points turn into up to ${GAME_MAX_POINTS} event points (1,000 = ${hotSeatPoints(1_000)}, 32,000 = ${hotSeatPoints(32_000)}, 125,000 = ${GAME_MAX_POINTS}).`,
};

/* ---------- VP points (VP board only; game and challenge points never roll up to VPs) ---------- */

export const SOLUTION_TOOLS = ['mia', 'apps_script', 'claude'] as const;
export type SolutionTool = (typeof SOLUTION_TOOLS)[number];

export const VP_POINTS = {
  /** Each new booth scan by a lead, manager, director or VP: to the scanner's VP. Repeat scans earn nothing. */
  scan: 10,
  /** Solution Creation, by tool used: to the submitter's VP. */
  solution: { mia: 10, apps_script: 8, claude: 6 } as Record<SolutionTool, number>,
  /** Booth baseline: each pre-event solution, to its owner VP. */
  baseline: 5,
} as const;

export const SOLUTION_TOOL_LABEL: Record<SolutionTool, string> = { mia: 'MIA / MIA Studio', apps_script: 'Apps Script', claude: 'Claude' };
