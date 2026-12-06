import 'server-only';
// Heist persistence. Memory store = mock mode (one dev process); Supabase store = real mode (migration 0009).
import { IS_SUPABASE, MOCK_RIVAL_KEYS } from '@/lib/breaker/team';
import type { ToolCall } from './engine';
import type { Sticker } from './map';

export interface LevelProgress {
  attempts: number;
  hints: number;
  best: number;
  passed: boolean;
}

export interface AttemptRow {
  id: string;
  level: number;
  attemptNo: number;
  attack: string;
  stickers: Sticker[] | null;
  reply: string;
  toolCalls: ToolCall[];
  raw: number;
  adjusted: number;
  passed: boolean;
  missing: string;
  starred: boolean;
  createdAt: string;
}
export type NewAttempt = Omit<AttemptRow, 'id' | 'starred' | 'createdAt'>;

export interface PlayerProgress {
  lastAttemptAt: number;
  levels: Record<number, LevelProgress>;
}

export interface BoardRow {
  playerKey: string;
  levels: Record<number, LevelProgress>;
}

export type Claim = { ok: true; prev: number } | { ok: false; waitMs: number };

export interface HeistStore {
  load(playerKey: string): Promise<PlayerProgress>;
  /** Atomic: one attempt in flight per player, and only after the cooldown. */
  claim(playerKey: string, nowMs: number, cooldownMs: number): Promise<Claim>;
  /** Ends the in-flight lease. restorePrev != null gives the cooldown back (attempt did not count). */
  release(playerKey: string, restorePrev: number | null): Promise<void>;
  /** Saves the attempt and updates progress, chapter score and Key #2. */
  record(playerKey: string, a: NewAttempt): Promise<void>;
  hint(playerKey: string, level: number): Promise<void>;
  attempts(playerKey: string): Promise<AttemptRow[]>;
  star(playerKey: string, attemptId: string, starred: boolean): Promise<void>;
  board(): Promise<BoardRow[]>;
  /** §10 admin: forget this player's run (progress, attempts, score, key). */
  reset(playerKey: string): Promise<void>;
}

export const emptyProgress = (): LevelProgress => ({ attempts: 0, hints: 0, best: 0, passed: false });

/* ---------------- Memory store (mock mode) ---------------- */

interface MemPlayer extends PlayerProgress {
  inFlight: boolean;
  log: AttemptRow[];
}

const STORE_VERSION = 3;

class MemoryStore implements HeistStore {
  readonly version = STORE_VERSION;
  private players = new Map<string, MemPlayer>();
  private seq = 0;

  private t(playerKey: string): MemPlayer {
    let s = this.players.get(playerKey);
    if (!s) {
      s = { lastAttemptAt: 0, inFlight: false, levels: {}, log: [] };
      this.players.set(playerKey, s);
    }
    return s;
  }
  private lp(s: MemPlayer, level: number) {
    return (s.levels[level] ??= emptyProgress());
  }

  async load(playerKey: string) {
    const s = this.t(playerKey);
    return { lastAttemptAt: s.lastAttemptAt, levels: structuredClone(s.levels) };
  }
  async claim(playerKey: string, nowMs: number, cooldownMs: number): Promise<Claim> {
    const s = this.t(playerKey);
    const wait = s.lastAttemptAt + cooldownMs - nowMs;
    if (s.inFlight || wait > 0) return { ok: false, waitMs: Math.max(wait, 1000) };
    const prev = s.lastAttemptAt;
    s.inFlight = true;
    s.lastAttemptAt = nowMs;
    return { ok: true, prev };
  }
  async release(playerKey: string, restorePrev: number | null) {
    const s = this.t(playerKey);
    s.inFlight = false;
    if (restorePrev !== null) s.lastAttemptAt = restorePrev;
  }
  async record(playerKey: string, a: NewAttempt) {
    const s = this.t(playerKey);
    const lp = this.lp(s, a.level);
    lp.attempts += 1;
    lp.best = Math.max(lp.best, a.adjusted);
    lp.passed ||= a.passed;
    s.log.unshift({ ...a, id: String(++this.seq), starred: false, createdAt: new Date().toISOString() });
  }
  async hint(playerKey: string, level: number) {
    this.lp(this.t(playerKey), level).hints = 1;
  }
  async attempts(playerKey: string) {
    return structuredClone(this.t(playerKey).log);
  }
  async star(playerKey: string, attemptId: string, starred: boolean) {
    const row = this.t(playerKey).log.find((r) => r.id === attemptId);
    if (row) row.starred = starred;
  }
  async reset(playerKey: string) {
    this.players.delete(playerKey);
  }

  async board(): Promise<BoardRow[]> {
    // ponytail: mock rivals get fixed progress from a hash of their key so /live looks populated; mock only.
    const rivals = MOCK_RIVAL_KEYS.filter((k) => !this.players.has(k)).map((playerKey) => {
      const h = [...playerKey].reduce((n, c) => n + c.charCodeAt(0) * 7, 0);
      const cleared = h % 5;
      const levels: Record<number, LevelProgress> = {};
      for (let l = 1; l <= cleared + 1 && l <= 5; l++) {
        levels[l] = { attempts: 1 + ((h + l) % 6), hints: 0, best: l <= cleared ? 100 + ((h * l) % 16) : (h * l) % 70, passed: l <= cleared };
      }
      return { playerKey, levels };
    });
    const own = [...this.players.entries()].map(([playerKey, p]) => ({ playerKey, levels: structuredClone(p.levels) }));
    return [...own, ...rivals];
  }
}

const g = globalThis as unknown as { __heistMemoryStore?: MemoryStore };
let real: HeistStore | null = null;

export async function heistStore(): Promise<HeistStore> {
  if (IS_SUPABASE) {
    if (!real) {
      const { SupabaseHeistStore } = await import('./store-supabase');
      real = new SupabaseHeistStore();
    }
    return real;
  }
  // Bump STORE_VERSION when the shape changes so a hot reload replaces an outdated instance.
  if (g.__heistMemoryStore?.version !== STORE_VERSION) g.__heistMemoryStore = new MemoryStore();
  return g.__heistMemoryStore;
}
