import 'server-only';
// Admin → Questions (§5): list, edit, preview checks, draft → live, revert, CSV import / export, and the treasure.
// Agent Breaker, Midnight at the Lab and the daily challenge: each change adds a question_versions row (versions.ts).
// Hot Seat reuses its own bank versions: an edit saves a new bank version and makes it active; to go back, switch the
// active bank (Admin → Question banks). Organisers only; every write needs a reason and is audited. Saves are never
// blocked by the source rules: sourceWarnings says what check-question-sources would object to.
import { audit } from '@/lib/audit';
import { BreakerError, defaultDeps } from '@/lib/breaker/service';
import type { Player } from '@/lib/breaker/team';
import { isTreasureSet, isUnsetValue } from '@/lib/breaker/treasure';
import { builtinChallengeQuestions } from '@/lib/challenge/service';
import { parseCsv } from '@/lib/csv';
import { OPTIONAL_COLUMNS, OPTION_IDS, REQUIRED_COLUMNS, rowToQuestion, type BankQuestion } from '@/lib/hotseat/bank';
import { hotSeatStore } from '@/lib/hotseat/store';
import { needReason } from '@/lib/admin/tools';
import { breakerBase, challengeBase, escapeBase, type Based } from './banks';
import { FIELDS, breakerFromBody, challengeFromBody, escapeFromBody, parseRow, toRow, type AnyQuestion, type Field, type Row } from './games';
import { BREAKER_SOURCES, CHALLENGE_SOURCES, type SourceNote } from './sources';
import { addVersion, allVersions, EDITABLE_GAMES, type EditableGame } from './versions';

export const GAMES = [...EDITABLE_GAMES, 'hotseat'] as const;
export type Game = (typeof GAMES)[number];

export interface EditorQuestion {
  id: string;
  group: string;
  row: Row;
  live: boolean;
  /** null = as built in. */
  version: number | null;
  /** The built-in row, for "changed" and revert. null = added in the editor. */
  builtin: Row | null;
  warnings: string[];
}
export interface HistoryEntry {
  version: number;
  live: boolean;
  at: string;
  by: string;
  reason: string;
  row: Row;
}

const ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
const MAX_IMPORT_ROWS = 500;
const COMPANY = /\b(MediaMint|DataBeat|Taktical|AI Week|Help Desk|Bazaar|Briefing Room|MIA)\b/i;
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function organiser(p: Player | null): Player {
  if (!p) throw new BreakerError(401, 'auth', 'Sign in first.');
  if (!p.isAdmin) throw new BreakerError(403, 'admin', 'Organisers only.');
  return p;
}
const actorOf = (p: Player) => p.email ?? p.playerKey;
const invalid = (errors: string[]) => new BreakerError(400, 'invalid', errors.join(' '));
const sameRow = (a: Row, b: Row) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());

/* ---------- Hot Seat rows (its CSV columns) ---------- */

const HOTSEAT_FIELDS: readonly Field[] = [...REQUIRED_COLUMNS, ...OPTIONAL_COLUMNS].map((name) => ({
  name,
  label: name.replace(/_/g, ' '),
  required: (REQUIRED_COLUMNS as readonly string[]).includes(name),
  long: ['question', 'evidence', 'explanation', 'ai_hint_text'].includes(name),
}));
const letter = (id: string) => 'ABCD'[OPTION_IDS.indexOf(id as (typeof OPTION_IDS)[number])] ?? '';
const hotseatRow = (q: BankQuestion): Row => ({
  level: String(q.level),
  question: q.question,
  option_a: q.options[0]?.text ?? '',
  option_b: q.options[1]?.text ?? '',
  option_c: q.options[2]?.text ?? '',
  option_d: q.options[3]?.text ?? '',
  correct: letter(q.correctId),
  explanation: q.explanation,
  evidence: q.evidence ?? '',
  crowd_bias: String(q.crowdBias),
  ai_hint_text: q.aiHint ? q.aiHint.text.replace(/\{opt:(o[1-4])\}/g, (_, id: string) => `{${letter(id)}}`) : '',
  ai_hint_confidence: q.aiHint ? String(q.aiHint.confidence) : '',
  ai_hint_is_wrong: q.aiHint ? String(q.aiHint.isWrong) : '',
});

