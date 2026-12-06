// Organiser test mode isolation (0025), in PGlite with every migration and the demo seed:
//   1. an organiser's test identity plays a full run of every game and all four challenge days (the same rows and
//      RPCs the stores write, with no is_test flag sent), plus a person adjustment; then every board, the ledger,
//      the /live views and Crowd Pulse are byte-for-byte what they were, and every one of those rows is is_test;
//   2. "reset my test runs" removes exactly those rows and refuses any non-test email;
//   3. a test account disappears from every board; the dry-run rehearsal still shows test rows;
//   4. the VP board (memory stores) ignores a solution logged in test mode;
//   5. test mode opens a locked challenge day for the organiser only (the server timer still runs);
//   6. no API accepts is_test / isTest / testMode from the client, and a non-admin can't switch test mode on or
//      reset test runs (403), nor be put in test mode by a stored flag.
// Awards read the same board functions, so they are covered by (1).
// Run: npx tsx --conditions=react-server scripts/check-test-mode.ts
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { PGlite } from '@electric-sql/pglite';
import { migratedDb } from './check-rls';
import { GAMES } from '../src/lib/event';
import { testIdentity } from '../src/lib/testMode';

const CHALLENGE_IDS = ['challenge-mon', 'challenge-tue', 'challenge-wed', 'challenge-thu'];
const LIVE = ['live_breaker_sessions', 'live_escape_sessions', 'live_heist_players', 'live_heist_progress'];

export async function snapshot(db: PGlite): Promise<string> {
  const q = async (sql: string, args: unknown[] = []) => (await db.query(sql, args)).rows;
  const out: Record<string, unknown> = {
    overall: await q('select * from public.overall_leaderboard()'),
    team: await q('select * from public.team_leaderboard()'),
    ledger: await q('select * from public.ledger_points() order by 1, 2 nulls first, 3'),
    picks: await q(`select * from public.hotseat_picks('builtin', 'h1-1', 'nobody') order by 1`),
  };
  for (const d of [1, 2, 3, 4, 5]) out[`day${d}`] = await q('select * from public.day_leaderboard($1)', [d]);
  for (const g of GAMES) out[g.id] = await q('select * from public.game_leaderboard($1)', [g.id]);
  for (const d of [null, 1, 2, 3, 4]) out[`challenge${d ?? 'week'}`] = await q('select * from public.challenge_leaderboard($1)', [d]);
  for (const v of LIVE) out[v] = await q(`select player_email from public.${v} order by 1`);
  return JSON.stringify(out);
}

/** One full run of everything, written the way the stores write it (no is_test anywhere). */
export async function playEverything(db: PGlite, who: string): Promise<void> {
  await db.query(`insert into public.breaker_sessions (id, player_email, hp, status, score) values (gen_random_uuid(), $1, 0, 'broken', 95)`, [who]);
  await db.query(`select public.breaker_record_score($1, 95, 'agent-breaker')`, [who]);
  await db.query(`insert into public.adventure_keys_people (player_email, key_number) values ($1, 1)`, [who]);
  await db.query(
    `insert into public.escape_sessions (id, player_email, started_at, total_sec, room_sec, room, room_started_at, question_id, status, score)
     values ('test-esc-' || md5($1), $1, now(), 900, 120, 8, now(), 'q', 'escaped', 2500)`,
    [who],
  );
  await db.query('select public.escape_finish($1, 2500, true)', [who]);
  await db.query('insert into public.heist_players (player_email) values ($1)', [who]);
  for (let level = 1; level <= 5; level++) {
    await db.query(`select public.heist_record($1, $2::smallint, 1, 'attack', '[]'::jsonb, 'reply', '[]'::jsonb, 100, 100, true, '')`, [who, level]);
  }
  const run = (await db.query<{ id: string }>(
    `insert into public.hotseat_runs (id, player_email, window_id, bank_id, status, level, ladder_points, event_points, state)
     values (gen_random_uuid(), $1, 'fri', 'builtin', 'won', 12, 125000, 60, '{}'::jsonb) returning id`,
    [who],
  )).rows[0].id;
  await db.query(`insert into public.hotseat_answers (run_id, player_email, is_test, bank_id, question_id, level, option_id, correct, ms) values ($1, $2, false, 'builtin', 'h1-1', 1, 'o1', true, 900)`, [run, who]);
  await db.query(`insert into public.scores (activity_id, player_email, score) values ('hot-seat', $1, 125000)`, [who]);
  for (const [i, id] of CHALLENGE_IDS.entries()) {
    await db.query(`insert into public.challenge_attempts (player_email, day, question_ids, score, finished_at) values ($1, $2, '{a,b,c,d,e}', 60, now())`, [who, i + 1]);
    await db.query('insert into public.scores (activity_id, player_email, score) values ($1, $2, 60)', [id, who]);
  }
  await db.query(`insert into public.score_adjustments (id, target_kind, target_email, delta, reason, actor) values (gen_random_uuid(), 'person', $1, 100, 'check', 'check')`, [who]);
}

