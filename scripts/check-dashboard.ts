// §7 admin dashboard on the memory stores: organisers only; game states follow overrides and the dry run; the
// pre-event checklist turns each item red and green (close time confirm is undone by a window edit); items that need
// the database say so instead of failing.
// Run: npx tsx --conditions=react-server scripts/check-dashboard.ts
import assert from 'node:assert/strict';
import { auditLog } from '../src/lib/audit';
import { confirmCloseTime, dashboard } from '../src/lib/admin/dashboard';
import { setDryRun, setGameOverride, setGameWindow } from '../src/lib/admin/tools';
import { listQuestions, saveQuestion, setTreasure } from '../src/lib/questions/editor';

const admin = { email: 'admin@x', playerKey: 'admin', displayName: 'Admin', isAdmin: true };
const user = { ...admin, isAdmin: false };
const check = async (label: string) => (await dashboard(admin)).checklist.find((c) => c.label === label)!;
const state = async (id: string) => (await dashboard(admin)).games.find((g) => g.id === id)!.state;

async function main(): Promise<void> {
  await assert.rejects(() => dashboard(user), (e: { code?: string }) => e.code === 'admin');
  const v = await dashboard(admin);
  assert.match(v.now.time, /^\d{2}:\d{2}$/);
  assert.equal(v.checklist.length, 7, 'treasure, questions, close time, dry run, forced, test mode, reconcile');
  assert.ok(v.counts.people > 0 && v.counts.registered >= 1);
  assert.equal(v.counts.runsToday, null, 'mock: runs need the database');
  assert.equal((await check('Reconcile shows 0')).ok, null, "mock: reconcile can't be checked, not failed");
  assert.equal((await check('Treasure not set')).ok, false, 'the demo treasure is not a real one');
  await setTreasure(admin, 'Behind the blue door on floor two.', 'CHECK-KEY-42', 'check');
  assert.equal((await check('Treasure set')).ok, true);
  assert.equal((await check('Questions reviewed')).ok, true);
  assert.equal((await check('Your test mode off')).ok, true);

  // Close time: confirm, then a window edit un-confirms.
  assert.equal((await check('Hot Seat close time confirmed')).ok, false);
  await confirmCloseTime(admin, 'confirmed with the owner');
  assert.equal((await check('Hot Seat close time confirmed')).ok, true);
  await setGameWindow(admin, 'hot-seat', { opens: '21:30', closes: '23:45', closesNextDay: 0 }, 'later close');
  assert.equal((await check('Hot Seat close time confirmed')).ok, false, 'edit after confirming shows it unconfirmed');
  await setGameWindow(admin, 'hot-seat', null, 'back to default');
  assert.equal((await check('Hot Seat close time confirmed')).ok, true);
  assert.equal((await auditLog({ action: 'checklist.close_time' }))[0].detail.reason, 'confirmed with the owner');

  // Forced games and the dry run show in both the game list and the checklist.
  await setGameOverride(admin, 'agent-breaker', 'open', 'check');
  assert.equal(await state('agent-breaker'), 'forced open');
  assert.equal((await check('No game forced open or closed')).ok, false);
  await setGameOverride(admin, 'agent-breaker', null, 'check');
  assert.equal((await check('No game forced open or closed')).ok, true);
  await setDryRun(admin, true, 'check');
  assert.equal(await state('hot-seat'), 'open (dry run)');
  assert.equal((await check('Dry run off')).ok, false);
  await setDryRun(admin, false, 'check');
  assert.equal((await check('Dry run off')).ok, true);

  // A live question with a source warning fails "Questions reviewed".
  const aw = (await listQuestions(admin, 'breaker')).questions.find((q) => q.id === 'aw-07')!;
  await saveQuestion(admin, 'breaker', 'aw-07', { ...aw.row, question: 'On which day are the AI Week awards announced?' }, true, 'wording');
  const q = await check('Questions reviewed');
  assert.ok(q.ok === false && q.detail.includes('aw-07'), q.detail);
  console.log('dashboard ok (states, counts, 7-item checklist, close-time confirm undone by a window edit)');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
