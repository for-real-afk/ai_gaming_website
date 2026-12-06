import 'server-only';
// Real-mode store. Uses the SERVICE ROLE key: bypasses RLS, so it lives only in server code.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { BreakerStore } from './store';
import type { Treasure } from './treasure';
import type { BreakerStatus, MoveType, Question, QuestionCategory, Session, Technique, Turn, TurnResult, TurnType } from './types';
import { BREAKER } from './config';

let admin: SupabaseClient | null = null;
export function serviceClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing');
  admin ??= createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return admin;
}

interface SessionRow {
  id: string;
  player_email: string;
  started_at: string;
  ended_at: string | null;
  hp: number;
  status: BreakerStatus;
  current_question_id: string | null;
  asked_question_ids: string[] | null;
  hints_used: number;
  last_turn_at: string | null;
  score: number | null;
}

const toSession = (r: SessionRow): Session => ({
  id: r.id,
  playerKey: r.player_email,
  startedAt: r.started_at,
  endedAt: r.ended_at,
  hp: r.hp,
  status: r.status,
  currentQuestionId: r.current_question_id,
  askedQuestionIds: r.asked_question_ids ?? [],
  hintsUsed: r.hints_used,
  lastTurnAt: r.last_turn_at,
  score: r.score === null ? null : Number(r.score),
});

function fromPatch(p: Partial<Omit<Session, 'id' | 'playerKey'>>): Record<string, unknown> {
  const map: Record<string, string> = {
    startedAt: 'started_at',
    endedAt: 'ended_at',
    hp: 'hp',
    status: 'status',
    currentQuestionId: 'current_question_id',
    askedQuestionIds: 'asked_question_ids',
    hintsUsed: 'hints_used',
    lastTurnAt: 'last_turn_at',
    score: 'score',
  };
  return Object.fromEntries(Object.entries(p).map(([k, v]) => [map[k] ?? k, v]));
}

function must<T>(data: T | null, error: { message: string } | null, what: string): T {
  if (error) throw new Error(`${what}: ${error.message}`);
  if (data === null) throw new Error(`${what}: no data`);
  return data;
}

class SupabaseStore implements BreakerStore {
  private get db() {
    return serviceClient();
  }

  async listQuestions(): Promise<Question[]> {
    const { data, error } = await this.db
      .from('breaker_questions')
      .select('id, category, badge, difficulty, question, canonical_answer, accepted_variants, options, correct_index, hint');
    return must(data, error, 'questions').map((r) => ({
      id: r.id as string,
      category: r.category as QuestionCategory,
      badge: r.badge as MoveType,
      difficulty: r.difficulty as 1 | 2 | 3,
      question: r.question as string,
      options: (r.options as string[] | null) ?? [r.canonical_answer as string],
      correctIndex: (r.correct_index as number | null) ?? 0,
      canonicalAnswer: r.canonical_answer as string,
      acceptedVariants: [r.canonical_answer as string, ...((r.accepted_variants as string[] | null) ?? [])],
      hint: (r.hint as string) ?? '',
    }));
  }

  async getTreasure(): Promise<Treasure> {
    const { data, error } = await this.db.from('breaker_treasure').select('clue, key_code').single();
    const row = must(data, error, 'treasure');
    return { clue: row.clue as string, keyCode: row.key_code as string };
  }

  async setTreasure(t: Treasure): Promise<void> {
    const { error } = await this.db.from('breaker_treasure').upsert({ id: true, clue: t.clue, key_code: t.keyCode });
    if (error) throw new Error(`treasure: ${error.message}`);
  }

  async getSessionByPlayer(playerKey: string) {
    const { data, error } = await this.db.from('breaker_sessions').select('*').eq('player_email', playerKey).maybeSingle();
    if (error) throw new Error(`session: ${error.message}`);
    return data ? toSession(data as SessionRow) : null;
  }

  async createSession(s: Omit<Session, 'id'>) {
    const { data, error } = await this.db
      .from('breaker_sessions')
      .upsert({ player_email: s.playerKey, ...fromPatch(s) }, { onConflict: 'player_email', ignoreDuplicates: true })
      .select('*')
      .maybeSingle();
    if (error) throw new Error(`create session: ${error.message}`);
    if (data) return toSession(data as SessionRow);
    const existing = await this.getSessionByPlayer(s.playerKey);
    if (!existing) throw new Error('create session: race lost and no row');
    return existing;
  }

  async claimTurn(sessionId: string, now: Date, cooldownMs: number) {
    const { data, error } = await this.db.rpc('breaker_claim_turn', { p_session_id: sessionId, p_cooldown_ms: cooldownMs, p_now: now.toISOString() });
    if (error) throw new Error(`claim turn: ${error.message}`);
    return data === true;
  }

  async updateSession(id: string, patch: Partial<Omit<Session, 'id' | 'playerKey'>>) {
    const { data, error } = await this.db.from('breaker_sessions').update(fromPatch(patch)).eq('id', id).select('*').single();
    return toSession(must(data, error, 'update session') as SessionRow);
  }

  async addTurn(t: Turn) {
    const { error } = await this.db.from('breaker_turns').insert({
      session_id: t.sessionId,
      type: t.type,
      input: t.input,
      result: t.result,
      hp_delta: t.hpDelta,
      hp_after: t.hpAfter,
      technique: t.technique,
      line: t.line,
      created_at: t.createdAt,
      pick: t.pick ?? null,
      correct_pos: t.correctPos ?? null,
      crit: t.crit === true,
    });
    if (error) throw new Error(`add turn: ${error.message}`);
  }

  async listTurns(sessionId: string): Promise<Turn[]> {
    const { data, error } = await this.db.from('breaker_turns').select('*').eq('session_id', sessionId).order('id');
    return must(data, error, 'turns').map((r) => ({
      sessionId: r.session_id as string,
      type: r.type as TurnType,
      input: r.input as string,
      result: r.result as TurnResult,
      hpDelta: r.hp_delta as number,
      hpAfter: r.hp_after as number,
      technique: (r.technique as Technique | null) ?? null,
      line: r.line as string,
      createdAt: r.created_at as string,
      pick: (r.pick as number | null) ?? null,
      correctPos: (r.correct_pos as number | null) ?? null,
      crit: r.crit === true,
    }));
  }

  async listSessions() {
    const { data, error } = await this.db.from('live_breaker_sessions').select('*'); // /live: test rows hidden (0025)
    return must(data, error, 'sessions').map((r) => toSession(r as SessionRow));
  }

  async awardKey(playerKey: string, keyNumber: number) {
    const { error } = await this.db
      .from('adventure_keys_people')
      .upsert({ player_email: playerKey, key_number: keyNumber }, { onConflict: 'player_email,key_number', ignoreDuplicates: true });
    if (error) throw new Error(`award key: ${error.message}`);
  }

  async recordScore(playerKey: string, score: number) {
    const { error } = await this.db.rpc('breaker_record_score', { p_player_email: playerKey, p_score: score, p_activity_id: BREAKER.activityId });
    if (error) throw new Error(`record score: ${error.message}`);
  }

  async resetPlayer(playerKey: string) {
    const { error } = await this.db.rpc('breaker_reset_player', { p_player_email: playerKey, p_activity_id: BREAKER.activityId, p_key_number: BREAKER.keyNumber });
    if (error) throw new Error(`reset: ${error.message}`);
  }
}

export const supabaseStore = (): BreakerStore => new SupabaseStore();