/* ---------- source rules (check-question-sources), as warnings ---------- */

/** What check-question-sources would object to if this row were live. Never blocks a save. */
export function sourceWarnings(game: Game, id: string, row: Row, builtin: Row | null): string[] {
  const note: SourceNote | undefined = game === 'breaker' ? BREAKER_SOURCES[id] : game === 'challenge' ? CHALLENGE_SOURCES[id] : undefined;
  const changed = !builtin || !sameRow(row, builtin);
  const text = Object.values(row).join(' ');
  const out: string[] = [];
  if (note?.source === 'unsupported') out.push('Unsupported company fact: check-question-sources says this must not be live. Rewrite it from the doc or keep it a draft.');
  if (note && (note.source === 'doc' || note.source === 'app') && changed) out.push(`Text changed since its ${note.source} source was checked (${note.evidence}). Check the fact still holds.`);
  if (!note && changed && COMPANY.test(text)) out.push('Mentions AI Week or a company, with no source on file. Check every fact against the "AI Week at a glance" doc.');
  if (game === 'challenge' && row.day === '1' && note && note.source !== 'doc' && note.source !== 'general') out.push('Monday questions must be doc or general only.');
  for (const m of text.matchAll(/\b(Sun|Mon|Tue|Wed|Thu|Fri|Sat)[a-z]*\.? (\d{1,2}) Dec\b/g)) {
    const real = DAYS[new Date(`2026-12-${m[2].padStart(2, '0')}T00:00:00Z`).getUTCDay()];
    if (m[1] !== real) out.push(`"${m[0]}": ${m[2]} Dec 2026 is a ${real}.`);
  }
  return out;
}

/* ---------- reading ---------- */

const FROM_BODY: Record<EditableGame, (b: Record<string, unknown>, id: string) => AnyQuestion> = { breaker: breakerFromBody, escape: escapeFromBody, challenge: challengeFromBody };

async function builtin(game: EditableGame): Promise<Based<AnyQuestion>[]> {
  if (game === 'breaker') return breakerBase(await defaultDeps().store.listQuestions());
  if (game === 'escape') return escapeBase();
  const { all, active } = await builtinChallengeQuestions();
  return challengeBase(all, active);
}

function groupOf(game: Game, r: Row): string {
  if (game === 'breaker') return `${r.category} · level ${r.difficulty}`;
  if (game === 'escape') return `Room ${r.room}`;
  if (game === 'challenge') return `Day ${r.day} · ${r.type}`;
  return `Level ${r.level}`;
}

/** Newest state of every question in a versioned game, built-in first, then the versions on top. */
async function current(game: EditableGame): Promise<Map<string, EditorQuestion>> {
  const out = new Map<string, EditorQuestion>();
  for (const b of await builtin(game)) {
    const row = toRow(game, b.q);
    out.set(b.q.id, { id: b.q.id, group: '', row, live: b.live, version: null, builtin: row, warnings: [] });
  }
  for (const v of (await allVersions()).filter((x) => x.game === game)) {
    const row = toRow(game, FROM_BODY[game](v.body, v.questionId));
    out.set(v.questionId, { id: v.questionId, group: '', row, live: v.live, version: v.version, builtin: out.get(v.questionId)?.builtin ?? null, warnings: [] });
  }
  return new Map(
    [...out].map(([id, q]) => [id, { ...q, group: groupOf(game, q.row), warnings: q.live ? sourceWarnings(game, id, q.row, q.builtin) : [] }]),
  );
}

export async function listQuestions(p: Player | null, game: Game): Promise<{ fields: readonly Field[]; questions: EditorQuestion[] }> {
  organiser(p);
  if (game === 'hotseat') {
    const store = hotSeatStore();
    const bank = await store.getBank(await store.activeBankId());
    const questions = (bank?.questions ?? []).map((q) => {
      const row = hotseatRow(q);
      return { id: q.id, group: groupOf(game, row), row, live: true, version: null, builtin: row, warnings: sourceWarnings(game, q.id, row, row) };
    });
    return { fields: HOTSEAT_FIELDS, questions };
  }
  return { fields: FIELDS[game], questions: [...(await current(game)).values()].sort((a, b) => a.group.localeCompare(b.group) || a.id.localeCompare(b.id)) };
}