const TEST_TABLES = ['scores', 'breaker_sessions', 'escape_sessions', 'heist_players', 'heist_progress', 'heist_attempts', 'adventure_keys_people', 'challenge_attempts', 'hotseat_runs', 'hotseat_answers', 'score_adjustments'];
const emailCol = (t: string) => (t === 'score_adjustments' ? 'target_email' : 'player_email');

async function sql(): Promise<void> {
  const db = await migratedDb();
  await db.exec(readFileSync('supabase/seed.sql', 'utf8'));
  await db.exec(readFileSync('supabase/seed-dev-people.sql', 'utf8'));
  const real = (await db.query<{ email: string }>('select p.email from public.profiles p join public.people x on x.email = p.email order by p.email limit 1')).rows[0].email;
  // A fresh real player who plays everything too, so the /live views and every board have a real row to keep.
  const other = 'qa.real.player@example.org';
  await db.query(`insert into public.people (email, name, source) values ($1, 'QA Real', 'manual')`, [other]);
  await db.query(`insert into public.profiles (email, display_name, onboarded) values ($1, 'QA Real', true)`, [other]);
  await playEverything(db, other);
  const before = await snapshot(db);

  // 1. The organiser's test identity plays everything.
  const test = testIdentity(real);
  await db.query(`insert into public.profiles (email, display_name, onboarded) values ($1, 'Organiser (test)', true)`, [test]);
  await playEverything(db, test);
  for (const t of TEST_TABLES) {
    const { rows } = await db.query<{ n: number; bad: number }>(`select count(*)::int n, count(*) filter (where not is_test)::int bad from public.${t} where ${emailCol(t)} = $1`, [test]);
    assert.ok(rows[0].n > 0, `${t}: the test run wrote rows`);
    assert.equal(rows[0].bad, 0, `${t}: every test-identity row is stamped is_test`);
  }
  assert.equal(await snapshot(db), before, 'boards, ledger, /live and Crowd Pulse unchanged by a full test run');

  // 2. Reset my test runs: only the test identity, and only test identities.
  await db.query('select public.admin_reset_test_runs($1, $2)', [test, 'hot-seat']);
  assert.equal((await db.query('select 1 from public.hotseat_runs where player_email = $1', [test])).rows.length, 0, 'per-game reset');
  assert.ok((await db.query('select 1 from public.breaker_sessions where player_email = $1', [test])).rows.length > 0, 'per-game reset keeps other games');
  await db.query('select public.admin_reset_test_runs($1, null)', [test]);
  for (const t of TEST_TABLES) assert.equal((await db.query(`select 1 from public.${t} where ${emailCol(t)} = $1`, [test])).rows.length, 0, `${t}: reset all`);
  await assert.rejects(db.query('select public.admin_reset_test_runs($1, null)', [real]), /not a test identity/, 'refuses a real email');
  assert.ok((await db.query('select 1 from public.scores where player_email = $1', [other])).rows.length > 0, 'real rows untouched');
  assert.equal(await snapshot(db), before, 'boards unchanged after reset');

  // 3. A test account vanishes from every board; unmarking brings it back.
  assert.ok((await snapshot(db)).includes(other), 'real player on the boards');
  await db.query('update public.people set test_account = true where email = $1', [other]);
  assert.ok(!(await snapshot(db)).includes(other), 'test account hidden everywhere');
  await db.query('update public.people set test_account = false where email = $1', [other]);
  assert.equal(await snapshot(db), before, 'unmarked: back exactly as before');

  // Dry-run rehearsal: test rows show while it is on (so organisers can check the boards), never after.
  const shows = async (email: string) => (await db.query<{ c: boolean }>('select public.counts_on_boards(true, $1) c', [email])).rows[0].c;
  assert.equal(await shows(other), false);
  await db.query(`update public.app_settings set flags = flags || '{"dryRun": true}'::jsonb where id`);
  assert.equal(await shows(other), true, 'dry run shows test rows');
  assert.equal(await shows(test), false, 'test identities stay hidden even in the dry run');
  await db.query(`update public.app_settings set flags = flags - 'dryRun' where id`);
}

