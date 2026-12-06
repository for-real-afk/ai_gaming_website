// Dry-runs every migration (0001 → last) and supabase/seed.sql in an in-process Postgres (PGlite) with small
// Supabase stubs (auth schema, roles, realtime publication, pg_cron), then checks the SQL boards against the mock boards
// built from the same demo state (src/lib/boards.ts), and loads the dev allowlist. Catches SQL errors before they reach staging.
// Run: npx --yes tsx@4.19.2 --conditions=react-server scripts/check-migrations.ts
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { challengeBoard, gameBoard, overallBoard } from '../src/lib/boards';
import { initialState } from '../src/lib/demo/seed';
import { GAMES } from '../src/lib/event';
import { sqlBundles } from './gen-sql-bundles';

const STUBS = `
create role anon; create role authenticated; create role service_role;
create schema auth;
create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}'::jsonb);
create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
create publication supabase_realtime;
create schema cron;
create function cron.schedule(a text, b text, c text) returns bigint language sql as $$ select 1::bigint $$;
`;

async function main(): Promise<void> {
  const db = new PGlite();
  await db.exec(STUBS);
  const files = readdirSync('supabase/migrations').filter((f) => f.endsWith('.sql')).sort();
  for (const f of files) {
    // pg_cron is not available here; the stub schema above stands in for it.
    const sql = readFileSync(`supabase/migrations/${f}`, 'utf8').replace(/create extension if not exists pg_cron[^;]*;/gi, '');
    try {
      await db.exec(sql);
    } catch (e) {
      throw new Error(`${f}: ${(e as Error).message}`);
    }
  }
  await db.exec(readFileSync('supabase/seed.sql', 'utf8'));
  await db.exec(readFileSync('supabase/seed-dev-people.sql', 'utf8'));
  const people = (await db.query<{ n: number }>('select count(*)::int as n from public.people')).rows[0].n;
  assert.ok(people >= 31, `dev allowlist loaded: ${people}`);

  const state = initialState();
  const emails = new Map((await db.query<{ email: string; display_name: string }>('select email, display_name from public.profiles')).rows.map((r) => [r.display_name, r.email]));

  // Game boards: same order, ranks and event points.
  for (const g of GAMES) {
    const mock = gameBoard(state, g.id).map((r) => `${r.rank} ${r.name} ${r.points}`);
    const { rows } = await db.query<{ rank: number; display_name: string; points: string }>('select * from public.game_leaderboard($1)', [g.id]);
    assert.deepEqual(rows.map((r) => `${r.rank} ${r.display_name} ${Number(r.points)}`), mock, `game board ${g.id}`);
  }

  // Daily challenge boards (each day + week): same order, ranks and points (time tiebreak).
  for (const day of [1, 2, 3, 4, null]) {
    const mock = challengeBoard(state, day).map((r) => `${r.rank} ${r.name} ${r.points}`);
    const { rows } = await db.query<{ rank: number; display_name: string; points: string }>('select * from public.challenge_leaderboard($1)', [day]);
    assert.deepEqual(rows.map((r) => `${r.rank} ${r.display_name} ${Number(r.points)}`), mock, `challenge board ${day ?? 'week'}`);
  }

  // Overall: same points per person.
  const { rows } = await db.query<{ player_email: string; pts: string }>('select player_email, sum(points) as pts from public.ledger_points() group by player_email');
  const sqlTotals = new Map(rows.map((r) => [r.player_email, Number(r.pts)]));
  for (const r of overallBoard(state)) assert.equal(sqlTotals.get(emails.get(r.name) ?? '') ?? 0, r.points, `overall ${r.name}`);

  // §10 (0021): a person adjustment counts on the overall ledger; reset-run and merge run on real rows.
  const total = async (email: string) =>
    Number((await db.query<{ pts: string | null }>('select sum(points) as pts from public.ledger_points() where player_email = $1', [email])).rows[0].pts ?? 0);
  const both = (await db.query<{ email: string }>('select p.email from public.profiles p join public.people x on x.email = p.email join public.scores s on s.player_email = p.email group by p.email order by count(*) desc limit 2')).rows.map((r) => r.email);
  assert.equal(both.length, 2, 'two people with profiles and scores');
  const [from, to] = both;
  const before = await total(to);
  await db.query(`insert into public.score_adjustments (id, target_kind, target_email, delta, reason, actor) values (gen_random_uuid(), 'person', $1, 7, 'check', 'check')`, [to]);
  assert.equal(await total(to), before + 7, 'person adjustment on the ledger');
  await db.query('select * from public.overall_leaderboard()');
  for (const g of GAMES) await db.query('select public.admin_reset_run($1, $2, null)', [g.id, 'nobody@example.com']);
  const game = (await db.query<{ activity_id: string }>(`select s.activity_id from public.scores s join public.activities a on a.id = s.activity_id where a.kind = 'game' and s.player_email = $1 limit 1`, [from])).rows[0]?.activity_id;
  if (game) {
    await db.query('select public.admin_reset_run($1, $2, 1::smallint)', [game, from]);
    assert.equal((await db.query('select 1 from public.scores where activity_id = $1 and player_email = $2', [game, from])).rows.length, 0, 'reset run removes the score');
  }
  const fromScores = (await db.query<{ n: number }>('select count(*)::int as n from public.scores where player_email = $1', [from])).rows[0].n;
  await db.query('select public.admin_merge_player($1, $2)', [from, to]);
  assert.equal((await db.query('select 1 from public.scores where player_email = $1', [from])).rows.length, 0, 'merge leaves nothing on the duplicate');
  assert.equal((await db.query('select 1 from public.people where email = $1', [from])).rows.length, 0, 'duplicate person removed');
  assert.ok(fromScores === 0 || (await total(to)) >= before + 7, 'merged person keeps at least their own points');

  // §11 (0022): rows written during the dry run are stamped is_test (even if the app says false); go-live reset deletes
  // exactly those, keeps real rows, and turns the dry run off.
  const realScores = (await db.query<{ n: number }>('select count(*)::int as n from public.scores')).rows[0].n;
  const realPeople = (await db.query<{ n: number }>('select count(*)::int as n from public.people')).rows[0].n;
  await db.query(`update public.app_settings set flags = flags || '{"dryRun": true}' where id`);
  assert.equal((await db.query<{ on: boolean }>('select public.is_dry_run() as on')).rows[0].on, true);
  const tester = (await db.query<{ email: string }>(`select p.email from public.profiles p where not exists (select 1 from public.scores s where s.player_email = p.email and s.activity_id = 'agent-breaker') limit 1`)).rows[0].email;
  await db.query(`insert into public.scores (activity_id, player_email, score) values ('agent-breaker', $1, 150)`, [tester]);
  await db.query(`insert into public.challenge_attempts (player_email, day, question_ids) values ($1, 1, array['a','b','c','d','e'])
                  on conflict (player_email, day) do update set current_index = 0`, [tester]);
  await db.query(`insert into public.score_adjustments (id, target_kind, target_email, delta, reason, actor, is_test) values (gen_random_uuid(), 'person', $1, 3, 'dry', 'check', false)`, [tester]);
  const stamped = (await db.query<{ n: number }>(`select (select count(*) from public.scores where is_test) + (select count(*) from public.challenge_attempts where is_test) + (select count(*) from public.score_adjustments where is_test) as n`)).rows[0].n;
  assert.equal(Number(stamped), 3, 'dry-run rows are stamped is_test');
  const gone = (await db.query<{ r: Record<string, number> }>('select public.admin_go_live_reset() as r')).rows[0].r;
  assert.equal(gone.scores, 1, 'reset deletes the test score');
  assert.equal((await db.query<{ n: number }>('select count(*)::int as n from public.scores')).rows[0].n, realScores, 'real scores stay');
  assert.equal((await db.query<{ n: number }>('select count(*)::int as n from public.people')).rows[0].n, realPeople, 'people stay');
  assert.equal((await db.query('select 1 from public.challenge_attempts where is_test')).rows.length, 0);
  assert.equal((await db.query<{ on: boolean }>('select public.is_dry_run() as on')).rows[0].on, false, 'dry run is off after reset');

  const bundles = await checkBundles(files);
  console.log(`migrations ok: ${files.length} files + seed.sql + seed-dev-people.sql; ${GAMES.length} game boards, 5 challenge boards and the overall ledger match the mock; admin tools and go-live reset run; ${bundles}`);
}

