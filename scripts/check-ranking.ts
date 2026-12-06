// Run: node scripts/check-ranking.ts  (Node 22.6+ strips types natively)
import assert from 'node:assert/strict';
import { competitionRank, rankWithTimeTiebreak } from '../src/lib/ranking.ts';

const ranks = (values: number[], dir: 'higher_is_better' | 'lower_is_better') =>
  competitionRank(values.map((v, i) => ({ v, n: String(i) })), (x) => x.v, dir, (x) => x.n).map((r) => [r.item.v, r.rank]);

assert.deepEqual(ranks([50, 90, 70, 90], 'higher_is_better'), [[90, 1], [90, 1], [70, 3], [50, 4]]);
assert.deepEqual(ranks([300, 240, 240], 'lower_is_better'), [[240, 1], [240, 1], [300, 3]]);
// Game boards: equal scores split by who got there first; same score and time share a rank; no time sorts last.
const timed = [
  { v: 90, at: '2026-12-08T17:00:00Z', n: 'a' },
  { v: 90, at: '2026-12-08T16:30:00Z', n: 'b' },
  { v: 90, at: '', n: 'c' },
  { v: 70, at: '2026-12-08T16:00:00Z', n: 'd' },
  { v: 70, at: '2026-12-08T16:00:00Z', n: 'e' },
  { v: 50, at: '2026-12-08T15:00:00Z', n: 'f' },
];
assert.deepEqual(
  rankWithTimeTiebreak(timed, (x) => x.v, (x) => x.at, 'higher_is_better', (x) => x.n).map((r) => `${r.item.n}${r.rank}`),
  ['b1', 'a2', 'c3', 'd4', 'e4', 'f6'],
);
process.stdout.write('ranking ok\n');
