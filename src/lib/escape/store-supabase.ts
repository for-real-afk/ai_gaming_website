import 'server-only';
// Real-mode escape store (migration 0010). Service role: server code only.
import { serviceClient } from '@/lib/breaker/store-supabase';
import { ESCAPE } from './config';
import type { EscapeEvent, EscapeSession, EventType } from './engine';
import type { EscapeStore, LockResult } from './store';

const COLS = 'id, player_email, started_at, ended_at, total_sec, room_sec, room, room_started_at, question_id, status, penalty_sec, wrong, hints_total, hints_this_room, rooms_cleared, seen, score';

interface Row {
  id: string;
  player_email: string;
  started_at: string;
  ended_at: string | null;
  total_sec: number;
  room_sec: number;
  room: number;
  room_started_at: string;
  question_id: string;
  status: EscapeSession['status'];
  penalty_sec: number;
  wrong: number;
  hints_total: number;
  hints_this_room: number;
  rooms_cleared: number;
  seen: string[] | null;
  score: number | null;
}

const ms = (iso: string) => Date.parse(iso);
const iso = (t: number) => new Date(t).toISOString();

const toSession = (r: Row): EscapeSession => ({
  id: r.id,
  playerKey: r.player_email,
  startedAt: ms(r.started_at),
  endedAt: r.ended_at ? ms(r.ended_at) : null,
  totalSec: r.total_sec,
  roomSec: r.room_sec,
  room: r.room,
  roomStartedAt: ms(r.room_started_at),
  questionId: r.question_id,
  status: r.status,
  penaltySec: r.penalty_sec,
  wrong: r.wrong,
  hintsTotal: r.hints_total,
  hintsThisRoom: r.hints_this_room,
  roomsCleared: r.rooms_cleared,
  seen: r.seen ?? [],
  score: r.score,
});

const toRow = (s: EscapeSession): Row => ({
  id: s.id,
  player_email: s.playerKey,
  started_at: iso(s.startedAt),
  ended_at: s.endedAt ? iso(s.endedAt) : null,
  total_sec: s.totalSec,
  room_sec: s.roomSec,
  room: s.room,
  room_started_at: iso(s.roomStartedAt),
  question_id: s.questionId,
  status: s.status,
  penalty_sec: s.penaltySec,
  wrong: s.wrong,
  hints_total: s.hintsTotal,
  hints_this_room: s.hintsThisRoom,
  rooms_cleared: s.roomsCleared,
  seen: s.seen,
  score: s.score,
});

function check(error: { message: string } | null, what: string) {
  if (error) throw new Error(`escape ${what}: ${error.message}`);
}

export class SupabaseEscapeStore implements EscapeStore {
  private db = serviceClient();

  async get(playerKey: string) {
    const { data, error } = await this.db.from('escape_sessions').select(COLS).eq('player_email', playerKey).maybeSingle();
    check(error, 'get');
    return data ? toSession(data as Row) : null;
  }

  async create(s: EscapeSession) {
    const { error } = await this.db.from('escape_sessions').upsert(toRow(s), { onConflict: 'player_email', ignoreDuplicates: true });
    check(error, 'create');
    return (await this.get(s.playerKey))!;
  }

  async save(s: EscapeSession) {
    // player_email never changes; lock columns are owned by the lock RPCs.
    const { id, player_email: _player, ...rest } = toRow(s);
    void _player;
    const { error } = await this.db.from('escape_sessions').update(rest).eq('id', id);
    check(error, 'save');
  }

  async addEvents(sessionId: string, events: EscapeEvent[]) {
    if (!events.length) return;
    const { error } = await this.db
      .from('escape_events')
      .insert(events.map((e) => ({ session_id: sessionId, at: iso(e.at), type: e.type, room: e.room, by_name: e.by, payload: e.payload })));
    check(error, 'events insert');
  }

  async events(sessionId: string): Promise<EscapeEvent[]> {
    const { data, error } = await this.db.from('escape_events').select('at, type, room, by_name, payload').eq('session_id', sessionId).order('at').order('id');
    check(error, 'events');
    return ((data ?? []) as { at: string; type: EventType; room: number; by_name: string | null; payload: Record<string, unknown> }[]).map((e) => ({
      at: ms(e.at),
      type: e.type,
      room: e.room,
      by: e.by_name,
      payload: e.payload ?? {},
    }));
  }

  async lock(sessionId: string, by: string, key: string, now: number): Promise<LockResult> {
    const { data, error } = await this.db.rpc('escape_lock', {
      p_session_id: sessionId,
      p_by: by,
      p_key: key,
      p_now: iso(now),
      p_ttl_ms: ESCAPE.lockTtlMs,
      p_debounce_ms: ESCAPE.debounceMs,
    });
    check(error, 'lock');
    const r = data as { ok: boolean; by?: string; same?: boolean };
    return r.ok ? { ok: true } : { ok: false, by: r.by ?? '', same: Boolean(r.same) };
  }

  async unlock(sessionId: string, key: string, now: number) {
    const { error } = await this.db.rpc('escape_unlock', { p_session_id: sessionId, p_key: key, p_now: iso(now) });
    check(error, 'unlock');
  }

  async holder(sessionId: string, now: number) {
    const { data, error } = await this.db.from('escape_sessions').select('lock_by, lock_key, lock_until').eq('id', sessionId).maybeSingle();
    check(error, 'holder');
    const r = data as { lock_by: string | null; lock_key: string | null; lock_until: string | null } | null;
    return r?.lock_by && r.lock_until && ms(r.lock_until) > now && !r.lock_key?.startsWith('#') ? r.lock_by : null;
  }

  async all() {
    const { data, error } = await this.db.from('live_escape_sessions').select(COLS); // /live: test rows hidden (0025)
    check(error, 'all');
    return ((data ?? []) as Row[]).map(toSession);
  }

  async finish(s: EscapeSession) {
    const { error } = await this.db.rpc('escape_finish', { p_player_email: s.playerKey, p_score: s.score ?? 0, p_escaped: s.status === 'escaped' });
    check(error, 'finish');
  }

  async reset(playerKey: string) {
    const { error } = await this.db.from('escape_sessions').delete().eq('player_email', playerKey);
    check(error, 'reset');
  }
}