async function vpBoardIgnoresTestMode(): Promise<void> {
  const { computeVpBoard } = await import('../src/lib/vpBoard');
  const { submitCreation } = await import('../src/lib/creations/service');
  const { devPeople } = await import('../src/lib/people/dev');
  const { SOLUTION_TOOLS } = await import('../src/lib/points');
  const person = devPeople().find((p) => p.roleLevel === 'manager' && p.vpEmail)!;
  const strip = (b: { updatedAt: string }) => JSON.stringify({ ...b, updatedAt: '' });
  const before = strip(await computeVpBoard());
  const p = { email: person.email, playerKey: testIdentity(person.email), displayName: person.name, isAdmin: true, testMode: true, realKey: person.email };
  const input = { name: person.name, team: 'QA', manager: 'Manager', description: 'A solution logged while in test mode, long enough to pass.', tool: SOLUTION_TOOLS[0], link: '', key: 'tm-1' };
  await submitCreation(p, input);
  assert.equal(strip(await computeVpBoard()), before, 'VP board unchanged by a test-mode solution');
  await submitCreation({ ...p, testMode: false, playerKey: person.email }, { ...input, name: `${person.name} real`, description: 'A different solution, logged for real, long enough to pass.', key: 'tm-2' });
  assert.notEqual(strip(await computeVpBoard()), before, 'sanity: the same solution for real does count');
}

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)]));
}

async function clientCannot(): Promise<void> {
  for (const f of walk('src/app/api')) {
    assert.doesNotMatch(readFileSync(f, 'utf8'), /\b(is_test|isTest|testMode)\s*:/, `${f}: test flags never come from a request body`);
  }
  process.env.MOCK_PLAYER_ROLE = 'player';
  const { POST } = await import('../src/app/api/admin/tools/route');
  const { currentPlayer } = await import('../src/lib/breaker/team');
  const { writeTestMode } = await import('../src/lib/testMode');
  const { DEMO_ME } = await import('../src/lib/demo/seed');
  const call = (body: object) => POST(new Request('http://localhost/api/admin/tools', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }));
  assert.equal((await call({ action: 'test_mode', on: true })).status, 403, 'non-admin: test_mode');
  assert.equal((await call({ action: 'reset_test', activityId: null })).status, 403, 'non-admin: reset_test');
  await writeTestMode(DEMO_ME, true); // even a stored flag can't put a non-admin in test mode
  assert.ok(!(await currentPlayer())?.testMode, 'non-admin never in test mode');
  delete process.env.MOCK_PLAYER_ROLE;
}

/** Test mode opens every challenge day for that organiser only; a real player still meets the window. */
async function windowsBypassed(): Promise<void> {
  const { startChallenge } = await import('../src/lib/challenge/service');
  const monMorning = { date: '2026-12-07', minutes: 9 * 60 };
  const tester = { email: 'org@example.org', playerKey: testIdentity('org@example.org'), displayName: 'Org', isAdmin: true, testMode: true, realKey: 'org@example.org' };
  const state = await startChallenge(tester, 4, monMorning);
  assert.equal(state.kind, 'playing', 'test mode: Thursday playable on Monday morning');
  await assert.rejects(startChallenge({ ...tester, playerKey: 'org@example.org', testMode: false }, 4, monMorning), /hasn’t unlocked/, 'real run: window enforced');
}

async function main(): Promise<void> {
  await sql();
  await windowsBypassed();
  await vpBoardIgnoresTestMode();
  await clientCannot();
  console.log(`test mode ok (full run of ${GAMES.length} games + 4 challenge days: boards, ledger, /live, Crowd Pulse, VP board unchanged; reset; test accounts; non-admin 403)`);
}

if (process.argv[1]?.endsWith('check-test-mode.ts')) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
