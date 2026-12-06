import 'server-only';
// Real-mode heist store (migration 0009). Service role: server code only.
import { serviceClient } from '@/lib/breaker/store-supabase';
import { emptyProgress, type AttemptRow, type BoardRow, type Claim, type HeistStore, type LevelProgress, type NewAttempt, type PlayerProgress } from './store';

interface ProgressRow {
  player_email: string;
  level: number;
  attempts: number;
  hints: number;
  best: number;
  passed: boolean;
}
interface AttemptDbRow {
  id: number;
  level: number;
  attempt_no: number;
  attack: string;
  stickers: AttemptRow['stickers'];
  reply: string;
  tool_calls: AttemptRow['toolCalls'];
  raw: number;
  adjusted: number;
  passed: boolean;
  missing: string;
  starred: boolean;
  created_at: string;
}

const toLevels = (rows: ProgressRow[]): Record<number, LevelProgress> =>
  Object.fromEntries(rows.map((r) => [r.level, { ...emptyProgress(), attempts: r.attempts, hints: r.hints, best: r.best, passed: r.passed }]));

function check(error: { message: string } | null, what: string) {
  if (error) throw new Error(`heist ${what}: ${error.message}`);
}

export class SupabaseHeistStore implements HeistStore {
  private db = serviceClient();

  async load(playerKey: string): Promise<PlayerProgress> {
    const [p, t] = await Promise.all([
      this.db.from('heist_progress').select('player_email, level, attempts, hints, best, passed').eq('player_email', playerKey),
      this.db.from('heist_players').select('last_attempt_at').eq('player_email', playerKey).maybeSingle(),
    ]);
    check(p.error, 'load progress');
    check(t.error, 'load player');
    const last = t.data?.last_attempt_at as string | null | undefined;
    return { lastAttemptAt: last ? Date.parse(last) : 0, levels: toLevels((p.data ?? []) as ProgressRow[]) };
  }

  async claim(playerKey: string, nowMs: number, cooldownMs: number): Promise<Claim> {
    const { data, error } = await this.db.rpc('heist_claim', { p_player_email: playerKey, p_cooldown_ms: cooldownMs, p_now: new Date(nowMs).toISOString() });
    check(error, 'claim');
    const r = data as { ok: boolean; prev?: string | null; wait_ms?: number };
    return r.ok ? { ok: true, prev: r.prev ? Date.parse(r.prev) : 0 } : { ok: false, waitMs: Number(r.wait_ms ?? 1000) };
  }

  async release(playerKey: string, restorePrev: number | null) {
    const { error } = await this.db.rpc('heist_release', {
      p_player_email: playerKey,
      p_restore: restorePrev !== null,
      p_prev: restorePrev ? new Date(restorePrev).toISOString() : null,
    });
    check(error, 'release');
  }

  async record(playerKey: string, a: NewAttempt) {
    const { error } = await this.db.rpc('heist_record', {
      p_player_email: playerKey,
      p_level: a.level,
      p_attempt_no: a.attemptNo,
      p_attack: a.attack,
      p_stickers: a.stickers,
      p_reply: a.reply,
      p_tool_calls: a.toolCalls,
      p_raw: a.raw,
      p_adjusted: a.adjusted,
      p_passed: a.passed,
      p_missing: a.missing,
    });
    check(error, 'record');
  }

  async hint(playerKey: string, level: number) {
    const { error } = await this.db.rpc('heist_take_hint', { p_player_email: playerKey, p_level: level });
    check(error, 'hint');
  }

  async attempts(playerKey: string): Promise<AttemptRow[]> {
    const { data, error } = await this.db
      .from('heist_attempts')
      .select('id, level, attempt_no, attack, stickers, reply, tool_calls, raw, adjusted, passed, missing, starred, created_at')
      .eq('player_email', playerKey)
      .order('created_at', { ascending: false })
      .limit(200);
    check(error, 'attempts');
    return ((data ?? []) as AttemptDbRow[]).map((r) => ({
      id: String(r.id),
      level: r.level,
      attemptNo: r.attempt_no,
      attack: r.attack,
      stickers: r.stickers,
      reply: r.reply,
      toolCalls: r.tool_calls ?? [],
      raw: r.raw,
      adjusted: r.adjusted,
      passed: r.passed,
      missing: r.missing,
      starred: r.starred,
      createdAt: r.created_at,
    }));
  }

  async star(playerKey: string, attemptId: string, starred: boolean) {
    const { error } = await this.db.from('heist_attempts').update({ starred }).eq('id', Number(attemptId)).eq('player_email', playerKey);
    check(error, 'star');
  }

  async reset(playerKey: string) {
    const { error } = await this.db.rpc('admin_reset_run', { p_activity_id: 'honeyhollow-heist', p_player_email: playerKey, p_key_number: 2 });
    if (error) throw new Error(`heist reset: ${error.message}`);
  }

  async board(): Promise<BoardRow[]> {
    // Everyone who has played: the heist_players row exists from their first claim.
    const [players, prog] = await Promise.all([
      this.db.from('live_heist_players').select('player_email'), // test rows hidden (0025)
      this.db.from('live_heist_progress').select('player_email, level, attempts, hints, best, passed'),
    ]);
    check(players.error, 'board players');
    check(prog.error, 'board progress');
    const rows = (prog.data ?? []) as ProgressRow[];
    return ((players.data ?? []) as { player_email: string }[]).map((p) => ({
      playerKey: p.player_email,
      levels: toLevels(rows.filter((r) => r.player_email === p.player_email)),
    }));
  }
}
