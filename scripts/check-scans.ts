// §6 QR booth scans, end to end on the memory stores (mock mode): manager +10 to their VP, repeat updates without
// points, retry with the same key keeps the answer, IC blocked, director credits their VP, bad token rejected,
// unmapped scanner's scan kept and attached once mapped, per-email rate limit. Plus the QR SVG/PNG/ZIP render.
// Run: npx --yes tsx@4.19.2 --conditions=react-server scripts/check-scans.ts
import assert from 'node:assert/strict';
import { unzipSync } from 'fflate';
import { devPeople } from '../src/lib/people/dev';
import { peopleStore } from '../src/lib/people/store';
import { resolveVp } from '../src/lib/people/vp';
import { qrPng, qrSvg, qrZip, scanUrl } from '../src/lib/scans/qr';
import { adoption, adoptionDetail, baselineStatus, boothBaseline, saveSolution, setBaseline, submitScan, type ScanInput } from '../src/lib/scans/service';
import { scanStore } from '../src/lib/scans/store';

const admin = { isAdmin: true };
const people = devPeople();
const at = (level: string, group = 0) => people.filter((p) => p.roleLevel === level)[group];
const vp0 = at('vp', 0);
const manager = people.find((p) => p.roleLevel === 'manager' && p.vpEmail === vp0.email)!;
const director = people.find((p) => p.roleLevel === 'director' && p.vpEmail !== vp0.email)!;
const ic = at('ic');

async function rejects(p: Promise<unknown>, code: string) {
  await assert.rejects(p, (e: { code?: string }) => e.code === code, code);
}

async function main(): Promise<void> {
  const s = await saveSolution(admin, { name: 'Check Booth', description: 'For the scan check.', presenting_team: 'QA', owner_vp_email: vp0.email, booth_day: '2' }, null);
  const scan = (email: string, extra: Partial<ScanInput> = {}) => submitScan({ solutionId: s.id, token: s.qrToken, email, choice: 'adopt', comment: '', key: crypto.randomUUID(), ...extra }, `ip-${Math.random()}`);

  // Manager: +10 to their VP.
  const key = 'k-manager-1';
  const first = await scan(manager.email.toUpperCase(), { key });
  assert.deepEqual(first, { points: 10, repeat: false, vpName: vp0.name, solutionName: 'Check Booth' });
  // Retry of the same submit (same idempotency key): same answer, still one scan.
  assert.equal((await scan(manager.email, { key })).points, 10);
  // Repeat scan: updates choice + comment, no points.
  const again = await scan(manager.email, { choice: 'no', comment: 'Changed my mind' });
  assert.deepEqual([again.points, again.repeat], [0, true]);
  const stored = await scanStore().getScan(s.id, manager.email);
  assert.deepEqual([stored?.choice, stored?.comment], ['no', 'Changed my mind']);
  assert.equal((await scanStore().listScans(s.id)).length, 1, 'one scan per person per solution');

  // IC: blocked with the friendly message.
  await rejects(scan(ic.email), 'not_allowed');
  await rejects(scan('nobody@nowhere.example'), 'not_on_list');
  // Director: credits their own VP.
  const d = await scan(director.email);
  assert.equal(d.vpName, people.find((p) => p.email === director.vpEmail)?.name);
  // Bad token.
  await rejects(scan(manager.email, { token: 'x'.repeat(32) }), 'bad_link');

  // Unmapped lead (no VP, manager chain broken): scan is kept; once HRMS maps them, it resolves to the VP.
  const store = peopleStore();
  const orphan = { ...manager, email: 'orphan.lead@mediamint.com', name: 'Orphan Lead', roleLevel: 'lead' as const, vpEmail: null, vpName: null, managerEmail: 'gone@mediamint.com', directorEmail: null };
  await store.add(orphan);
  const o = await scan(orphan.email);
  assert.deepEqual([o.points, o.vpName], [10, null]);
  assert.equal((await resolveVp(orphan.email, (e) => store.get(e))).vpEmail, null);
  await store.upsertMany([{ ...orphan, managerEmail: manager.email }]);
  assert.equal((await resolveVp(orphan.email, (e) => store.get(e))).vpEmail, vp0.email, 'points attach after mapping');

  // Adoption views.
  const row = (await adoption(admin)).find((r) => r.id === s.id)!;
  assert.deepEqual([row.total, row.counts.adopt, row.counts.no], [3, 2, 1]);
  const detail = await adoptionDetail(admin, s.id);
  assert.equal(detail.find((r) => r.email === orphan.email)?.vp, vp0.name);
  await assert.rejects(adoption({ isAdmin: false }), /Organisers only/);

  // Rate limit per email (15 per 10 minutes).
  for (let i = 0; i < 14; i++) await scan(director.email); // 1 earlier + 14 = the 15 allowed
  await rejects(scan(director.email), 'slow_down');

  // QR: SVG has the name, PNG is a real PNG, ZIP has both files per solution.
  const url = scanUrl('https://aiweek.example', s);
  assert.match(url, new RegExp(`/scan/${s.id}\\?k=`));
  assert.match(qrSvg(url, 'Check Booth'), /<text[^>]*>Check Booth<\/text>/);
  assert.deepEqual([...qrPng(url, 'Check Booth').slice(0, 4)], [0x89, 0x50, 0x4e, 0x47]);
  const zip = unzipSync(qrZip('https://aiweek.example', [s]));
  assert.deepEqual(Object.keys(zip).sort(), [`${s.id}.png`, `${s.id}.svg`]);
  // §8 booth baseline: off = nothing; on = 5 per active pre-event solution to its owner VP (a director owner credits
  // their VP); editing a solution recalculates; a solution with no owner VP is listed and earns nothing.
  assert.equal((await boothBaseline()).size, 0, 'baseline off by default');
  const pre = (await scanStore().listSolutions()).filter((x) => x.preEvent && x.active);
  const expected = new Map<string, number>();
  for (const x of pre) if (x.ownerVpEmail) expected.set(x.ownerVpEmail, (expected.get(x.ownerVpEmail) ?? 0) + 5);
  await setBaseline(admin, true);
  const on = await boothBaseline();
  assert.deepEqual(new Map([...on].map(([k, v]) => [k, v.points])), expected);
  await saveSolution(admin, { name: 'Check Booth', description: 'For the scan check.', presenting_team: 'QA', owner_vp_email: director.email, booth_day: '2', pre_event: 'true' }, s.id);
  assert.equal((await boothBaseline()).get(director.vpEmail!)!.points, (expected.get(director.vpEmail!) ?? 0) + 5, 'director-owned credits their VP');
  await saveSolution(admin, { name: 'Unowned Booth', description: '', presenting_team: 'QA', owner_vp_email: '', booth_day: '3', pre_event: 'true' }, null);
  assert.deepEqual((await baselineStatus(admin)).unowned, ['Unowned Booth']);
  await setBaseline(admin, false);
  assert.equal((await boothBaseline()).size, 0, 'baseline removed');

  console.log('scans ok');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
