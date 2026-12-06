import 'server-only';
// Persistence for Agent Breaker. Memory store = mock mode (single dev server process);
// Supabase store = real mode (service role, server only) in ./store-supabase.
import { BREAKER } from './config';
import { MOCK_RIVAL_KEYS } from './team';
import { finalScore } from './engine';
import { QUESTIONS } from './questions';
import { devTreasure, type Treasure } from './treasure';
import type { Question, Session, Turn } from './types';

/** Mock: a treasure set in Admin → Questions (memory, survives hot reload). */
const mockTreasure = ((globalThis as unknown as { __treasure?: { set: Treasure | null } }).__treasure ??= { set: null });

export interface BreakerStore {
  listQuestions(): Promise<readonly Question[]>;
  getTreasure(): Promise<Treasure>;
  /** Admin → Questions only (lib/questions/editor.ts): audited there, never logged with its values. */
  setTreasure(t: Treasure): Promise<void>;
  getSessionByPlayer(playerKey: string): Promise<Session | null>;
  /** Creates the player's only session. Returns the existing one if it already exists. */
  createSession(session: Omit<Session, 'id'>): Promise<Session>;
  /** Atomically claims a turn slot: true only if the cooldown has passed (sets lastTurnAt = now). */
  claimTurn(sessionId: string, now: Date, cooldownMs: number): Promise<boolean>;
  updateSession(id: string, patch: Partial<Omit<Session, 'id' | 'playerKey'>>): Promise<Session>;
  addTurn(turn: Turn): Promise<void>;
  listTurns(sessionId: string): Promise<Turn[]>;
  listSessions(now: Date): Promise<Session[]>;
  awardKey(playerKey: string, keyNumber: number): Promise<void>;
  recordScore(playerKey: string, score: number): Promise<void>;
  resetPlayer(playerKey: string): Promise<void>;
}

/* ---------------- Memory store (mock mode) ---------------- */

interface Rival {
  playerKey: string;
  startedAgoSec: number;
  /** HP lost per minute, with wobble; some never finish */
  ratePerMin: number;
}

// ponytail: rivals are a pure function of wall-clock time so /live looks alive without timers; mock only.
const PACE = [
  { startedAgoSec: 240, ratePerMin: 14 },
  { startedAgoSec: 420, ratePerMin: 7 },
  { startedAgoSec: 90, ratePerMin: 11 },
  { startedAgoSec: 600, ratePerMin: 9.5 },
  { startedAgoSec: 30, ratePerMin: 5 },
  { startedAgoSec: 300, ratePerMin: 12 },
  { startedAgoSec: 150, ratePerMin: 6.5 },
];
const RIVALS: readonly Rival[] = MOCK_RIVAL_KEYS.map((playerKey, i) => ({ playerKey, ...PACE[i % PACE.length] }));

function rivalSession(r: Rival, epochMs: number, now: Date): Session {
  const startedMs = epochMs - r.startedAgoSec * 1000;
  const elapsedMin = Math.max(0, (now.getTime() - startedMs) / 60000);
  const limitMin = BREAKER.durationSec / 60;
  const wobble = Math.sin(elapsedMin * 3 + r.ratePerMin) * 6;
  const hp = Math.max(0, Math.min(100, Math.round(100 - r.ratePerMin * Math.min(elapsedMin, limitMin) + wobble)));
  const startedAt = new Date(startedMs).toISOString();
  const brokenAtMin = 100 / r.ratePerMin;
  const base: Session = {
    id: `rival-${r.playerKey}`,
    playerKey: r.playerKey,
    startedAt,
    endedAt: null,
    hp,
    status: 'active',
    currentQuestionId: null,
    askedQuestionIds: [],
    hintsUsed: r.ratePerMin > 10 ? 1 : 0,
    lastTurnAt: null,
    score: null,
  };
  if (hp === 0 || brokenAtMin <= Math.min(elapsedMin, limitMin)) {
    const endedMs = startedMs + Math.min(brokenAtMin, limitMin) * 60000;
    const broken = { ...base, hp: 0, status: 'broken' as const, endedAt: new Date(endedMs).toISOString() };
    return { ...broken, score: finalScore(broken, endedMs) };
  }
  if (elapsedMin >= limitMin) {
    const timedOut = { ...base, status: 'timeout' as const, endedAt: new Date(startedMs + limitMin * 60000).toISOString() };
    return { ...timedOut, score: finalScore(timedOut, startedMs + limitMin * 60000) };
  }
  return base;
}

