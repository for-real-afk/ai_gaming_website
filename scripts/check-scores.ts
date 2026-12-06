// Admin → Scores (0026), in PGlite with every migration and the demo seed:
//   1. voiding a game run takes it off the game board and its points off the ledger, the Ladder and the day board,
//      and the players below move up; un-voiding restores every board exactly;
//   2. voiding a challenge day does the same for the challenge boards;
//   3. admin_runs shows voided runs with 0 points, filters by game / player / test, and hides test runs by default;
//   4. admin_ledger's entries add up to ledger_points for a player;
//   5. allow replay works for a challenge day (attempt and score gone, nothing else);
//   6. reconcile flags a score with no run, a score for someone not on the people list, and nothing else new.
// Run: npx tsx --conditions=react-server scripts/check-scores.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { migratedDb } from './check-rls';
import { playEverything, snapshot } from './check-test-mode';
import { testIdentity } from '../src/lib/testMode';

type Row = Record<string, unknown>;

async function main(): Promise<void> {
  const db = await migratedDb();
  await db.exec(readFileSync('supabase/seed.sql', 'utf8'));
  await db.exec(readFileSync('supabase/seed-dev-people.sql', 'utf8'));
  const q = async <T = Row>(sql: string, args: unknown[] = []) => (await db.query<T>(sql, args)).rows;
  const addPlayer = async (email: string, name: string) => {
    await q(`insert into public.people (email, name, source) values ($1, $2, 'manual')`, [email, name]);
    await q(`insert into public.profiles (email, display_name, onboarded) values ($1, $2, true)`, [email, name]);
  };
  const a = 'qa.scores.a@example.org';
  const b = 'qa.scores.b@example.org';
  await addPlayer(a, 'QA Scores A');
  await addPlayer(b, 'QA Scores B');
  await playEverything(db, a);
  await q(`insert into public.breaker_sessions (id, player_email, hp, status, score) values (gen_random_uuid(), $1, 0, 'broken', 80)`, [b]);
  await q(`select public.breaker_record_score($1, 80, 'agent-breaker')`, [b]);
  const tester = testIdentity('qa.admin@example.org');
  await q(`insert into public.profiles (email, display_name, onboarded) values ($1, 'Tester', true)`, [tester]);
  await q(`insert into public.breaker_sessions (id, player_email, hp, status, score) values (gen_random_uuid(), $1, 0, 'broken', 99)`, [tester]);
  await q(`select public.breaker_record_score($1, 99, 'agent-breaker')`, [tester]);

  const ledger = async (email: string) => Number((await q<{ n: string }>('select coalesce(sum(points), 0) n from public.ledger_points() where player_email = $1', [email]))[0].n);
  const boardRow = async (game: string, email: string) => (await q<{ rank: number }>('select rank from public.game_leaderboard($1) where participant_id = $2', [game, email]))[0];
  const reconcile = async () => Object.fromEntries((await q<{ check_name: string; problems: number; sample: string | null }>('select * from public.admin_reconcile()')).map((r) => [r.check_name, r]));

  const base = await reconcile();
  assert.equal(base.ladder_differs_from_ledger.problems, 0, `Ladder = ledger: ${base.ladder_differs_from_ledger.sample}`);

  // 1. void a game run.
  const before = await snapshot(db);
  const aLedger = await ledger(a);
  const bRank = (await boardRow('agent-breaker', b)).rank;
  const removed = Number((await q<{ n: string }>(`select public.admin_void_run('agent-breaker', $1, true) n`, [a]))[0].n);
  assert.ok(removed > 0, 'the run had points');
  assert.equal(await boardRow('agent-breaker', a), undefined, 'voided run off the game board');
  assert.equal((await boardRow('agent-breaker', b)).rank, bRank - 1, 'the player below moves up');
  assert.equal(await ledger(a), aLedger - removed, 'ledger reversed by the run’s points');
  const overall = (await q<{ points: string }>('select points from public.overall_leaderboard() where participant_id = $1', [a]))[0];
  assert.equal(Number(overall.points), aLedger - removed, 'the Ladder follows');
  const run = (await q<{ voided: boolean; points: string }>(`select voided, points from public.admin_runs('agent-breaker', $1)`, [a]))[0];
  assert.deepEqual([run.voided, Number(run.points)], [true, 0], 'admin_runs shows the voided run with 0 points');
  assert.equal((await reconcile()).ladder_differs_from_ledger.problems, 0);
  await q(`select public.admin_void_run('agent-breaker', $1, false)`, [a]);
  assert.equal(await snapshot(db), before, 'un-void restores every board exactly');

  // 2. void a challenge day.
  assert.equal((await q('select * from public.challenge_leaderboard(1) where participant_id = $1', [a])).length, 1);
  await q(`select public.admin_void_run('challenge-mon', $1, true)`, [a]);
  assert.equal((await q('select * from public.challenge_leaderboard(1) where participant_id = $1', [a])).length, 0, 'voided day off the challenge board');
  assert.equal(await ledger(a), aLedger - 60, 'challenge points off the ledger');
  await q(`select public.admin_void_run('challenge-mon', $1, false)`, [a]);
  assert.equal(await snapshot(db), before);
  await assert.rejects(q(`select public.admin_void_run('agent-breaker', 'nobody@example.org', true)`), /no run/);

  // 3. filters: test runs hidden unless asked; player filter is part of the email.
  const breakerRuns = await q<{ player_email: string }>(`select player_email from public.admin_runs('agent-breaker')`);
  assert.ok(breakerRuns.some((r) => r.player_email === a) && !breakerRuns.some((r) => r.player_email === tester), 'test identity hidden by default');
  assert.ok((await q<{ player_email: string }>(`select player_email from public.admin_runs('agent-breaker', null, true)`)).some((r) => r.player_email === tester), 'shown with include_test');
  const mine = await q<{ player_email: string }>(`select player_email from public.admin_runs(null, 'QA.SCORES.A')`);
  assert.ok(mine.length >= 8 && mine.every((r) => r.player_email === a), 'player filter, case-insensitive');

  // 4. drill-down ledger adds up.
  const entries = await q<{ source: string; points: string }>('select source, points from public.admin_ledger($1)', [a]);
  assert.deepEqual([...new Set(entries.map((e) => e.source))].sort(), ['adjustment', 'challenge', 'game']);
  assert.equal(entries.reduce((s, e) => s + Number(e.points), 0), aLedger, 'admin_ledger sums to the ledger');

  // 5. allow replay of a challenge day.
  await q(`select public.admin_reset_run('challenge-tue', $1, null)`, [a]);
  assert.equal((await q(`select 1 from public.challenge_attempts where player_email = $1 and day = 2`, [a])).length, 0, 'attempt gone');
  assert.equal((await q(`select 1 from public.scores where player_email = $1 and activity_id = 'challenge-tue'`, [a])).length, 0, 'score gone');
  assert.equal((await q(`select 1 from public.challenge_attempts where player_email = $1`, [a])).length, 3, 'other days untouched');
  await assert.rejects(q(`select public.admin_reset_run('nope', $1, null)`, [a]), /unknown game/);

  // 6. reconcile.
  await q('delete from public.breaker_sessions where player_email = $1', [b]);
  await q(`insert into public.scores (activity_id, player_email, score) values ('hot-seat', 'not.listed@example.org', 1000)`);
  await q(
    `insert into public.hotseat_runs (id, player_email, window_id, bank_id, status, level, ladder_points, event_points, state)
     values (gen_random_uuid(), 'not.listed@example.org', 'fri', 'builtin', 'won', 1, 1000, 5, '{}'::jsonb)`,
  );
  const after = await reconcile();
  assert.equal(after.score_without_run.problems, base.score_without_run.problems + 1, `score without run: ${after.score_without_run.sample}`);
  assert.equal(after.score_not_on_people_list.problems, base.score_not_on_people_list.problems + 1);
  assert.equal(after.ladder_differs_from_ledger.problems, 0);

  console.log(`scores ok (void game + challenge day reversed and restored exactly; filters; ledger drill-down; challenge replay; reconcile; baseline ${base.score_without_run.problems} seed scores without runs)`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
