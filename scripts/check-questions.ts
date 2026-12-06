// Admin → Questions (§5): 0027 in PGlite (append-only, service role only), then the editor on the memory stores:
// drafts switch live and join the pool, a served question keeps its served version after an edit, revert, validation
// errors block a save, source warnings never do, CSV import reports and refuses on errors, Hot Seat edits make a new
// bank version, the treasure is masked and audited without its values, and organisers only.
// Run: npx tsx --conditions=react-server scripts/check-questions.ts
import assert from 'node:assert/strict';
import { migratedDb } from './check-rls';
import { auditLog } from '../src/lib/audit';
import { defaultDeps } from '../src/lib/breaker/service';
import { QUESTIONS as ESCAPE } from '../src/lib/escape/questions';
import { hotSeatStore } from '../src/lib/hotseat/store';
import { breakerBank, escapeBank } from '../src/lib/questions/banks';
import { checkRow, exportQuestions, importQuestions, listQuestions, questionHistory, revertQuestion, saveQuestion, setLive, setTreasure, treasureStatus } from '../src/lib/questions/editor';

process.env.BREAKER_LLM = 'fake';
const admin = { email: 'admin@x', playerKey: 'admin', displayName: 'Admin', isAdmin: true };
const user = { ...admin, isAdmin: false };
const rejects = async (f: () => Promise<unknown>, code: string) => assert.rejects(f, (e: { code?: string }) => e.code === code);

async function sql(): Promise<void> {
  const db = await migratedDb();
  const priv = async (role: string, p: string) =>
    (await db.query<{ ok: boolean }>(`select has_table_privilege('${role}', 'public.question_versions', '${p}') ok`)).rows[0].ok;
  for (const role of ['anon', 'authenticated']) assert.equal(await priv(role, 'select'), false, `${role} cannot read question_versions`);
  assert.deepEqual([await priv('service_role', 'insert'), await priv('service_role', 'update'), await priv('service_role', 'delete')], [true, false, false], 'append-only');
  const ins = (game: string, id: string, reason: string) =>
    db.exec(`insert into public.question_versions (game, question_id, version, body, live, created_by, reason) values ('${game}', '${id}', 1, '{}', true, 'a', '${reason}')`);
  await ins('escape', 'r1-ai', 'ok');
  await assert.rejects(ins('escape', 'r1-ai', 'dup'), 'one row per version');
  await assert.rejects(ins('heist', 'x', 'ok'), 'unknown game');
  await assert.rejects(ins('escape', 'Bad Id', 'ok'), 'id shape');
  // §6: the audit log is read-only too (0021): nobody can edit or delete a row, the app included.
  const auditPriv = async (p: string) => (await db.query<{ ok: boolean }>(`select has_table_privilege('service_role', 'public.audit_log', '${p}') ok`)).rows[0].ok;
  assert.deepEqual([await auditPriv('select'), await auditPriv('insert'), await auditPriv('update'), await auditPriv('delete')], [true, true, false, false], 'audit_log append-only');
}

