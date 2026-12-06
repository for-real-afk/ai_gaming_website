// §5 VP board on the memory stores (mock mode): a manager's scan +10, a repeat adds nothing, a director credits
// their VP, solutions add their tool's points and a rejection removes them, the booth baseline shows as its own
// part, unmapped points attach once the person is mapped, game/challenge points never roll up, equal totals rank
// by who reached them first.
// Run: npx --yes tsx@4.19.2 --conditions=react-server scripts/check-vp-board.ts
import assert from 'node:assert/strict';
import { rejectCreation, submitCreation } from '../src/lib/creations/service';
import { devPeople } from '../src/lib/people/dev';
import { peopleStore } from '../src/lib/people/store';
import { saveSolution, setBaseline, submitScan } from '../src/lib/scans/service';
import { computeVpBoard, type VpRow } from '../src/lib/vpBoard';

const admin = { email: 'admin@x', playerKey: 'admin', displayName: 'Admin', isAdmin: true };
const people = devPeople();
const vps = people.filter((p) => p.roleLevel === 'vp');
const [vpA, vpB] = vps;
const managerA = people.find((p) => p.roleLevel === 'manager' && p.vpEmail === vpA.email)!;
const directorB = people.find((p) => p.roleLevel === 'director' && p.vpEmail === vpB.email)!;
const leadA = people.find((p) => p.roleLevel === 'lead' && p.vpEmail === vpA.email)!;
const as = (p: { email: string; name: string }) => ({ email: p.email, playerKey: p.email, displayName: p.name, isAdmin: false });

const rowOf = async (vpEmail: string): Promise<VpRow> => (await computeVpBoard()).rows.find((r) => r.vpEmail === vpEmail)!;

async function main(): Promise<void> {
  const before = await computeVpBoard();
  assert.equal(before.rows.length, vps.length, 'every VP listed, even at 0');
  const a0 = before.rows.find((r) => r.vpEmail === vpA.email)!;
  const b0 = before.rows.find((r) => r.vpEmail === vpB.email)!;

  const s = await saveSolution(admin, { name: 'VP Check Booth', description: '', presenting_team: 'QA', owner_vp_email: vpB.email, booth_day: '2' }, null);
  const scan = (email: string) => submitScan({ solutionId: s.id, token: s.qrToken, email, choice: 'adopt', comment: '', key: crypto.randomUUID() }, `ip-${Math.random()}`);

  // Manager scan +10 to their VP; a repeat adds nothing.
  await scan(managerA.email);
  await scan(managerA.email);
  let a = await rowOf(vpA.email);
  assert.equal(a.parts.scans.points - a0.parts.scans.points, 10);
  // Director scan credits the director's VP.
  await scan(directorB.email);
  const b = await rowOf(vpB.email);
  assert.equal(b.parts.scans.points - b0.parts.scans.points, 10);

  // Solutions: tool points to the submitter's VP; rejection removes them.
  const day = new Date('2026-12-09T06:00:00Z');
  const sol = await submitCreation(as(leadA), { name: '', team: '', manager: '', description: 'VP board check tool', tool: 'apps_script', link: '', key: crypto.randomUUID() }, day);
  a = await rowOf(vpA.email);
  assert.equal(a.parts.solutions.points - a0.parts.solutions.points, 8);
  await rejectCreation(admin, sol.id, 'test');
  a = await rowOf(vpA.email);
  assert.equal(a.parts.solutions.points - a0.parts.solutions.points, 0);
  assert.equal(a.total, a.parts.scans.points + a.parts.solutions.points + a.parts.baseline.points, 'total = parts (no game/challenge points)');

  // Booth baseline appears as its own part.
  await setBaseline(admin, true);
  const withBaseline = await computeVpBoard();
  assert.ok(withBaseline.rows.some((r) => r.parts.baseline.points > 0));
  await setBaseline(admin, false);

  // Unmapped: points held aside, attached once the person is mapped.
  const store = peopleStore();
  const orphan = { ...leadA, email: 'vp-check-orphan@mediamint.com', name: 'VP Check Orphan', vpEmail: null, vpName: null, managerEmail: 'nobody@mediamint.com', directorEmail: null };
  await store.add(orphan);
  const u0 = (await computeVpBoard()).unmapped.points;
  await scan(orphan.email);
  const mid = await computeVpBoard();
  assert.equal(mid.unmapped.points - u0, 10, 'unmapped points kept');
  const aMid = mid.rows.find((r) => r.vpEmail === vpA.email)!;
  await store.upsertMany([{ ...orphan, managerEmail: managerA.email }]);
  const after = await computeVpBoard();
  assert.equal(after.unmapped.points, u0, 'unmapped cleared after mapping');
  assert.equal(after.rows.find((r) => r.vpEmail === vpA.email)!.total - aMid.total, 10, 'points attach to the VP once mapped');

  // Ranks: sorted by total; equal totals ordered by reachedAt (earlier first) and only identical time shares a rank.
  for (let i = 1; i < after.rows.length; i++) {
    const [p, q] = [after.rows[i - 1], after.rows[i]];
    assert.ok(p.total > q.total || (p.total === q.total && (p.reachedAt ?? '~') <= (q.reachedAt ?? '~')), 'order');
    assert.ok(q.rank > p.rank || (q.rank === p.rank && p.total === q.total && p.reachedAt === q.reachedAt));
  }
  // Contributors and per-contributor are consistent.
  const r = after.rows.find((x) => x.contributors > 0)!;
  assert.equal(r.perContributor, Math.round((10 * (r.parts.scans.points + r.parts.solutions.points)) / r.contributors) / 10);

  console.log('vp board ok');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
