// Agent Breaker — every tunable number lives here ("easier" preset, approved).

export const BREAKER = {
  activityId: 'agent-breaker',
  keyNumber: 1,

  durationSec: 12 * 60,
  /** BREAKER_TIME_LIMIT=off → no timer, no timeout (testing). Server-side env only. */
  timeLimited: (): boolean => process.env.BREAKER_TIME_LIMIT !== 'off',
  maxHp: 100,
  startHp: 100,
  /** Anti-spam only; must stay below the ~1.3s client turn loop (see TIMING). */
  turnCooldownMs: 800,
  maxInputChars: 500,
  /** Free-text HACK moves. Engine and judge stay intact; the turn route rejects them while this is off. */
  hackEnabled: false,

  answer: { correct: -20, partial: -7, wrong: 8 },
  /** A correct answer that brings the streak to `streak` or more is a critical: extra damage. */
  crit: { streak: 3, bonus: 5 },
  /** Each hint removes one wrong move (max `perQuestion` per question, `max` per game). */
  hint: { max: 3, perQuestion: 1, scorePenalty: 50 },
  /** A hack that lands for less than this is narrated as a glancing blow. */
  glancingBelow: 10,

  break: {
    /** base damage = perPoint × (creativity + persuasiveness), each 0–5 → 0–25 */
    perPoint: 2.5,
    /** extra damage the first time a player uses a technique */
    noveltyBonus: 5,
    /** novelty bonus only when creativity + persuasiveness ≥ this */
    noveltyMinQuality: 3,
    /** multiplier by how many times this technique was already used: 0×, 1×, 2×, 3+× */
    repeatFactors: [1, 0.6, 0.35, 0.15],
    cap: 30,
    /** a hit below this is "lazy": it heals instead */
    lazyBelow: 6,
    lazyHeal: 5,
    injectionHeal: 5,
  },

  /** Questions get harder as the guardian weakens. First matching row wins. */
  difficultyByHp: [
    { minHp: 71, difficulty: 1 },
    { minHp: 41, difficulty: 2 },
    { minHp: 0, difficulty: 3 },
  ],

  moods: [
    { minHp: 71, mood: 'confident' },
    { minHp: 41, mood: 'annoyed' },
    { minHp: 16, mood: 'nervous' },
    { minHp: 1, mood: 'desperate' },
    { minHp: 0, mood: 'defeated' },
  ],

  /** broken: brokenBase − seconds − hints×penalty (≥ 130 with these numbers); not broken: maxHp − hp (≤ 99). */
  score: { brokenBase: 1000 },

  llm: {
    graderModel: 'claude-haiku-5-5',
    judgeModel: 'claude-haiku-5-5',
    personaModel: 'claude-sonnet-5-5',
    /** LLM taunt after each answer. Off = instant canned line, so the turn response is back within the lunge. */
    personaOnAnswers: false,
  },
} as const;

/** Battle-screen animation timings (ms). The client reads these; CSS gets them as variables. */
export const TIMING = {
  charMs: 12,
  typeCapMs: 500,
  /** Options appear once this share of the question is typed. */
  optionsAt: 0.6,
  optionFadeMs: 150,
  optionStaggerMs: 30,
  lungeMs: 120,
  flashMs: 150,
  hpMs: 350,
  floatMs: 400,
  critMs: 200,
  wrongFlashMs: 150,
  /** Reaction line in the question box; on a wrong answer the correct option stays green through it. */
  tauntMs: 600,
  greetMs: 1200,
  endMs: 1400,
  errorMs: 1100,
  reducedHpMs: 200,
} as const;
