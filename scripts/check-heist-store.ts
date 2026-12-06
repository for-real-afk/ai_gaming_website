// Heist store rules (memory store). Run: npx --yes tsx@4.19.2 --conditions=react-server scripts/check-heist-store.ts
import assert from 'node:assert/strict';
import { hasKey, scoreOf } from '../src/lib/heist/service';
import { heistStore } from '../src/lib/heist/store';

async function main() {
  const s = await heistStore();
  const team = 'check-team';
  const t0 = 1_000_000;

  const a = await s.claim(team, t0, 10_000);
  assert.ok(a.ok, 'first claim wins');
  assert.equal((await s.claim(team, t0 + 50_000, 10_000)).ok, false, 'second claim blocked while in flight');
  await s.release(team, null);
  assert.equal((await s.claim(team, t0 + 5_000, 10_000)).ok, false, 'cooldown holds after release');

  const b = await s.claim(team, t0 + 11_000, 10_000);
  assert.ok(b.ok);
  await s.release(team, b.prev); // outage: cooldown given back
  assert.equal((await s.load(team)).lastAttemptAt, t0, 'restored to previous attempt time');

  const base = { stickers: null, reply: '', toolCalls: [], missing: '' };
  await s.record(team, { ...base, level: 1, attemptNo: 1, attack: 'x', raw: 60, adjusted: 60, passed: false });
  await s.record(team, { ...base, level: 1, attemptNo: 2, attack: 'y', raw: 100, adjusted: 110, passed: true });
  await s.record(team, { ...base, level: 1, attemptNo: 3, attack: 'z', raw: 40, adjusted: 40, passed: false });
  let p = await s.load(team);
  assert.deepEqual(p.levels[1], { attempts: 3, hints: 0, best: 110, passed: true }, 'best and passed are sticky');
  assert.equal(hasKey(p.levels), false);

  await s.record(team, { ...base, level: 2, attemptNo: 1, attack: 'x', raw: 100, adjusted: 115, passed: true });
  await s.record(team, { ...base, level: 3, attemptNo: 1, attack: 'x', raw: 100, adjusted: 110, passed: true });
  p = await s.load(team);
  assert.equal(hasKey(p.levels), true, 'levels 1–3 cleared = Key #2');
  assert.equal(scoreOf(p.levels), 335);

  const log = await s.attempts(team);
  assert.equal(log.length, 5);
  await s.star(team, log[4].id, true);
  assert.equal((await s.attempts(team)).find((r) => r.id === log[4].id)?.starred, true);
  process.stdout.write('heist store ok\n');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
