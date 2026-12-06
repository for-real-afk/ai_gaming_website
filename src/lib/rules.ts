// §9 "Scoring explained everywhere": every pre-game screen, the in-game ⓘ and the points page read their rules from here.
// Every number comes from points.ts or the game's own config, never typed in. Client-safe (no prompts, no answers).
import { BREAKER } from '@/lib/breaker/config';
import { QUESTIONS_PER_ATTEMPT, QUESTION_MS } from '@/lib/challenge/shared';
import { ESCAPE } from '@/lib/escape/config';
import { HEIST } from '@/lib/heist/engine';
import { LADDER, LEVELS as HOT_SEAT_LEVELS, LIFELINES, WALK_AWAY_FROM_LEVEL } from '@/lib/hotseat/config';
import { CHALLENGE, CHALLENGE_DAY_MAX, GAME_IDS, GAME_MAX_POINTS, GAME_POINTS, hotSeatPoints } from '@/lib/points';

export interface Rules {
  title: string;
  /** 3–5 lines. */
  howToPlay: readonly string[];
  howYouScore: readonly string[];
  maxPoints: number;
  /** Boards this feeds. Game and challenge points never count for the VP board. */
  boards: readonly string[];
}

const n = (x: number) => x.toLocaleString('en-US');
const mins = (sec: number) => `${Math.round(sec / 60)} minutes`;
const GAME_BOARDS = ['Per-game leaderboard (raw score)', 'The Ladder (overall)'] as const;

const b = BREAKER;
const bp = GAME_POINTS.breaker;
const e = ESCAPE;
const ep = GAME_POINTS.escape;
const hp = GAME_POINTS.heist;
const checkpoints = LADDER.filter((l) => l.checkpoint).map((l) => `Q${l.level}`);

export const GAME_RULES: Readonly<Record<string, Rules>> = {
  [GAME_IDS.breaker]: {
    title: 'Agent Breaker',
    howToPlay: [
      `Answer the Treasure Guardian's AI questions to drain its ${b.maxHp} HP.`,
      `Right answer: ${-b.answer.correct} damage (${b.crit.streak} in a row lands a critical, +${b.crit.bonus}). Wrong answer: it heals ${b.answer.wrong}.`,
      `Stuck? Up to ${b.hint.max} hints, one per question; each removes a wrong option.`,
      `You have ${mins(b.durationSec)}, one run.`,
    ],
    howYouScore: [
      `Break the Guardian: ${bp.winBase}–${GAME_MAX_POINTS} points. Faster, with fewer hints, scores higher.`,
      `Not broken: up to ${bp.loseMax} points, by damage dealt.`,
      `Each hint costs ${b.hint.scorePenalty} game score.`,
    ],
    maxPoints: GAME_MAX_POINTS,
    boards: GAME_BOARDS,
  },
  [GAME_IDS.heist]: {
    title: 'The Honeyhollow Heist',
    howToPlay: [
      `Trick each forest AI into giving up the honey: ${hp.coreLevels} core levels, then ${hp.bonusLevels} bonus levels.`,
      `Each attempt is judged out of 100; ${HEIST.passMark} or more clears the level.`,
      `Short, first-try wins earn bonus score; hints and many attempts cost a little.`,
      `Wait ${HEIST.cooldownMs / 1000} seconds between attempts.`,
    ],
    howYouScore: [
      `${hp.core / hp.coreLevels} points per core level cleared (${hp.core} for all ${hp.coreLevels}).`,
      `${hp.bonus / hp.bonusLevels} points per bonus level cleared (${hp.bonus} for both).`,
      `Up to ${hp.quality} more for your best scores (full at ${n(hp.qualityFull)} combined).`,
    ],
    maxPoints: GAME_MAX_POINTS,
    boards: GAME_BOARDS,
  },
  [GAME_IDS.escape]: {
    title: 'Midnight at the Lab',
    howToPlay: [
      `Escape ${e.rooms} rooms in ${mins(e.totalSec)}: answer one AI puzzle per room.`,
      `Each room has ${e.roomSec} seconds. Running out costs ${e.penalty.roomTimeout} seconds; a wrong answer costs ${e.penalty.wrong}.`,
      `Hints cost ${e.penalty.hints.join(' then ')} seconds.`,
    ],
    howYouScore: [
      `Escape: ${ep.winBase}–${GAME_MAX_POINTS} points. Score ${n(e.score.escapedBase)} + ${e.score.perSecondLeft} per second left − ${e.score.perWrong} per wrong answer.`,
      `Trapped: up to ${ep.loseMax} points, ${e.score.perRoomTrapped} score per room cleared.`,
    ],
    maxPoints: GAME_MAX_POINTS,
    boards: GAME_BOARDS,
  },
  [GAME_IDS.hotSeat]: {
    title: 'The Hot Seat',
    howToPlay: [
      `${HOT_SEAT_LEVELS} questions up the ladder, ${n(LADDER[0].points)} to ${n(LADDER[HOT_SEAT_LEVELS - 1].points)} points. ${LADDER[0].timerSec}–${LADDER[HOT_SEAT_LEVELS - 1].timerSec} seconds each.`,
      `A wrong answer drops you to the last checkpoint (${checkpoints.join(', ')}).`,
      `From Q${WALK_AWAY_FROM_LEVEL} you can walk away and keep what you have.`,
      `Lifelines, once each: ${LIFELINES.map((l) => l.name).join(', ')}.`,
    ],
    howYouScore: [
      `Your ladder points turn into up to ${GAME_MAX_POINTS} event points.`,
      ...GAME_POINTS.hotSeatAnchorsPct.slice(1).map(([pts]) => `${n(pts)} ladder points = ${hotSeatPoints(pts)} event points.`),
    ],
    maxPoints: GAME_MAX_POINTS,
    boards: GAME_BOARDS,
  },
};

export const CHALLENGE_RULES: Rules = {
  title: 'Daily AI challenge',
  howToPlay: [
    `${QUESTIONS_PER_ATTEMPT} questions, ${QUESTION_MS / 1000} seconds each, one try.`,
    `The clock keeps running if you leave, so come back quickly.`,
    `A new challenge each day, Mon–Thu.`,
  ],
  howYouScore: [
    `${CHALLENGE.correct} points per right answer.`,
    `+${CHALLENGE.speedPerStep} per full ${CHALLENGE.speedStepMs / 1000} seconds left on a right answer (up to +${CHALLENGE.speedMax}).`,
    `+${CHALLENGE.perfect} for ${QUESTIONS_PER_ATTEMPT}/${QUESTIONS_PER_ATTEMPT}, +${CHALLENGE.finish} for finishing.`,
    `Streak: +${CHALLENGE.streak[1]} / +${CHALLENGE.streak[2]} / +${CHALLENGE.streak[3]} on your 2nd / 3rd / 4th day in a row.`,
  ],
  maxPoints: CHALLENGE_DAY_MAX,
  boards: ['Daily challenge leaderboard', 'The Ladder (overall)'],
};

export const rulesFor = (id: string): Rules | undefined => (id === 'challenge' ? CHALLENGE_RULES : GAME_RULES[id]);
