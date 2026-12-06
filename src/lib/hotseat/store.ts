import 'server-only';
// Hot Seat storage: runs (optimistic `rev`), answers (Crowd Pulse), the ladder score, and question banks.
// Memory store for mock mode (globalThis, survives hot reload); Supabase store when NEXT_PUBLIC_DATA_SOURCE=supabase.
import { serviceClient } from '@/lib/breaker/store-supabase';
import { IS_SUPABASE } from '@/lib/breaker/team';
import { HOTSEAT_ACTIVITY_ID, toEventPoints } from './config';
import { BUILTIN_BANK, BUILTIN_BANK_ID, type Bank, type BankQuestion, type OptionId } from './bank';
import type { AnswerRecord, PickCounts, Run } from './engine';

export interface StoredRun {
  run: Run;
  rev: number;
}
export interface BankMeta {
  id: string;
  name: string;
  createdAt: string;
  createdBy: string | null;
  questionCount: number;
}

export interface HotSeatStore {
  /** The player's latest run in this window: real or test. */
  getRun(playerKey: string, windowId: string, isTest: boolean): Promise<StoredRun | null>;
  /** false when a real run for this player/window already exists. */
  createRun(run: Run): Promise<boolean>;
  /** Saves only if the stored rev is still `rev`. */
  saveRun(run: Run, rev: number): Promise<boolean>;
  addAnswers(run: Run, answers: readonly AnswerRecord[]): Promise<void>;
  deleteTestRuns(playerKey: string, windowId: string): Promise<void>;
  /** §10 admin: delete every run (real and test) and the score for this player. */
  resetPlayer(playerKey: string): Promise<void>;
  picks(bankId: string, questionId: string, excludeKey: string): Promise<PickCounts>;
  writeScore(playerKey: string, ladderPoints: number): Promise<void>;
  listBanks(): Promise<BankMeta[]>;
  getBank(id: string): Promise<Bank | null>;
  activeBankId(): Promise<string>;
  setActiveBank(id: string, by: string): Promise<void>;
  createBank(name: string, questions: readonly BankQuestion[], by: string): Promise<BankMeta>;
}

const builtinMeta: BankMeta = { id: BUILTIN_BANK_ID, name: BUILTIN_BANK.name, createdAt: BUILTIN_BANK.createdAt, createdBy: null, questionCount: BUILTIN_BANK.questions.length };
const newBankId = () => `bank-${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '')}-${crypto.randomUUID().slice(0, 4)}`;

/* ---------- memory ---------- */

interface Mem {
  runs: Map<string, StoredRun>;
  answers: { run: Run; a: AnswerRecord }[];
  scores: Map<string, number>;
  banks: Map<string, { meta: BankMeta; bank: Bank }>;
  active: string;
}
const g = globalThis as unknown as { __hotseat?: Mem };
const mem: Mem = (g.__hotseat ??= { runs: new Map(), answers: [], scores: new Map(), banks: new Map(), active: BUILTIN_BANK_ID });
const latest = (playerKey: string, windowId: string, isTest: boolean) =>
  [...mem.runs.values()]
    .filter((s) => s.run.playerKey === playerKey && s.run.windowId === windowId && s.run.isTest === isTest)
    .sort((a, b) => b.run.startedAt - a.run.startedAt)[0] ?? null;