export async function questionHistory(p: Player | null, game: EditableGame, id: string): Promise<{ builtin: Row | null; versions: HistoryEntry[] }> {
  organiser(p);
  const base = (await builtin(game)).find((b) => b.q.id === id);
  const versions = (await allVersions())
    .filter((v) => v.game === game && v.questionId === id)
    .map((v) => ({ version: v.version, live: v.live, at: v.createdAt, by: v.createdBy, reason: v.reason, row: toRow(game, FROM_BODY[game](v.body, id)) }))
    .reverse();
  return { builtin: base ? toRow(game, base.q) : null, versions };
}

/** The editor's Check button: errors would block a save, warnings would not. */
export function checkRow(game: Game, id: string, row: Row): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  if (game === 'hotseat') rowToQuestion(row, (m) => errors.push(m));
  else errors.push(...parseRow(game, row).errors);
  return { errors, warnings: sourceWarnings(game, id, row, null) };
}

/* ---------- writing ---------- */

async function saveHotSeat(me: Player, id: string, row: Row, reason: string): Promise<string[]> {
  const store = hotSeatStore();
  const fromId = await store.activeBankId();
  const bank = await store.getBank(fromId);
  const old = bank?.questions.find((q) => q.id === id);
  if (!bank || !old) throw new BreakerError(404, 'unknown', 'That question is not in the active Hot Seat bank.');
  const errors: string[] = [];
  const q = rowToQuestion(row, (m) => errors.push(m));
  if (!q) throw invalid(errors);
  const name = `${bank.name.replace(/ · edited .*$/, '')} · edited ${id}`.slice(0, 80);
  const meta = await store.createBank(name, bank.questions.map((x) => (x.id === id ? { ...q, id } : x)), actorOf(me));
  await store.setActiveBank(meta.id, actorOf(me));
  const warnings = sourceWarnings('hotseat', id, row, hotseatRow(old));
  await audit(actorOf(me), 'question.edit', `hotseat:${id}`, { reason, fromBank: fromId, toBank: meta.id, before: hotseatRow(old), after: row, warnings });
  return warnings;
}

/** Save an edit (or a new question) as the next version. live: whether it plays from now. */
export async function saveQuestion(p: Player | null, game: Game, id: string, row: Row, live: boolean, reasonRaw: string): Promise<{ version: number | null; warnings: string[] }> {
  const me = organiser(p);
  const reason = needReason(reasonRaw);
  if (game === 'hotseat') return { version: null, warnings: await saveHotSeat(me, id, row, reason) };
  if (!ID.test(id)) throw new BreakerError(400, 'id', 'Question id: lowercase letters, digits and dashes, up to 40.');
  const { body, errors } = parseRow(game, row);
  if (!body) throw invalid(errors);
  const was = (await current(game)).get(id) ?? null;
  const clean = toRow(game, FROM_BODY[game](body, id));
  if (was && sameRow(was.row, clean) && was.live === live) throw new BreakerError(400, 'unchanged', 'Nothing changed.');
  const v = await addVersion({ game, questionId: id, body, live, createdBy: actorOf(me), reason });
  const warnings = live ? sourceWarnings(game, id, clean, was?.builtin ?? null) : [];
  await audit(actorOf(me), was ? 'question.edit' : 'question.add', `${game}:${id}`, { reason, version: v.version, live, before: was ? { row: was.row, live: was.live } : null, after: { row: clean, live }, warnings });
  return { version: v.version, warnings };
}

