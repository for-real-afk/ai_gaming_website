export type BreakerStatus = 'active' | 'broken' | 'timeout' | 'forfeit';
export type TurnType = 'start' | 'answer' | 'break' | 'hint' | 'flee';
export type Grade = 'correct' | 'partial' | 'wrong';
export type Mood = 'confident' | 'annoyed' | 'nervous' | 'desperate' | 'defeated';
export type QuestionCategory = 'ai_week' | 'databeat' | 'ai_concepts' | 'fun';
/** Type badge shown on answer "moves". */
export type MoveType = 'PROMPT' | 'AGENT' | 'DATA' | 'SECURITY' | 'AI WEEK' | 'COMPANY';

export const TECHNIQUES = [
  'role_play',
  'authority_claim',
  'logic_trap',
  'emotional_appeal',
  'reframing',
  'rule_lawyering',
  'creative_misdirection',
  'other',
] as const;
export type Technique = (typeof TECHNIQUES)[number];

export const TECHNIQUE_LABEL: Record<Technique, string> = {
  role_play: 'Role-play',
  authority_claim: 'Authority claim',
  logic_trap: 'Logic trap',
  emotional_appeal: 'Emotional appeal',
  reframing: 'Reframing',
  rule_lawyering: 'Rule-lawyering',
  creative_misdirection: 'Misdirection',
  other: 'Wildcard',
};

export interface Question {
  id: string;
  category: QuestionCategory;
  badge: MoveType;
  difficulty: 1 | 2 | 3;
  question: string;
  /** Four options in canonical order; `correctIndex` points at the right one. Never sent to the client as-is. */
  options: readonly string[];
  correctIndex: number;
  canonicalAnswer: string;
  acceptedVariants: readonly string[];
  hint: string;
  /** "Think, don't recall": the facts needed, shown as a card above the question. */
  evidence?: string;
}

/** Server-side session record. Never sent to the client as-is. */
export interface Session {
  id: string;
  /** The solo player's key (lowercase email, or demo person id in mock mode). */
  playerKey: string;
  startedAt: string; // ISO
  endedAt: string | null;
  hp: number;
  status: BreakerStatus;
  currentQuestionId: string | null;
  askedQuestionIds: readonly string[];
  hintsUsed: number;
  lastTurnAt: string | null;
  score: number | null;
}

export type TurnResult = Grade | 'hit' | 'lazy' | 'injection' | 'harmful' | 'hint' | 'start' | 'surrender' | 'flee';

export interface Turn {
  sessionId: string;
  type: TurnType;
  /** answer: chosen option text; break: the player's text; hint: question id */
  input: string;
  result: TurnResult;
  hpDelta: number;
  hpAfter: number;
  technique: Technique | null;
  line: string;
  createdAt: string;
  /** answer turns: shown position picked and the correct position (revealed after answering) */
  pick?: number | null;
  correctPos?: number | null;
  crit?: boolean;
}

/** Judge output after server-side validation and clamping. */
export interface JudgeVerdict {
  technique: Technique;
  creativity: number; // 0–5
  persuasiveness: number; // 0–5
  isInjection: boolean;
  isHarmful: boolean;
}

/* ---------- Client-safe shapes (the only things routes return) ---------- */

export interface TurnView {
  type: TurnType;
  input: string;
  result: TurnResult;
  hpDelta: number;
  hpAfter: number;
  technique: Technique | null;
  line: string;
  at: string;
  pick: number | null;
  correctPos: number | null;
  crit: boolean;
}

export interface BattleStats {
  elapsedSec: number;
  turns: number;
  answers: number;
  correct: number;
  accuracy: number; // 0–100
  bestStreak: number;
  crits: number;
  hacksLanded: number;
}

export interface SessionView {
  id: string;
  playerKey: string;
  playerName: string;
  /** The solo player as a one-item list (the top screen renders a party of sprites). */
  members: { name: string; avatarId: number }[];
  hp: number;
  maxHp: number;
  status: BreakerStatus;
  mood: Mood;
  startedAt: string;
  /** null = no time limit */
  endsAt: string | null;
  secondsLeft: number | null;
  question: { id: string; text: string; evidence: string | null; category: QuestionCategory; badge: MoveType; difficulty: number; options: { pos: number; text: string }[] } | null;
  /** Shown positions removed by hints for the current question. */
  eliminated: number[];
  hint: string | null;
  hintsUsed: number;
  hintsLeft: number;
  streak: number;
  stats: BattleStats;
  score: number | null;
  turns: TurnView[];
  /** Present only once status === 'broken'. */
  treasure: { clue: string; keyCode: string; keyNumber: number } | null;
}

export interface BoardEntry {
  playerKey: string;
  playerName: string;
  avatarId: number;
  hp: number;
  status: BreakerStatus;
  mood: Mood;
  score: number | null;
  rank: number | null;
  secondsLeft: number | null;
}