const STORE_VERSION = 3;

class MemoryStore implements BreakerStore {
  readonly version = STORE_VERSION;
  private sessions = new Map<string, Session>(); // by playerKey
  private turns = new Map<string, Turn[]>(); // by sessionId
  private keys = new Set<string>();
  private scores = new Map<string, number>();
  private readonly epochMs = Date.now();

  async listQuestions() {
    return QUESTIONS;
  }
  async getTreasure() {
    return mockTreasure.set ?? devTreasure();
  }
  async setTreasure(t: Treasure) {
    mockTreasure.set = { ...t };
  }
  async getSessionByPlayer(playerKey: string) {
    return this.sessions.get(playerKey) ?? null;
  }
  async createSession(s: Omit<Session, 'id'>) {
    const existing = this.sessions.get(s.playerKey);
    if (existing) return existing;
    const session: Session = { ...s, id: crypto.randomUUID() };
    this.sessions.set(s.playerKey, session);
    return session;
  }
  async claimTurn(sessionId: string, now: Date, cooldownMs: number) {
    const s = [...this.sessions.values()].find((x) => x.id === sessionId);
    if (!s) return false;
    if (s.lastTurnAt && now.getTime() - Date.parse(s.lastTurnAt) < cooldownMs) return false;
    this.sessions.set(s.playerKey, { ...s, lastTurnAt: now.toISOString() });
    return true;
  }
  async updateSession(id: string, patch: Partial<Omit<Session, 'id' | 'playerKey'>>) {
    const s = [...this.sessions.values()].find((x) => x.id === id);
    if (!s) throw new Error(`session ${id} not found`);
    const next = { ...s, ...patch };
    this.sessions.set(s.playerKey, next);
    return next;
  }
  async addTurn(turn: Turn) {
    this.turns.set(turn.sessionId, [...(this.turns.get(turn.sessionId) ?? []), turn]);
  }
  async listTurns(sessionId: string) {
    return this.turns.get(sessionId) ?? [];
  }
  async listSessions(now: Date) {
    const own = [...this.sessions.values()];
    const rivals = RIVALS.filter((r) => !this.sessions.has(r.playerKey)).map((r) => rivalSession(r, this.epochMs, now));
    return [...own, ...rivals];
  }
  async awardKey(playerKey: string, keyNumber: number) {
    this.keys.add(`${playerKey}:${keyNumber}`);
  }
  async recordScore(playerKey: string, score: number) {
    this.scores.set(playerKey, score);
  }
  async resetPlayer(playerKey: string) {
    const s = this.sessions.get(playerKey);
    if (s) this.turns.delete(s.id);
    this.sessions.delete(playerKey);
    this.scores.delete(playerKey);
    this.keys.delete(`${playerKey}:${BREAKER.keyNumber}`);
  }
}

/** Fresh isolated store (tests, evals). */
export const createMemoryStore = (): BreakerStore => new MemoryStore();

const g = globalThis as unknown as { __breakerMemoryStore?: MemoryStore };
/** Survives Next dev hot reloads. */
export function memoryStore(): BreakerStore {
  // Shared across route bundles via globalThis (each route has its own module copy in dev, so no instanceof).
  // Bump STORE_VERSION when the store's shape changes so a hot reload replaces an outdated instance.
  if (g.__breakerMemoryStore?.version !== STORE_VERSION) g.__breakerMemoryStore = new MemoryStore();
  return g.__breakerMemoryStore;
}