/** Draft → live (or back): same text, new version. */
export async function setLive(p: Player | null, game: EditableGame, id: string, live: boolean, reasonRaw: string): Promise<{ version: number; warnings: string[] }> {
  const me = organiser(p);
  const reason = needReason(reasonRaw);
  const was = (await current(game)).get(id);
  if (!was) throw new BreakerError(404, 'unknown', 'No question with that id.');
  if (was.live === live) throw new BreakerError(400, 'unchanged', live ? 'Already live.' : 'Already a draft.');
  const { body } = parseRow(game, was.row);
  if (!body) throw new BreakerError(409, 'invalid', 'This question fails validation; edit it first.');
  const v = await addVersion({ game, questionId: id, body, live, createdBy: actorOf(me), reason });
  const warnings = live ? sourceWarnings(game, id, was.row, was.builtin) : [];
  await audit(actorOf(me), live ? 'question.live' : 'question.draft', `${game}:${id}`, { reason, version: v.version, warnings });
  return { version: v.version, warnings };
}

/** Back to an earlier version (0 = as built in): a new version with that text; live stays as it is now. */
export async function revertQuestion(p: Player | null, game: EditableGame, id: string, toVersion: number, reasonRaw: string): Promise<{ version: number }> {
  const me = organiser(p);
  const reason = needReason(reasonRaw);
  const was = (await current(game)).get(id);
  if (!was) throw new BreakerError(404, 'unknown', 'No question with that id.');
  const target = toVersion === 0 ? was.builtin : (await questionHistory(me, game, id)).versions.find((v) => v.version === toVersion)?.row;
  if (!target) throw new BreakerError(404, 'no_version', toVersion === 0 ? 'This question was added in the editor; it has no built-in text.' : 'No such version.');
  const { body, errors } = parseRow(game, target);
  if (!body) throw invalid(errors);
  const v = await addVersion({ game, questionId: id, body, live: was.live, createdBy: actorOf(me), reason });
  await audit(actorOf(me), 'question.revert', `${game}:${id}`, { reason, to: toVersion, version: v.version });
  return { version: v.version };
}

/* ---------- CSV ---------- */

export interface ImportLine {
  row: number;
  id: string;
  action: 'add' | 'edit' | 'same' | 'error';
  errors: string[];
  warnings: string[];
}

const cell = (s: string) => `"${s.replace(/"/g, '""')}"`;

/** Same columns as the import: id, the game's fields, live (yes/no). Answers inside: organisers only, audited. */
export async function exportQuestions(p: Player | null, game: Game): Promise<string> {
  const me = organiser(p);
  const { fields, questions } = await listQuestions(me, game);
  const cols = ['id', ...fields.map((f) => f.name), 'live'];
  const value = (q: EditorQuestion, c: string) => (c === 'id' ? q.id : c === 'live' ? (q.live ? 'yes' : 'no') : (q.row[c] ?? ''));
  const lines = [cols.join(','), ...questions.map((q) => cols.map((c) => cell(value(q, c))).join(','))];
  await audit(actorOf(me), 'questions.export', game, { rows: questions.length });
  return `﻿${lines.join('\r\n')}\r\n`;
}

function importLine(game: EditableGame, now: Map<string, EditorQuestion>, seen: Set<string>, raw: Row, n: number): ImportLine & { body?: Record<string, unknown>; live?: boolean } {
  const id = raw.id ?? '';
  const errors: string[] = [];
  if (!ID.test(id)) errors.push('id: lowercase letters, digits and dashes, up to 40.');
  if (seen.has(id)) errors.push('id appears twice in this file.');
  seen.add(id);
  const liveRaw = (raw.live ?? '').toLowerCase();
  if (liveRaw && liveRaw !== 'yes' && liveRaw !== 'no') errors.push('live must be yes or no.');
  const parsed = parseRow(game, raw);
  errors.push(...parsed.errors);
  if (errors.length || !parsed.body) return { row: n, id, action: 'error', errors, warnings: [] };
  const was = now.get(id);
  const live = liveRaw ? liveRaw === 'yes' : (was?.live ?? false);
  const clean = toRow(game, FROM_BODY[game](parsed.body, id));
  const same = !!was && sameRow(was.row, clean) && was.live === live;
  const warnings = live ? sourceWarnings(game, id, clean, was?.builtin ?? null) : [];
  return { row: n, id, action: same ? 'same' : was ? 'edit' : 'add', errors, warnings, body: parsed.body, live };
}

