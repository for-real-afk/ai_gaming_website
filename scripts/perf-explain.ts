// Perf baseline for the DB side: loads every migration + seeds into PGlite (same stubs as check-migrations), adds
// 1,000 synthetic people with event-week volumes of scores, then times each board RPC and EXPLAIN ANALYZEs the
// hot query bodies. PGlite is single-threaded WASM, so absolute ms run slower than Supabase Postgres; use the
// numbers to compare before/after and to spot plan shape (seq scans, re-computed views), not as staging latency.
// Run: npx --yes tsx@4.19.2 --conditions=react-server scripts/perf-explain.ts [--plans]
import { readdirSync, readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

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

const PEOPLE = 1000;
// Event-week volumes: ~70% play each game night, ~60% do each daily challenge.
const SYNTH = `
insert into public.people (email, name, source) select 'p' || g || '@perf.test', 'Perf ' || g, 'dev' from generate_series(1, ${PEOPLE}) g;
insert into public.profiles (email, display_name, avatar_id, onboarded) select 'p' || g || '@perf.test', 'Perf ' || g, g % 48, true from generate_series(1, ${PEOPLE}) g;
insert into public.scores (activity_id, player_email, score, reached_at)
  select a, 'p' || g || '@perf.test', (random() * 1000)::int, now() - random() * interval '3 days'
  from unnest(array['agent-breaker', 'honeyhollow-heist', 'escape-room', 'hot-seat']) a, generate_series(1, ${PEOPLE}) g
  where random() < 0.7;
insert into public.scores (activity_id, player_email, score, reached_at)
  select a, 'p' || g || '@perf.test', (random() * 100)::int, now() - random() * interval '3 days'
  from unnest(array['challenge-mon', 'challenge-tue', 'challenge-wed', 'challenge-thu']) a, generate_series(1, ${PEOPLE}) g
  where random() < 0.6;
insert into public.heist_progress (player_email, level, attempts, best, passed)
  select 'p' || g || '@perf.test', l, 3, 80, random() < 0.6 from generate_series(1, ${PEOPLE}) g, generate_series(1, 5) l where random() < 0.7;
analyze;
`;

const RPCS: [string, string][] = [
  ['overall_leaderboard', 'select * from public.overall_leaderboard()'],
  ['team_leaderboard', 'select * from public.team_leaderboard()'],
  ['day_leaderboard(5)', 'select * from public.day_leaderboard(5)'],
  ['game_leaderboard(agent-breaker)', "select * from public.game_leaderboard('agent-breaker')"],
  ['game_leaderboard(honeyhollow-heist)', "select * from public.game_leaderboard('honeyhollow-heist')"],
  ['challenge_leaderboard(1)', 'select * from public.challenge_leaderboard(1)'],
  ['challenge_leaderboard(week)', 'select * from public.challenge_leaderboard(null)'],
  ['my row: scores by player', "select * from public.scores where player_email = 'p500@perf.test'"],
];

// Bodies of the SECURITY DEFINER / SQL functions above, so EXPLAIN shows the real plan instead of "Function Scan".
const PLANS: [string, string][] = [
  ['ledger_points body (feeds overall/day/team)', `
    select gr.player_email, sum(gr.points) from (
      select gr.player_email, a.day_number::int, gr.points::numeric as points
      from public.game_results gr join public.activities a on a.id = gr.activity_id
      union all
      select s.player_email, a.day_number::int, least(s.score, public.challenge_day_max())
      from public.scores s join public.activities a on a.id = s.activity_id
      where a.kind = 'challenge' and s.player_email is not null
      union all
      select sa.target_email, null::int, sa.delta::numeric from public.score_adjustments sa where sa.target_kind = 'person'
    ) gr group by 1`],
  ['game_results for one game', "select * from public.game_results where activity_id = 'agent-breaker'"],
];

async function timeIt(db: PGlite, sql: string): Promise<{ median: number; rows: number; bytes: number }> {
  const ms: number[] = [];
  let rows = 0;
  let bytes = 0;
  for (let i = 0; i < 5; i++) {
    const t = performance.now();
    const r = (await db.query(sql)).rows;
    rows = r.length;
    bytes = JSON.stringify(r).length;
    ms.push(performance.now() - t);
  }
  ms.sort((a, b) => a - b);
  return { median: ms[2], rows, bytes };
}

async function main(): Promise<void> {
  const db = new PGlite();
  await db.exec(STUBS);
  for (const f of readdirSync('supabase/migrations').filter((x) => x.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(`supabase/migrations/${f}`, 'utf8').replace(/create extension if not exists pg_cron[^;]*;/gi, ''));
  }
  await db.exec(readFileSync('supabase/seed.sql', 'utf8'));
  await db.exec(readFileSync('supabase/seed-dev-people.sql', 'utf8'));
  await db.exec(SYNTH);
  const n = (await db.query<{ n: number }>('select count(*)::int n from public.scores')).rows[0].n;
  console.log(`| query (PGlite, ${PEOPLE} people, ${n} score rows) | median ms (5 runs) | rows | JSON bytes |`);
  console.log('|---|---:|---:|---:|');
  for (const [name, sql] of RPCS) {
    const r = await timeIt(db, sql);
    console.log(`| ${name} | ${r.median.toFixed(1)} | ${r.rows} | ${r.bytes} |`);
  }
  if (process.argv.includes('--plans')) {
    for (const [name, sql] of PLANS) {
      const { rows } = await db.query<{ 'QUERY PLAN': string }>(`explain (analyze, costs off) ${sql}`);
      console.log(`\n#### ${name}\n\`\`\`\n${rows.map((r) => r['QUERY PLAN']).join('\n')}\n\`\`\``);
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
