// §10 admin tools on the memory stores (mock mode): adjustments validate and reach the VP board, game override beats
// the window both ways, reset-run lets a player start again, Unmapped lists a stray submitter until they're mapped,
// merge removes the duplicate, and every change lands in the audit log.
// Run: npx --yes tsx@4.19.2 --conditions=react-server scripts/check-admin.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NextRequest } from 'next/server';
import { isDisabled, refuseDisabled } from '../src/lib/disabled';
import { auditLog } from '../src/lib/audit';
import { GO_LIVE_PHRASE, gameControl, setGameWindow, addAdjustment, goLiveReset, listAdjustments, mergePeople, resetRun, setDryRun, setGameOverride, unmapped } from '../src/lib/admin/tools';
import { removePerson, searchUsers, setPersonFlag, updatePerson } from '../src/lib/admin/users';
import { memoryStore } from '../src/lib/breaker/store';
import { submitCreation } from '../src/lib/creations/service';
import { dayState, serverNow, startChallenge } from '../src/lib/challenge/service';
import { creationStore } from '../src/lib/creations/store';
import { assertGameOpen, isDryRun } from '../src/lib/gameWindow';
import { saveSolution, submitScan } from '../src/lib/scans/service';
import { scanStore } from '../src/lib/scans/store';
import { DEV_OWNER_EMAIL, devPeople } from '../src/lib/people/dev';
import { peopleStore } from '../src/lib/people/store';
import { computeVpBoard } from '../src/lib/vpBoard';

const admin = { email: 'admin@x', playerKey: 'admin', displayName: 'Admin', isAdmin: true };
const user = { ...admin, isAdmin: false };
const people = devPeople();
const vpA = people.find((p) => p.roleLevel === 'vp')!;
const ic = people.find((p) => p.roleLevel === 'ic' && p.vpEmail === vpA.email) ?? people.find((p) => p.roleLevel !== 'vp')!;

const rejects = async (f: () => Promise<unknown>, code: string) => assert.rejects(f, (e: { code?: string }) => e.code === code);
const vpTotal = async (email: string) => (await computeVpBoard()).rows.find((r) => r.vpEmail === email)!.total;