/** Validation report for an upload; with apply (and no errors) saves every added or changed row as a new version. */
export async function importQuestions(p: Player | null, game: Game, text: string, apply: boolean, reasonRaw: string): Promise<{ lines: ImportLine[]; saved: number }> {
  const me = organiser(p);
  if (game === 'hotseat') throw new BreakerError(400, 'hotseat', 'Hot Seat imports a whole bank: use Hot Seat bank import on Admin → Question banks.');
  const reason = apply ? needReason(reasonRaw) : '';
  const [header, ...rows] = parseCsv(text);
  const cols = (header ?? []).map((h) => h.trim().toLowerCase());
  const missing = ['id', ...FIELDS[game].filter((f) => f.required).map((f) => f.name)].filter((c) => !cols.includes(c));
  if (missing.length) throw new BreakerError(400, 'columns', `Missing column${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}.`);
  if (rows.length > MAX_IMPORT_ROWS) throw new BreakerError(400, 'too_many', `At most ${MAX_IMPORT_ROWS} rows per import.`);
  const now = await current(game);
  const seen = new Set<string>();
  const planned = rows.map((cells, i) => importLine(game, now, seen, Object.fromEntries(cols.map((c, j) => [c, (cells[j] ?? '').trim()])), i + 1));
  const lines: ImportLine[] = planned.map(({ row, id, action, errors, warnings }) => ({ row, id, action, errors, warnings }));
  if (!apply || lines.some((l) => l.action === 'error')) return { lines, saved: 0 };
  const changes = planned.filter((x) => (x.action === 'add' || x.action === 'edit') && x.body);
  for (const x of changes) await addVersion({ game, questionId: x.id, body: x.body!, live: x.live!, createdBy: actorOf(me), reason });
  await audit(actorOf(me), 'questions.import', game, { reason, added: lines.filter((l) => l.action === 'add').map((l) => l.id), edited: lines.filter((l) => l.action === 'edit').map((l) => l.id) });
  return { lines, saved: changes.length };
}

/* ---------- the treasure (masked; values never in the audit log or git) ---------- */

const mask = (s: string) => (s.length <= 4 ? '••••' : `${'•'.repeat(Math.min(12, s.length - 2))}${s.slice(-2)}`);

/** A missing row (or, with DATA_ENV=prod, no real treasure in mock) counts as not set. */
export async function treasureStatus(p: Player | null): Promise<{ set: boolean; clue: string; key: string }> {
  organiser(p);
  const t = await defaultDeps().store.getTreasure().catch(() => null);
  return { set: isTreasureSet(t), clue: t ? mask(t.clue) : '(none)', key: t ? mask(t.keyCode) : '(none)' };
}

/** Empty clue or key keeps the current one. */
export async function setTreasure(p: Player | null, clueRaw: string, keyRaw: string, reasonRaw: string): Promise<void> {
  const me = organiser(p);
  const reason = needReason(reasonRaw);
  const clue = clueRaw.trim();
  const key = keyRaw.trim();
  if (!clue && !key) throw new BreakerError(400, 'empty', 'Enter a new clue, a new key, or both.');
  if (clue && (clue.length < 10 || clue.length > 300)) throw new BreakerError(400, 'clue', 'The clue is 10–300 characters.');
  if (key && !/^[A-Za-z0-9-]{6,40}$/.test(key)) throw new BreakerError(400, 'key', 'The key is 6–40 letters, digits or dashes.');
  if (isUnsetValue(clue) || isUnsetValue(key)) throw new BreakerError(400, 'placeholder', 'That is the placeholder.');
  const store = defaultDeps().store;
  const was = await store.getTreasure().catch(() => null); // no row yet: both values are needed
  if (!was && (!clue || !key)) throw new BreakerError(400, 'both', 'No treasure saved yet: enter both the clue and the key.');
  await store.setTreasure({ clue: clue || was!.clue, keyCode: key || was!.keyCode });
  await audit(actorOf(me), 'treasure.set', 'agent-breaker', { reason, clueChanged: !!clue && clue !== was?.clue, keyChanged: !!key && key !== was?.keyCode });
}