const memoryStore: HotSeatStore = {
  async getRun(k, w, t) {
    return latest(k, w, t);
  },
  async createRun(run) {
    if (!run.isTest && latest(run.playerKey, run.windowId, false)) return false;
    mem.runs.set(run.id, { run, rev: 0 });
    return true;
  },
  async saveRun(run, rev) {
    const cur = mem.runs.get(run.id);
    if (!cur || cur.rev !== rev) return false;
    mem.runs.set(run.id, { run, rev: rev + 1 });
    return true;
  },
  async addAnswers(run, answers) {
    mem.answers.push(...answers.map((a) => ({ run, a })));
  },
  async deleteTestRuns(k, w) {
    for (const [id, s] of mem.runs) if (s.run.playerKey === k && s.run.windowId === w && s.run.isTest) mem.runs.delete(id);
    mem.answers = mem.answers.filter((x) => !(x.run.playerKey === k && x.run.isTest));
  },
  async resetPlayer(k) {
    for (const [id, s] of mem.runs) if (s.run.playerKey === k) mem.runs.delete(id);
    mem.answers = mem.answers.filter((x) => x.run.playerKey !== k);
    mem.scores.delete(k);
  },
  async picks(bankId, questionId, exclude) {
    const out: PickCounts = {};
    for (const { run, a } of mem.answers) {
      if (run.isTest || run.bankId !== bankId || a.questionId !== questionId || !a.optionId || run.playerKey === exclude) continue;
      out[a.optionId] = (out[a.optionId] ?? 0) + 1;
    }
    return out;
  },
  async writeScore(k, points) {
    mem.scores.set(k, points);
  },
  async listBanks() {
    return [builtinMeta, ...[...mem.banks.values()].map((b) => b.meta).reverse()];
  },
  async getBank(id) {
    return id === BUILTIN_BANK_ID ? BUILTIN_BANK : (mem.banks.get(id)?.bank ?? null);
  },
  async activeBankId() {
    return mem.active;
  },
  async setActiveBank(id) {
    mem.active = id;
  },
  async createBank(name, questions, by) {
    const id = newBankId();
    const meta: BankMeta = { id, name, createdAt: new Date().toISOString(), createdBy: by, questionCount: questions.length };
    mem.banks.set(id, { meta, bank: { id, name, createdAt: meta.createdAt, questions } });
    return meta;
  },
};

/* ---------- supabase ---------- */

interface RunRow {
  state: Run;
  rev: number;
}
interface QuestionRow {
  id: string;
  level: number;
  evidence: string | null;
  question: string;
  options: BankQuestion['options'];
  correct_id: OptionId;
  explanation: string;
  ai_hint: BankQuestion['aiHint'];
  crowd_bias: number;
}
interface BankRow {
  id: string;
  name: string;
  created_at: string;
  created_by: string | null;
  question_count: number;
}

const iso = (ms: number | null) => (ms === null ? null : new Date(ms).toISOString());
const db = () => serviceClient();
const check = (what: string, error: { message: string } | null) => {
  if (error) throw new Error(`hotseat ${what}: ${error.message}`);
};
const runColumns = (run: Run) => ({
  status: run.status,
  level: run.level,
  ladder_points: run.ladderPoints,
  event_points: toEventPoints(run.ladderPoints),
  state: run,
  ended_at: iso(run.endedAt),
  updated_at: new Date().toISOString(),
});
const BANK_COLS = 'id, name, created_at, created_by, question_count';
const toMeta = (r: BankRow): BankMeta => ({ id: r.id, name: r.name, createdAt: r.created_at, createdBy: r.created_by, questionCount: r.question_count });

/** Banks never change once imported, so they cache for the server's lifetime. */
const bankCache = new Map<string, Bank>();
let activeCache: { id: string; at: number } | null = null;
const ACTIVE_CACHE_MS = 10_000;

