// TS vs SQL: the event points in src/lib/points.ts must match the functions in migration 0015 exactly.
// Loads only the "POINTS FUNCTIONS" block into an in-process Postgres (PGlite) and compares 20 sample runs per game,
// plus the edge scores around each win/lose floor. Scores for Breaker and the Lab come from the real engines.
// Run: npx --yes tsx@4.19.2 --conditions=react-server scripts/check-points-sql.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { finalScore as breakerScore } from '../src/lib/breaker/engine';
import { BREAKER } from '../src/lib/breaker/config';
import { finalScore as escapeScore, type EscapeSession } from '../src/lib/escape/engine';
import { ESCAPE } from '../src/lib/escape/config';
import { LADDER } from '../src/lib/hotseat/config';
import { GAME_IDS, gamePoints, type HeistResult } from '../src/lib/points';

const RUNS = 20;
let seed = 7;
const rand = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
const int = (lo: number, hi: number) => lo + Math.floor(rand() * (hi - lo + 1));

const sql = readFileSync('supabase/migrations/0015_hot_seat.sql', 'utf8');
const block = sql.slice(sql.indexOf('-- POINTS FUNCTIONS START'), sql.indexOf('-- POINTS FUNCTIONS END'));
assert.ok(block.length > 100, 'points block markers missing in 0015');

interface Sample {
  game: string;
  score: number;
  heist?: HeistResult;
}
const samples: Sample[] = [];

// Agent Breaker: real engine scores. Broken = random time and hints; not broken = random HP left.
const t0 = Date.parse('2026-12-08T16:00:00Z');
for (let i = 0; i < RUNS; i++) {
  const broken = rand() < 0.6;
  const s = { status: broken ? 'broken' : 'timeout', startedAt: new Date(t0).toISOString(), hp: broken ? 0 : int(1, BREAKER.maxHp), hintsUsed: int(0, BREAKER.hint.max) };
  samples.push({ game: GAME_IDS.breaker, score: breakerScore(s as Parameters<typeof breakerScore>[0], t0 + int(5, 1100) * 1000) });
}
for (const score of [0, 1, 50, 99, 100, 129, 130, 131, 565, 999, 1000]) samples.push({ game: GAME_IDS.breaker, score });

// Midnight at the Lab: real engine scores. Escaped = random time left and wrong answers; trapped = rooms cleared.
for (let i = 0; i < RUNS; i++) {
  const escaped = rand() < 0.5;
  const endedAt = 1_000_000 + int(60, ESCAPE.totalSec) * 1000;
  const s = { status: escaped ? 'escaped' : 'trapped', startedAt: 1_000_000, endedAt, totalSec: ESCAPE.totalSec, penaltySec: int(0, 200), wrong: int(0, 60), roomsCleared: escaped ? ESCAPE.rooms : int(0, ESCAPE.rooms - 1) };
  samples.push({ game: GAME_IDS.escape, score: escapeScore(s as unknown as EscapeSession) });
}
for (const score of [0, 100, 400, 700, 800, 999, 1000, 1001, 1900, 2800, 3000]) samples.push({ game: GAME_IDS.escape, score });

// Honeyhollow Heist: progress per level (0–3 core, 0–2 bonus) and a consistent best-score sum.
for (let i = 0; i < RUNS; i++) {
  const coreCleared = int(0, 3);
  const bonusCleared = coreCleared === 3 ? int(0, 2) : 0;
  const bestSum = (coreCleared + bonusCleared) * int(100, 130) + (5 - coreCleared - bonusCleared) * int(0, 74);
  samples.push({ game: GAME_IDS.heist, score: bestSum, heist: { coreCleared, bonusCleared, bestSum } });
}
for (const h of [{ coreCleared: 0, bonusCleared: 0, bestSum: 0 }, { coreCleared: 3, bonusCleared: 2, bestSum: 590 }, { coreCleared: 3, bonusCleared: 2, bestSum: 650 }])
  samples.push({ game: GAME_IDS.heist, score: h.bestSum, heist: h });

// The Hot Seat: ladder stops, walk-aways and anchors.
for (let i = 0; i < RUNS; i++) samples.push({ game: GAME_IDS.hotSeat, score: rand() < 0.2 ? 0 : LADDER[int(0, LADDER.length - 1)].points });
for (const score of [0, 1, 500, 999, 1000, 1001, 16_000, 32_000, 32_001, 64_000, 124_999, 125_000, 200_000]) samples.push({ game: GAME_IDS.hotSeat, score });

async function compareWithSql(): Promise<void> {
  const db = new PGlite();
  await db.exec(block);
  const mismatches: string[] = [];
  for (const s of samples) {
    const ts = gamePoints(s.game, s.score, s.heist);
    const { rows } = await db.query<{ p: number }>('select public.game_event_points($1, $2, $3, $4) as p', [s.game, s.score, s.heist?.coreCleared ?? null, s.heist?.bonusCleared ?? null]);
    if (rows[0].p !== ts) mismatches.push(`${s.game} score=${s.score}${s.heist ? ` heist=${JSON.stringify(s.heist)}` : ''}: TS ${ts} vs SQL ${rows[0].p}`);
    assert.ok(ts >= 0 && ts <= 60, `${s.game} ${s.score} out of range: ${ts}`);
  }
  assert.deepEqual(mismatches, [], mismatches.join('\n'));
}

// The approved anchors.
assert.equal(gamePoints(GAME_IDS.breaker, 1000), 60);
assert.equal(gamePoints(GAME_IDS.breaker, 130), 36);
assert.equal(gamePoints(GAME_IDS.breaker, 99), 30);
assert.equal(gamePoints(GAME_IDS.escape, 2800), 60);
assert.equal(gamePoints(GAME_IDS.escape, 800), 36);
assert.equal(gamePoints(GAME_IDS.escape, 700), 26);
assert.equal(gamePoints(GAME_IDS.heist, 590, { coreCleared: 3, bonusCleared: 2, bestSum: 590 }), 60);
assert.equal(gamePoints(GAME_IDS.hotSeat, 32_000), 40);

compareWithSql().then(() => {
  const per = Object.values(GAME_IDS).map((g) => `${g} ${samples.filter((s) => s.game === g).length}`).join(', ');
  console.log(`points TS = SQL on ${samples.length} samples (${per})`);
});
