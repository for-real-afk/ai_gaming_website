// §7 Solution Creation on the memory stores (mock mode): each tool gives its points, a rejection drops them to 0,
// a tool change recalculates, a retry with the same key is one row, duplicates and the 6th of the day are blocked,
// the Solutions log filters by VP/tool/date and exports CSV.
// Run: npx --yes tsx@4.19.2 --conditions=react-server scripts/check-creations.ts
import assert from 'node:assert/strict';
import { adminCreations, creationsCsv, myCreations, rejectCreation, restoreCreation, setCreationTool, submitCreation, type CreationInput } from '../src/lib/creations/service';
import { devPeople } from '../src/lib/people/dev';
import { VP_POINTS } from '../src/lib/points';

const vp = devPeople().find((p) => p.roleLevel === 'vp')!;
const someone = devPeople().find((p) => p.roleLevel === 'lead' && p.vpEmail === vp.email)!;
const user = { email: someone.email, playerKey: someone.email, displayName: someone.name, isAdmin: false };
const admin = { ...user, isAdmin: true };
const day = new Date('2026-12-09T06:00:00Z'); // Wed 11:30 IST
const input = (description: string, extra: Partial<CreationInput> = {}): CreationInput => ({ name: '', team: '', manager: '', description, tool: 'mia', link: '', key: crypto.randomUUID(), ...extra });
const rejects = (p: Promise<unknown>, code: string) => assert.rejects(p, (e: { code?: string }) => e.code === code, code);

async function main(): Promise<void> {
  // Each tool gives the points in points.ts.
  const mia = await submitCreation(user, input('Pacing note drafter', { tool: 'mia', link: 'https://example.com/x' }), day);
  const gas = await submitCreation(user, input('UTM checker sheet', { tool: 'apps_script' }), day);
  const cl = await submitCreation(user, input('Call summariser', { tool: 'claude' }), day);
  assert.deepEqual([mia.points, gas.points, cl.points], [VP_POINTS.solution.mia, VP_POINTS.solution.apps_script, VP_POINTS.solution.claude]);
  assert.deepEqual([mia.points, gas.points, cl.points], [10, 8, 6]);

  // Retry of the same submit = same row.
  const key = 'retry-key-1';
  const a = await submitCreation(user, input('Retry me', { key }), day);
  const b = await submitCreation(user, input('Retry me', { key }), day);
  assert.equal(a.id, b.id);

  // Duplicate description (case/space-insensitive) blocked; 6th of the day blocked; bad link rejected.
  await rejects(submitCreation(user, input('  pacing NOTE   drafter '), day), 'duplicate');
  await submitCreation(user, input('Fifth one'), day);
  await rejects(submitCreation(user, input('Sixth one'), day), 'daily_limit');
  await rejects(submitCreation(user, input('Next day', { link: 'javascript:alert(1)' }), new Date('2026-12-10T06:00:00Z')), 'bad_link');
  await submitCreation(user, input('Next day is fine'), new Date('2026-12-10T06:00:00Z'));

  // Not an organiser: no log, no reject.
  await rejects(adminCreations(user), 'admin');
  await rejects(rejectCreation(user, mia.id, 'x'), 'admin');

  // Tool change recalculates; rejection drops to 0 and shows on "Your solutions"; restore brings it back.
  await setCreationTool(admin, cl.id, 'mia');
  await rejectCreation(admin, gas.id, 'Built before AI Week');
  const mine = (await myCreations(user)).mine;
  const pts = (id: string) => mine.find((c) => c.id === id)!.points;
  assert.deepEqual([pts(cl.id), pts(gas.id)], [10, 0]);
  assert.equal(mine.find((c) => c.id === gas.id)!.rejectReason, 'Built before AI Week');
  await rejects(rejectCreation(admin, mia.id, '   '), 'reason');
  await restoreCreation(admin, gas.id);
  assert.equal((await myCreations(user)).mine.find((c) => c.id === gas.id)!.points, 8);

  // Log: VP resolved from people; filters by VP, tool and IST date; CSV.
  const log = await adminCreations(admin, { vp: vp.email });
  assert.ok(log.rows.length >= 7 && log.rows.every((r) => r.vpEmail === vp.email));
  assert.ok(log.vps.some((v) => v.email === vp.email));
  assert.ok((await adminCreations(admin, { tool: 'apps_script' })).rows.every((r) => r.tool === 'apps_script'));
  const wed = await adminCreations(admin, { from: '2026-12-09', to: '2026-12-09' });
  assert.ok(wed.rows.length === 5 && wed.rows.every((r) => r.day === '2026-12-09'));
  const csv = creationsCsv(log.rows);
  assert.ok(csv.startsWith('id,logged_at,name') && csv.includes('Pacing note drafter'));

  console.log('creations ok');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