async function main(): Promise<void> {
  // Adjustments: organisers only, whole non-zero points, a reason, VP adjustments only for VPs.
  await rejects(() => addAdjustment(user, { kind: 'person', target: ic.email, delta: 5, reason: 'bonus' }), 'admin');
  await rejects(() => addAdjustment(admin, { kind: 'person', target: ic.email, delta: 0, reason: 'bonus' }), 'delta');
  await rejects(() => addAdjustment(admin, { kind: 'person', target: ic.email, delta: 5, reason: ' ' }), 'reason');
  await rejects(() => addAdjustment(admin, { kind: 'vp', target: ic.email, delta: 5, reason: 'bonus' }), 'not_vp');
  await rejects(() => addAdjustment(admin, { kind: 'person', target: 'nobody@x.example', delta: 5, reason: 'bonus' }), 'unknown');
  const before = await vpTotal(vpA.email);
  await addAdjustment(admin, { kind: 'vp', target: vpA.email, delta: -15, reason: 'duplicate scans' });
  assert.equal(await vpTotal(vpA.email), before - 15, 'VP adjustment counts on the VP board');

  // Game control: closed beats an open window; open beats a closed one (today is outside every window).
  await setGameOverride(admin, 'agent-breaker', 'open', 'check');
  await assertGameOpen('agent-breaker');
  await setGameOverride(admin, 'agent-breaker', 'closed', 'check');
  await rejects(() => assertGameOpen('agent-breaker'), 'closed');
  await setGameOverride(admin, 'agent-breaker', null, 'check');
  await rejects(() => setGameOverride(admin, 'agent-breaker', 'open', ' '), 'reason');

  // Games: an edited challenge window is what the server enforces; invalid windows and missing reasons refused;
  // every change is audited with the reason and before/after.
  const monMorning = { date: '2026-12-07', minutes: 9 * 60 };
  const realP = { ...admin, playerKey: 'window-check', isAdmin: false };
  await rejects(() => startChallenge(realP, 1, monMorning), 'not_live');
  await setGameWindow(admin, 'challenge-mon', { opens: '08:00', closes: '16:00', closesNextDay: 1 }, 'early start');
  assert.equal((await startChallenge(realP, 1, monMorning)).kind, 'playing', 'edited window opens Monday 08:00');
  await setGameWindow(admin, 'challenge-mon', null, 'back to default');
  assert.equal((await gameControl(admin)).rows.find((r) => r.id === 'challenge-mon')?.edited, false);
  await rejects(() => setGameWindow(admin, 'hot-seat', { opens: '21:30', closes: '21:00', closesNextDay: 0 }, 'bad'), 'window');
  await rejects(() => setGameWindow(admin, 'hot-seat', { opens: '21:30', closes: '23:45', closesNextDay: 0 }, ''), 'reason');
  await setGameWindow(admin, 'hot-seat', { opens: '21:30', closes: '23:45', closesNextDay: 0 }, 'Sarthak confirmed');
  const view = await gameControl(admin);
  assert.ok(view.warnings.some((w) => /edited window/.test(w)), 'warning badge for an edited window');
  const entry = (await auditLog({ action: 'game.window' }))[0];
  assert.deepEqual([entry.target, entry.detail.reason, (entry.detail.after as { closes: string }).closes], ['hot-seat', 'Sarthak confirmed', '23:45']);
  await setGameWindow(admin, 'hot-seat', null, 'reset');

  // Reset run: the player's Breaker session is gone.
  const store = memoryStore();
  const t = new Date();
  await store.createSession({ playerKey: 'p-reset', status: 'active', startedAt: t, endsAt: null, hp: 100 } as never);
  assert.ok(await store.getSessionByPlayer('p-reset'));
  await resetRun(admin, 'agent-breaker', 'p-reset', 'check');
  assert.equal(await store.getSessionByPlayer('p-reset'), null, 'reset run removes the session');

  // Unmapped: a stray submitter shows with their points until mapped, then the points reach the VP.
  const stray = { email: 'stray.person@databeat.example', playerKey: 'stray.person@databeat.example', displayName: 'Stray', isAdmin: false };
  await submitCreation(stray, { name: '', team: '', manager: '', description: 'Admin check: unmapped solution', tool: 'mia', link: '', key: 'admin-check-0001' });
  const u = (await unmapped(admin)).find((r) => r.email === stray.email);
  assert.ok(u && u.pendingPoints > 0 && u.sources.includes('submitter'), 'stray submitter is unmapped with points waiting');
  const vpBefore = await vpTotal(vpA.email);
  await peopleStore().add({ ...ic, email: stray.email, name: 'Stray Person', employeeId: null, vpEmail: vpA.email });
  assert.ok(!(await unmapped(admin)).some((r) => r.email === stray.email), 'mapped person leaves Unmapped');
  assert.equal(await vpTotal(vpA.email), vpBefore + u.pendingPoints, 'their points attach to the VP');

  // Merge: the duplicate leaves the people list.
  await mergePeople(admin, stray.email, ic.email);
  assert.equal(await peopleStore().get(stray.email), null);

  // §3 Users: search shows company / role / VP / registration / sign-in and nothing else (no hashes or tokens);
  // edits need a reason and a real VP; flags and removal are audited; a registered person can't be removed.
  await rejects(() => searchUsers(user, ''), 'admin');
  const row = (await searchUsers(admin, ic.email)).rows[0];
  assert.deepEqual(Object.keys(row).sort(), ['company', 'disabled', 'email', 'lastSignIn', 'name', 'registered', 'roleLevel', 'testAccount', 'vpEmail', 'vpName']);
  assert.deepEqual([row.email, row.company, row.vpEmail, row.vpName], [ic.email, ic.company, ic.vpEmail, ic.vpName]);
  assert.equal((await searchUsers(admin, DEV_OWNER_EMAIL)).rows[0]?.registered, true, 'owner shows as registered');
  const edit = { company: 'DataBeat', roleLevel: 'lead' as const, vpEmail: vpA.email };
  await rejects(() => updatePerson(admin, ic.email, edit, ' '), 'reason');
  await rejects(() => updatePerson(user, ic.email, edit, 'check'), 'admin');
  await rejects(() => updatePerson(admin, ic.email, { ...edit, vpEmail: ic.email }, 'check'), 'self');
  const notVp = people.find((p) => p.roleLevel === 'manager')!;
  await rejects(() => updatePerson(admin, ic.email, { ...edit, vpEmail: notVp.email }, 'check'), 'not_vp');
  await rejects(() => updatePerson(admin, 'nobody@x.example', edit, 'check'), 'unknown');
  await updatePerson(admin, ic.email, edit, 'moved team');
  const edited = await peopleStore().get(ic.email);
  assert.deepEqual([edited?.company, edited?.roleLevel, edited?.vpEmail, edited?.vpName], ['DataBeat', 'lead', vpA.email, vpA.name]);
  const upd = (await auditLog({ action: 'people.update' }))[0];
  assert.deepEqual([upd.target, upd.detail.reason, (upd.detail.before as { company: string }).company], [ic.email, 'moved team', ic.company]);
  await updatePerson(admin, ic.email, { company: ic.company, roleLevel: ic.roleLevel, vpEmail: ic.vpEmail }, 'restore');
  await rejects(() => setPersonFlag(admin, ic.email, 'disabled', true, ''), 'reason');
  await rejects(() => setPersonFlag(user, ic.email, 'disabled', true, 'check'), 'admin');
  await setPersonFlag(admin, ic.email, 'disabled', true, 'left the company');
  await setPersonFlag(admin, ic.email, 'testAccount', true, 'QA login');
  const flagged = (await searchUsers(admin, ic.email)).rows[0];
  assert.deepEqual([flagged.disabled, flagged.testAccount], [true, true], 'flags show in search');
  // Disabled: mirrored into the flags middleware and currentPlayer read (5 s cache), refused with a sign-out.
  assert.ok(await isDisabled(ic.email.toUpperCase()), 'disabled email in flags');
  const page = refuseDisabled(new NextRequest('http://x.test/games', { headers: { cookie: 'sb-ref-auth-token=abc; other=1' } }));
  assert.equal(page.headers.get('location'), 'http://x.test/?error=disabled', 'page redirects to the message');
  assert.match(page.headers.get('set-cookie') ?? '', /sb-ref-auth-token=;.*Max-Age=0/, 'session cookie cleared');
  assert.doesNotMatch(page.headers.get('set-cookie') ?? '', /other=/, 'other cookies kept');
  const api = refuseDisabled(new NextRequest('http://x.test/api/hotseat', { headers: { cookie: 'sb-ref-auth-token=abc' } }));
  assert.equal(api.status, 403);
  assert.equal(((await api.json()) as { error: { code: string } }).error.code, 'disabled');
  assert.match(readFileSync('src/middleware.ts', 'utf8'), /isDisabled\(data\?\.claims\.email\)\)\) return refuseDisabled[\s\S]*runtime: 'nodejs'/, 'middleware checks disabled');
  assert.match(readFileSync('src/lib/breaker/team.ts', 'utf8'), /!email \|\| \(await isDisabled\(email\)\)\) return null/, 'currentPlayer checks disabled');
  await setPersonFlag(admin, ic.email, 'disabled', false, 'back');
  assert.equal(await isDisabled(ic.email), false, 'enable clears the flag');
  await setPersonFlag(admin, ic.email, 'testAccount', false, 'back');
  assert.deepEqual((await auditLog({ action: 'user.disable' }))[0].detail, { reason: 'left the company', before: false, after: true });
  await rejects(() => removePerson(admin, DEV_OWNER_EMAIL, 'check'), 'registered');
  await peopleStore().add({ ...ic, email: 'remove.me@databeat.example', name: 'Remove Me', employeeId: null });
  await rejects(() => removePerson(admin, 'remove.me@databeat.example', ''), 'reason');
  await removePerson(admin, 'remove.me@databeat.example', 'added by mistake');
  assert.equal(await peopleStore().get('remove.me@databeat.example'), null, 'removed');

  // §11 dry run: everything written is is_test; reset needs the phrase, deletes test rows only, turns the dry run off.
  const realScans = (await scanStore().listScans()).length;
  const realCreations = (await creationStore().list()).length;
  await rejects(() => setDryRun(user, true, 'check'), 'admin');
  await setDryRun(admin, true, 'check');
  assert.equal(await isDryRun(), true);
  await assertGameOpen('agent-breaker'); // windows open in a dry run
  assert.equal((await startChallenge(admin, 4, serverNow())).kind, 'playing', 'challenge days open in a dry run');
  const booth = await saveSolution(admin, { name: 'Dry Run Booth', description: '', presenting_team: 'QA', owner_vp_email: vpA.email, booth_day: '2' }, null);
  const manager = people.find((p) => p.roleLevel === 'manager')!;
  await submitScan({ solutionId: booth.id, token: booth.qrToken, email: manager.email, choice: 'adopt', comment: '', key: crypto.randomUUID() }, 'ip-dry');
  await submitCreation({ ...stray, email: manager.email, playerKey: manager.email }, { name: '', team: '', manager: '', description: 'Dry run check tool', tool: 'claude', link: '', key: 'admin-check-dry-0001' });
  await addAdjustment(admin, { kind: 'vp', target: vpA.email, delta: 4, reason: 'dry run test' });
  assert.ok((await scanStore().listScans()).some((x) => x.isTest), 'dry-run scan is_test');
  assert.ok((await creationStore().list()).some((x) => x.isTest), 'dry-run solution is_test');
  assert.ok((await listAdjustments()).some((x) => x.isTest), 'dry-run adjustment is_test');
  await rejects(() => goLiveReset(admin, 'reset'), 'confirm');
  await rejects(() => goLiveReset(user, GO_LIVE_PHRASE), 'admin');
  const deleted = await goLiveReset(admin, GO_LIVE_PHRASE);
  assert.ok(deleted.booth_scans >= 1 && deleted.solution_creations >= 1 && deleted.score_adjustments >= 1, `reset counts ${JSON.stringify(deleted)}`);
  assert.equal((await scanStore().listScans()).length, realScans, 'only test scans deleted');
  assert.equal((await creationStore().list()).length, realCreations, 'only test solutions deleted');
  assert.ok(!(await listAdjustments()).some((x) => x.isTest), 'test adjustments deleted');
  assert.ok(await scanStore().getSolution(booth.id), 'booth solutions stay');
  assert.ok(await peopleStore().get(manager.email), 'people stay');
  assert.equal(await isDryRun(), false, 'dry run off after reset');
  assert.equal((await dayState(admin, 4, serverNow())).kind, 'locked', 'dry-run challenge attempt deleted; day 4 locked again');

  const actions = (await auditLog()).map((e) => e.action);
  for (const a of ['adjust.vp', 'game.override', 'game.reset_run', 'user.merge', 'dryrun.on', 'dryrun.reset_for_go_live', 'people.update', 'user.disable', 'user.enable', 'user.test_account', 'user.real_account', 'people.remove']) assert.ok(actions.includes(a), `audit has ${a}`);
  console.log('admin ok');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