/** deploy/sql bundles: identical to what gen-sql-bundles builds, and each set runs and passes its footer checks. */
async function checkBundles(files: readonly string[]): Promise<string> {
  const built = sqlBundles();
  for (const [path, sql] of Object.entries(built)) {
    const disk = existsSync(path) ? readFileSync(path, 'utf8').replace(/\r\n/g, '\n') : '(missing)';
    assert.equal(disk, sql, `${path} is out of date with supabase/migrations: run npx tsx scripts/gen-sql-bundles.ts`);
  }
  const run = async (db: PGlite, path: string) => {
    try {
      await db.exec(built[path]);
    } catch (e) {
      throw new Error(`${path}: ${(e as Error).message}`);
    }
    for (const [, q] of built[path].matchAll(/^-- {3}(select .*;)$/gm)) {
      assert.equal(Object.values((await db.query<Record<string, boolean>>(q)).rows[0])[0], true, `${path} footer check failed: ${q}`);
    }
  };
  const staging = new PGlite();
  await staging.exec(STUBS);
  for (const p of ['staging-A', 'staging-0012', 'staging-B']) await run(staging, `deploy/sql/${p}.sql`);
  const prod = new PGlite();
  await prod.exec(STUBS);
  for (const f of files.filter((x) => x < '0008')) await prod.exec(readFileSync(`supabase/migrations/${f}`, 'utf8'));
  for (const p of ['prod-A', 'prod-0012', 'prod-B']) await run(prod, `deploy/sql/${p}.sql`);
  return 'deploy/sql bundles match and run (staging from empty, prod from 0007)';
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
