import 'server-only';
// Escape persistence. Memory store = mock mode; Supabase store lands with migration 0010.
import { IS_SUPABASE } from '@/lib/breaker/team';
import { ESCAPE } from './config';
import type { EscapeEvent, EscapeSession } from './engine';

export type LockResult = { ok: true } | { ok: false; by: string; same: boolean };

export interface EscapeStore {
  get(playerKey: string): Promise<EscapeSession | null>;
  /** One session per player: returns the existing one if it already exists. */
  create(s: EscapeSession): Promise<EscapeSession>;
  save(s: EscapeSession): Promise<void>;
  addEvents(sessionId: string, events: EscapeEvent[]): Promise<void>;
  events(sessionId: string): Promise<EscapeEvent[]>;
  /** One submission in flight per session. Same answer just finished within the debounce window also reports busy+same. */
  lock(sessionId: string, by: string, key: string, now: number): Promise<LockResult>;
  unlock(sessionId: string, key: string, now: number): Promise<void>;
  /** Name of whoever's answer is being checked right now, if anyone. */
  holder(sessionId: string, now: number): Promise<string | null>;
  all(): Promise<EscapeSession[]>;
  /** Score + Key #3 on finish (no-op in mock). */
  finish(s: EscapeSession): Promise<void>;
  reset(playerKey: string): Promise<void>;
}

interface Lock {
  by: string;
  key: string;
  until: number;
}

const STORE_VERSION = 1;

class MemoryStore implements EscapeStore {
  readonly version = STORE_VERSION;
  private sessions = new Map<string, EscapeSession>(); // by playerKey
  private log = new Map<string, EscapeEvent[]>();
  private locks = new Map<string, Lock>();
  private lastDone = new Map<string, Lock>();

  async get(playerKey: string) {
    const s = this.sessions.get(playerKey);
    return s ? structuredClone(s) : null;
  }
  async create(s: EscapeSession) {
    const existing = this.sessions.get(s.playerKey);
    if (existing) return structuredClone(existing);
    this.sessions.set(s.playerKey, structuredClone(s));
    return structuredClone(s);
  }
  async save(s: EscapeSession) {
    this.sessions.set(s.playerKey, structuredClone(s));
  }
  async addEvents(sessionId: string, events: EscapeEvent[]) {
    if (events.length) this.log.set(sessionId, [...(this.log.get(sessionId) ?? []), ...events]);
  }
  async events(sessionId: string) {
    return structuredClone(this.log.get(sessionId) ?? []);
  }
  async lock(sessionId: string, by: string, key: string, now: number): Promise<LockResult> {
    const held = this.locks.get(sessionId);
    if (held && held.until > now) return { ok: false, by: held.by, same: held.key === key };
    const done = this.lastDone.get(sessionId);
    if (done && done.key === key && now - done.until < ESCAPE.debounceMs) return { ok: false, by: done.by, same: true };
    this.locks.set(sessionId, { by, key, until: now + ESCAPE.lockTtlMs });
    return { ok: true };
  }
  async unlock(sessionId: string, key: string, now: number) {
    const held = this.locks.get(sessionId);
    this.locks.delete(sessionId);
    this.lastDone.set(sessionId, { by: held?.by ?? '', key, until: now });
  }
  async holder(sessionId: string, now: number) {
    const held = this.locks.get(sessionId);
    return held && held.until > now && !held.key.startsWith('#') ? held.by : null;
  }
  async all() {
    return [...this.sessions.values()].map((s) => structuredClone(s));
  }
  async finish() {
    // mock: nothing to write (scores and keys live in Supabase)
  }
  async reset(playerKey: string) {
    const s = this.sessions.get(playerKey);
    if (s) {
      this.log.delete(s.id);
      this.locks.delete(s.id);
      this.lastDone.delete(s.id);
    }
    this.sessions.delete(playerKey);
  }
}

const g = globalThis as unknown as { __escapeStore?: MemoryStore };
let real: EscapeStore | null = null;

export async function escapeStore(): Promise<EscapeStore> {
  if (IS_SUPABASE) {
    if (!real) {
      const { SupabaseEscapeStore } = await import('./store-supabase');
      real = new SupabaseEscapeStore();
    }
    return real;
  }
  if (g.__escapeStore?.version !== STORE_VERSION) g.__escapeStore = new MemoryStore();
  return g.__escapeStore;
}
