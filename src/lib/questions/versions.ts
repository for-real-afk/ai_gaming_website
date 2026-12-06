import 'server-only';
// Admin → Questions (§5) storage: question_versions (0027). Append-only: an edit, a draft → live switch and a revert
// each add a row. The games overlay the newest row per question on their built-in bank (the fallback), and hand out
// "<id>@v<n>" for an edited question so a session keeps the exact version it was served. Mock: memory.
// Every game action reads this, so each instance shares one read for VERSIONS_TTL_MS (single-flight), like flags.
import { serviceClient } from '@/lib/breaker/store-supabase';
import { IS_SUPABASE_MODE as IS_SUPABASE } from '@/lib/auth';

export const EDITABLE_GAMES = ['breaker', 'escape', 'challenge'] as const;
export type EditableGame = (typeof EDITABLE_GAMES)[number];

export interface QuestionVersion {
  game: EditableGame;
  questionId: string;
  version: number;
  body: Record<string, unknown>;
  live: boolean;
  createdAt: string;
  createdBy: string;
  reason: string;
}

const VERSIONS_TTL_MS = 5_000;
const g = globalThis as unknown as { __qversions?: QuestionVersion[] };
let shared: { at: number; rows: Promise<QuestionVersion[]> } | null = null;

/** "<id>@v<n>" for an edited version; the plain id for a built-in question. */
export const servedId = (id: string, version: number | null): string => (version ? `${id}@v${version}` : id);
export const baseId = (served: string): string => served.split('@')[0];

async function readAll(): Promise<QuestionVersion[]> {
  const { data, error } = await serviceClient().from('question_versions').select('*').order('version');
  if (error) throw new Error(`question_versions: ${error.message}`);
  return (data ?? []).map((r) => ({
    game: r.game as EditableGame,
    questionId: r.question_id as string,
    version: r.version as number,
    body: r.body as Record<string, unknown>,
    live: r.live as boolean,
    createdAt: r.created_at as string,
    createdBy: r.created_by as string,
    reason: r.reason as string,
  }));
}

/** Every version of every question, oldest first. */
export async function allVersions(): Promise<QuestionVersion[]> {
  if (!IS_SUPABASE) return [...(g.__qversions ??= [])];
  if (!shared || Date.now() - shared.at > VERSIONS_TTL_MS) {
    const rows = readAll();
    shared = { at: Date.now(), rows };
    rows.catch(() => (shared = null));
  }
  return shared.rows;
}

/** Adds the next version. Two organisers saving the same question at once: the second loses on the primary key. */
export async function addVersion(v: Omit<QuestionVersion, 'version' | 'createdAt'>): Promise<QuestionVersion> {
  const prev = (IS_SUPABASE ? await readAll() : await allVersions()).filter((x) => x.game === v.game && x.questionId === v.questionId);
  const row: QuestionVersion = { ...v, version: (prev.at(-1)?.version ?? 0) + 1, createdAt: new Date().toISOString() };
  if (!IS_SUPABASE) {
    (g.__qversions ??= []).push(row);
    return row;
  }
  const { error } = await serviceClient()
    .from('question_versions')
    .insert({ game: row.game, question_id: row.questionId, version: row.version, body: row.body, live: row.live, created_by: row.createdBy, reason: row.reason });
  if (error) throw new Error(error.code === '23505' ? 'conflict: someone saved this question at the same time; reload' : `question_versions: ${error.message}`);
  shared = null;
  return row;
}

export interface Overlaid<T> {
  /** What the game draws from now: the newest version of each question, live ones only. */
  pool: T[];
  /** Every version ever servable, by served id (built-in questions under their plain id). */
  byId: Map<string, T>;
}

/**
 * Lays the versions over a built-in bank. `toQuestion` turns a stored body into the game's question with the given
 * served id. The built-in bank stays the fallback: if the versions can't be read, the game plays it unchanged.
 */
export async function overlay<T extends { id: string }>(
  game: EditableGame,
  base: readonly { q: T; live: boolean }[],
  toQuestion: (body: Record<string, unknown>, id: string) => T,
): Promise<Overlaid<T>> {
  let rows: QuestionVersion[] = [];
  try {
    rows = (await allVersions()).filter((v) => v.game === game);
  } catch (e) {
    console.error('question versions unavailable; playing the built-in bank', e);
  }
  const byId = new Map(base.map((b) => [b.q.id, b.q]));
  const newest = new Map<string, { q: T; live: boolean }>(base.map((b) => [b.q.id, b]));
  for (const v of rows) {
    const q = toQuestion(v.body, servedId(v.questionId, v.version));
    byId.set(q.id, q);
    newest.set(v.questionId, { q, live: v.live });
  }
  return { pool: [...newest.values()].filter((x) => x.live).map((x) => x.q), byId };
}
