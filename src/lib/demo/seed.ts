// Preview-only fake data. Replaced by Supabase reads once the schema is applied.
import { SCORED } from '../event';
import type { HeistResult } from '../points';
import type { Department, Person, Score, Team, TeamType } from '../types';

/** The "logged-in" person for the preview. */
export const DEMO_ME = 'u12';
/** Preview: Mon–Thu have scores, Thu is still in progress, Fri has not happened. */
export const DEMO_SCORED_THROUGH_DAY = 4;

const NAMES = [
  'Aarav Mehta', 'Priya Nair', 'Rohan Kulkarni', 'Sneha Iyer', 'Vikram Rao', 'Ananya Desai',
  'Kabir Shah', 'Meera Pillai', 'Arjun Bhat', 'Isha Kapoor', 'Nikhil Joshi', 'Tara Fernandes',
  'Siddharth Menon', 'Kavya Reddy', 'Dev Malhotra', 'Zoya Khan', 'Rahul Verma', 'Neha Gupta',
  'Aditya Saxena', 'Pooja Shetty', 'Karan Chawla', 'Riya Banerjee', 'Manav Sethi', 'Diya Krishnan',
  'Yash Agarwal', 'Sara D’Souza', 'Omkar Patil', 'Lavanya Rao', 'Imran Qureshi', 'Nisha Thomas',
] as const;

const DEPTS: readonly Department[] = ['Engineering', 'Delivery', 'Sales', 'Finance', 'HR', 'Ops', 'Engineering', 'Delivery', 'Other'];

/** Fake people's email domain (supabase/seed.sql and the dev allowlist). */
export const DEMO_EMAIL_DOMAIN = 'databeat.example';
/** "Sara D’Souza" → "sara.dsouza@databeat.example". */
export const demoEmail = (name: string): string =>
  `${name.toLowerCase().normalize('NFKD').replace(/[^a-z ]/g, '').trim().replace(/\s+/g, '.')}@${DEMO_EMAIL_DOMAIN}`;

export const PEOPLE: readonly Person[] = NAMES.map((name, i) => ({
  id: `u${String(i + 1).padStart(2, '0')}`,
  name,
  department: DEPTS[i % DEPTS.length],
  avatarId: (i * 5) % 48,
}));

function makeTeams(type: TeamType, names: readonly string[], pick: (i: number) => number, avatarOffset: number): Team[] {
  return names.map((name, k) => ({
    id: `${type}-${k + 1}`,
    name,
    type,
    avatarId: (avatarOffset + k * 7) % 48,
    memberIds: PEOPLE.filter((_, i) => pick(i) === k).map((p) => p.id),
  }));
}

export const TEAMS: readonly Team[] = [
  ...makeTeams('build_lab', ['Null Pointers', 'Context Window', 'Token Ring', 'Latent Space', 'Chain of Thought'], (i) => i % 5, 3),
  ...makeTeams('trivia', ['Beat Droppers', 'Quiz Kids', 'Backprop', 'Overfitters', 'Few-Shot Five'], (i) => Math.floor(i / 6), 11),
  ...makeTeams('escape_room', ['Lock & Key', 'Exit Strategy', 'Escape Velocity', 'Red Herrings', 'Breakout', 'Hidden Layer'], (i) => i % 6, 20),
];

/** Small seeded PRNG (mulberry32) so server and client render the same seed. */
function rng(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickSome<T>(items: readonly T[], n: number, rand: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, n);
}

interface ScoreSpec {
  count: number;
  min: number;
  max: number;
  step: number;
}

// Solo game nights (preview data). Breaker: < 100 not broken, ≥ 100 broken. Escape: 100×rooms if trapped, ≥ 800 if escaped.
const SPECS: Record<string, ScoreSpec> = {
  'agent-breaker': { count: 20, min: 20, max: 900, step: 10 },
  'honeyhollow-heist': { count: 18, min: 40, max: 580, step: 5 },
  'escape-room': { count: 16, min: 100, max: 2600, step: 100 },
};

/** Preview Heist progress consistent with the chapter score (a passed level scores 100–130). */
const demoHeist = (value: number): HeistResult => ({
  coreCleared: Math.min(3, Math.floor(value / 105)),
  bonusCleared: value > 330 ? Math.min(2, Math.floor((value - 330) / 110)) : 0,
  bestSum: value,
});

/** Preview time a score was reached: the game's day, 21:30 IST plus up to ~18 hours. */
const demoAt = (dayNumber: number, rand: () => number) =>
  new Date(Date.parse(`${ACTIVITY_DATE(dayNumber)}T16:00:00Z`) + Math.floor(rand() * 18 * 60) * 60_000).toISOString();
/** Preview finish time of a daily challenge: 11:00 IST plus 7 minutes per attempt (no rand: keeps the demo RNG stream). */
const challengeAt = (dayNumber: number, n: number) => new Date(Date.parse(`${ACTIVITY_DATE(dayNumber)}T05:30:00Z`) + n * 7 * 60_000).toISOString();
const ACTIVITY_DATE = (dayNumber: number) => `2026-12-${String(6 + dayNumber).padStart(2, '0')}`;

/** A finished daily challenge (dayNumber 1–4) and the points it scored. */
export interface ChallengeScore {
  dayNumber: number;
  userId: string;
  points: number;
  /** When the attempt finished (ISO): equal scores rank by who finished first. */
  at: string;
}

export interface DemoState {
  scores: readonly Score[];
  challengeScores: readonly ChallengeScore[];
}

export function initialState(): DemoState {
  const rand = rng(42);
  const scores: Score[] = [];
  for (const a of SCORED) {
    const spec = SPECS[a.id];
    if (!spec || a.dayNumber === null || a.dayNumber > DEMO_SCORED_THROUGH_DAY) continue;
    const steps = Math.floor((spec.max - spec.min) / spec.step);
    for (const p of pickSome(PEOPLE, spec.count, rand)) {
      const value = spec.min + Math.floor(rand() * (steps + 1)) * spec.step;
      scores.push({
        activityId: a.id,
        participantId: p.id,
        kind: 'user',
        value,
        at: demoAt(a.dayNumber, rand),
        ...(a.id === 'honeyhollow-heist' ? { heist: demoHeist(value) } : {}),
      });
    }
  }
  // Force one visible tie on score so the "earlier time wins" rule shows up in the preview.
  const heist = scores.filter((s) => s.activityId === 'honeyhollow-heist').sort((a, b) => b.value - a.value);
  const tied = new Set([heist[2], heist[3]]);
  const withTie = scores.map((s) => (tied.has(s) ? { ...s, value: heist[2].value, heist: demoHeist(heist[2].value) } : s));

  const challengeScores: ChallengeScore[] = [];
  for (let day = 1; day <= Math.min(4, DEMO_SCORED_THROUGH_DAY); day++) {
    for (const p of PEOPLE) {
      // The demo user starts with none: they play the real challenge flow in the preview.
      if (p.id !== DEMO_ME && rand() < 0.7) challengeScores.push({ dayNumber: day, userId: p.id, points: 12 + Math.floor(rand() * 10) * 5, at: challengeAt(day, challengeScores.length) }); // 12–57 of 60
    }
  }
  return { scores: withTie, challengeScores };
}