const supabaseStore: HotSeatStore = {
  async getRun(k, w, t) {
    const { data, error } = await db()
      .from('hotseat_runs')
      .select('state, rev')
      .eq('player_email', k)
      .eq('window_id', w)
      .eq('is_test', t)
      .order('started_at', { ascending: false })
      .limit(1);
    check('get run', error);
    const row = (data as RunRow[] | null)?.[0];
    return row ? { run: row.state, rev: row.rev } : null;
  },
  async createRun(run) {
    const { error } = await db()
      .from('hotseat_runs')
      .insert({ id: run.id, player_email: run.playerKey, window_id: run.windowId, is_test: run.isTest, bank_id: run.bankId, started_at: iso(run.startedAt), rev: 0, ...runColumns(run) });
    if (error?.code === '23505') return false;
    check('create run', error);
    return true;
  },
  async saveRun(run, rev) {
    const { data, error } = await db()
      .from('hotseat_runs')
      .update({ ...runColumns(run), rev: rev + 1 })
      .eq('id', run.id)
      .eq('rev', rev)
      .select('id');
    check('save run', error);
    return (data ?? []).length === 1;
  },
  async addAnswers(run, answers) {
    if (!answers.length) return;
    const rows = answers.map((a) => ({
      run_id: run.id,
      player_email: run.playerKey,
      is_test: run.isTest,
      bank_id: run.bankId,
      question_id: a.questionId,
      level: a.level,
      option_id: a.optionId,
      correct: a.correct,
      ms: Math.round(a.ms),
      lifelines: a.lifelines,
    }));
    const { error } = await db().from('hotseat_answers').upsert(rows, { onConflict: 'run_id,level,question_id', ignoreDuplicates: true });
    check('answers', error);
  },
  async deleteTestRuns(k, w) {
    const { error } = await db().from('hotseat_runs').delete().eq('player_email', k).eq('window_id', w).eq('is_test', true);
    check('reset', error);
  },
  async resetPlayer(k) {
    const { error } = await db().rpc('admin_reset_run', { p_activity_id: 'hot-seat', p_player_email: k, p_key_number: null });
    check('reset player', error);
  },
  async picks(bankId, questionId, exclude) {
    const { data, error } = await db().rpc('hotseat_picks', { p_bank_id: bankId, p_question_id: questionId, p_exclude_email: exclude });
    check('picks', error);
    return Object.fromEntries(((data ?? []) as { option_id: OptionId; n: number }[]).map((r) => [r.option_id, Number(r.n)]));
  },
  async writeScore(k, points) {
    const { error } = await db().rpc('breaker_record_score', { p_player_email: k, p_score: points, p_activity_id: HOTSEAT_ACTIVITY_ID });
    check('score', error);
  },
  async listBanks() {
    const { data, error } = await db().from('hotseat_banks').select(BANK_COLS).order('created_at', { ascending: false });
    check('list banks', error);
    return [builtinMeta, ...((data ?? []) as BankRow[]).map(toMeta)];
  },
  async getBank(id) {
    if (id === BUILTIN_BANK_ID) return BUILTIN_BANK;
    const hit = bankCache.get(id);
    if (hit) return hit;
    const [b, qs] = await Promise.all([
      db().from('hotseat_banks').select(BANK_COLS).eq('id', id).maybeSingle(),
      db().from('hotseat_questions').select('id, level, evidence, question, options, correct_id, explanation, ai_hint, crowd_bias').eq('bank_id', id),
    ]);
    check('get bank', b.error ?? qs.error);
    if (!b.data) return null;
    const row = b.data as BankRow;
    const bank: Bank = {
      id,
      name: row.name,
      createdAt: row.created_at,
      questions: ((qs.data ?? []) as QuestionRow[]).map((q) => ({
        id: q.id,
        level: q.level,
        evidence: q.evidence,
        question: q.question,
        options: q.options,
        correctId: q.correct_id,
        explanation: q.explanation,
        aiHint: q.ai_hint,
        crowdBias: Number(q.crowd_bias),
      })),
    };
    bankCache.set(id, bank);
    return bank;
  },
  async activeBankId() {
    if (activeCache && Date.now() - activeCache.at < ACTIVE_CACHE_MS) return activeCache.id;
    const { data, error } = await db().from('hotseat_settings').select('active_bank_id').eq('id', true).maybeSingle();
    check('active bank', error);
    const id = (data as { active_bank_id: string | null } | null)?.active_bank_id ?? BUILTIN_BANK_ID;
    activeCache = { id, at: Date.now() };
    return id;
  },
  async setActiveBank(id, by) {
    const { error } = await db()
      .from('hotseat_settings')
      .upsert({ id: true, active_bank_id: id === BUILTIN_BANK_ID ? null : id, updated_by: by, updated_at: new Date().toISOString() });
    check('set active', error);
    activeCache = null;
  },
  async createBank(name, questions, by) {
    const id = newBankId();
    const { data, error } = await db().from('hotseat_banks').insert({ id, name, created_by: by, question_count: questions.length }).select(BANK_COLS).single();
    check('create bank', error);
    const { error: qe } = await db()
      .from('hotseat_questions')
      .insert(
        questions.map((q) => ({
          bank_id: id,
          id: q.id,
          level: q.level,
          evidence: q.evidence,
          question: q.question,
          options: q.options,
          correct_id: q.correctId,
          explanation: q.explanation,
          ai_hint: q.aiHint,
          crowd_bias: q.crowdBias,
        })),
      );
    if (qe) {
      await db().from('hotseat_banks').delete().eq('id', id);
      check('import questions', qe);
    }
    return toMeta(data as BankRow);
  },
};

export const hotSeatStore = (): HotSeatStore => (IS_SUPABASE ? supabaseStore : memoryStore);