async function main(): Promise<void> {
  await sql();

  // Organisers only.
  await rejects(() => listQuestions(user, 'breaker'), 'admin');
  await rejects(() => saveQuestion(null, 'escape', 'r1-ai', {}, true, 'x'), 'auth');

  // Draft → live replaces REVIEWED_DRAFT_IDS: drafts listed, off the pool until switched live.
  const breaker = await listQuestions(admin, 'breaker');
  assert.equal(breaker.questions.find((q) => q.id === 'tw-01')?.live, false, 'tw-01 starts as a draft');
  const live0 = await defaultDeps().store.listQuestions();
  assert.ok(!(await breakerBank(live0)).pool.some((q) => q.id.startsWith('tw-01')), 'draft not in the pool');
  await rejects(() => setLive(admin, 'breaker', 'tw-01', true, ''), 'reason');
  const on = await setLive(admin, 'breaker', 'tw-01', true, 'reviewed by owner');
  assert.ok((await breakerBank(live0)).pool.some((q) => q.id === `tw-01@v${on.version}`), 'live draft joins the pool as tw-01@v1');
  assert.deepEqual(on.warnings, [], 'app-sourced, unchanged: no warning');

  // A served question keeps its served version.
  const { answer, start, resetSession } = await import('../src/lib/escape/service');
  const p = { email: null, playerKey: 'check-questions', displayName: 'Check Questions', isAdmin: true };
  await resetSession(p);
  const shownText = (await start(p)).question;
  const served = ESCAPE.find((x) => x.question === shownText)!;
  const row = (await listQuestions(admin, 'escape')).questions.find((q) => q.id === served.id)!.row;
  await saveQuestion(admin, 'escape', served.id, { ...row, question: 'Edited: type zzz.', answer: 'zzz', variants: '' }, true, 'typo fix');
  assert.equal((await answer(p, served.canonical)).result, 'correct', 'the old answer still wins for the version that was served');
  const bank = await escapeBank();
  assert.equal(bank.byId.get(served.id)?.canonical, served.canonical, 'built-in version kept');
  assert.ok(bank.pool.some((q) => q.id === `${served.id}@v1` && q.canonical === 'zzz'), 'new players get v1');
  await saveQuestion(admin, 'escape', served.id, { ...row, question: 'Edited again: type yyy.', answer: 'yyy', variants: '' }, true, 'second edit');
  assert.equal((await escapeBank()).byId.get(`${served.id}@v1`)?.canonical, 'zzz', 'v1 kept after v2');

  // Revert: to v1, then to built in. History lists every version.
  const newest = async () => (await escapeBank()).pool.find((q) => q.id.startsWith(`${served.id}@`))?.canonical;
  await revertQuestion(admin, 'escape', served.id, 1, 'v2 was wrong');
  assert.equal(await newest(), 'zzz');
  await revertQuestion(admin, 'escape', served.id, 0, 'back to built in');
  assert.equal(await newest(), served.canonical);
  assert.deepEqual((await questionHistory(admin, 'escape', served.id)).versions.map((v) => v.version), [4, 3, 2, 1]);

  // Validation blocks a save; source warnings never do.
  const aw04 = breaker.questions.find((q) => q.id === 'aw-04')!.row;
  await rejects(() => saveQuestion(admin, 'breaker', 'aw-04', { ...aw04, wrong_1: aw04.correct }, true, 'dup'), 'invalid');
  await rejects(() => saveQuestion(admin, 'breaker', 'aw-04', aw04, true, 'same'), 'unchanged');
  const w = await saveQuestion(admin, 'breaker', 'aw-04', { ...aw04, question: 'When does a game night open each evening?' }, true, 'wording');
  assert.ok(w.warnings.some((x) => x.startsWith('Text changed since its doc source')), 'doc-sourced edit warns');
  const added = { ...aw04, question: 'AI Week ends on Fri 12 Dec. True?', correct: 'No', wrong_1: 'Yes', wrong_2: 'Maybe', wrong_3: 'Never', hint: 'Check the date.' };
  const fresh = await saveQuestion(admin, 'breaker', 'aw-99', added, true, 'new');
  assert.ok(fresh.warnings.some((x) => x.startsWith('Mentions AI Week')) && fresh.warnings.some((x) => x.includes('12 Dec 2026 is a Sat')), `new company fact warns: ${fresh.warnings}`);
  assert.deepEqual(checkRow('challenge', 'c9', { day: '1', type: 'safe_or_not', prompt: 'x', answer: 'maybe', explanation: 'y' }).errors, ['answer must be safe or unsafe.']);

  // CSV: report first; any error refuses the import; the clean file saves.
  const csv = await exportQuestions(admin, 'escape');
  assert.ok(csv.startsWith('﻿id,room,question,answer'), 'export has the import columns');
  const header = 'id,room,question,answer,variants,hint1,hint2,explanation,live';
  const good = 'r9-new,1,What is AI short for?,artificial intelligence,,Two words.,Artificial ___.,AI is artificial intelligence.,no';
  const bad = await importQuestions(admin, 'escape', `${header}\r\n${good}\r\nr9-bad,9,Q,,,,,,maybe`, true, 'import');
  assert.equal(bad.saved, 0, 'errors refuse the whole import');
  assert.deepEqual(bad.lines.map((l) => l.action), ['add', 'error']);
  const ok = await importQuestions(admin, 'escape', `${header}\r\n${good}`, true, 'import');
  assert.equal(ok.saved, 1);
  assert.equal((await importQuestions(admin, 'escape', `${header}\r\n${good}`, false, '')).lines[0].action, 'same', 're-import is a no-op');
  assert.ok(!(await escapeBank()).pool.some((q) => q.id.startsWith('r9-new')), 'imported as draft (live=no)');

  // Hot Seat: an edit is a new bank version, made active; the old one stays to switch back.
  const hs = await hotSeatStore().activeBankId();
  const hsQ = (await listQuestions(admin, 'hotseat')).questions[0];
  await saveQuestion(admin, 'hotseat', hsQ.id, { ...hsQ.row, explanation: `${hsQ.row.explanation} (edited)` }, true, 'clarify');
  const hs2 = await hotSeatStore().activeBankId();
  assert.notEqual(hs2, hs, 'new bank active');
  assert.ok(await hotSeatStore().getBank(hs), 'old bank kept');
  assert.ok((await hotSeatStore().getBank(hs2))!.questions.find((q) => q.id === hsQ.id)!.explanation.endsWith('(edited)'));

  // Treasure: masked, values never in the audit log.
  await rejects(() => setTreasure(user, 'Under the big plant by the lifts.', 'KEY-ABC-123', 'x'), 'admin');
  await rejects(() => setTreasure(admin, 'PLACEHOLDER: set the real clue', '', 'set'), 'placeholder');
  await setTreasure(admin, 'Under the big plant by the lifts.', 'KEY-ABC-123', 'real treasure');
  assert.deepEqual(await defaultDeps().store.getTreasure(), { clue: 'Under the big plant by the lifts.', keyCode: 'KEY-ABC-123' });
  const status = JSON.stringify(await treasureStatus(admin));
  assert.ok(status.includes('"set":true') && !status.includes('plant') && !status.includes('ABC'), `masked: ${status}`);
  const t = (await auditLog({ action: 'treasure.set' }))[0];
  assert.ok(!JSON.stringify(t).includes('plant') && !JSON.stringify(t).includes('KEY-ABC'), 'audit has no treasure values');
  assert.deepEqual(t.detail, { reason: 'real treasure', clueChanged: true, keyChanged: true });

  const actions = new Set((await auditLog()).map((e) => e.action));
  for (const a of ['question.live', 'question.edit', 'question.add', 'question.revert', 'questions.import', 'questions.export', 'treasure.set']) assert.ok(actions.has(a), `audit has ${a}`);
  console.log('questions ok (0027 append-only, draft → live, served version kept, revert, CSV report, Hot Seat bank version, treasure masked)');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
