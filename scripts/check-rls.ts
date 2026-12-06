// Every public table has RLS on, no policy lets anonymous users insert, update or delete, and tables holding emails
// are readable only row-by-row by their owner.
// Also: no board/ledger function that returns emails is executable by anon or authenticated (server only).
// Runs all migrations in PGlite (same stubs as check-migrations).
// Run: npx --yes tsx@4.19.2 --conditions=react-server scripts/check-rls.ts
import assert from 'node:assert/strict';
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

/** Functions that return other people's emails: service_role only (the app calls them server-side). */
export const SERVER_ONLY_FUNCTIONS = ['overall_leaderboard', 'team_leaderboard', 'day_leaderboard', 'game_leaderboard', 'challenge_leaderboard', 'ledger_points', 'admin_reset_test_runs', 'is_test_email', 'counts_on_boards', 'admin_runs', 'admin_ledger', 'admin_void_run', 'admin_reconcile', 'admin_reset_run'];

/** All migrations, or only those whose file name sorts before `before` (e.g. '0008' = up to 0007, like the main project). */
export async function migratedDb(before = '9999'): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(STUBS);
  for (const f of readdirSync('supabase/migrations').filter((x) => x.endsWith('.sql') && x < before).sort()) {
    await db.exec(readFileSync(`supabase/migrations/${f}`, 'utf8').replace(/create extension if not exists pg_cron[^;]*;/gi, ''));
  }
  return db;
}

async function main(): Promise<void> {
  const db = await migratedDb();
  const problems: string[] = [];

  const { rows: noRls } = await db.query<{ t: string }>(
    `select c.relname t from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity order by 1`,
  );
  for (const r of noRls) problems.push(`RLS off: public.${r.t}`);

  const { rows: anonWrite } = await db.query<{ t: string; p: string; cmd: string; roles: string }>(
    `select tablename t, policyname p, cmd, roles::text roles from pg_policies
     where schemaname = 'public' and cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL')
       and (roles && array['anon', 'public']::name[])`,
  );
  for (const r of anonWrite) problems.push(`anon can ${r.cmd} public.${r.t} (policy "${r.p}", roles ${r.roles})`);

  // A table with an email column may only be read row-by-row by its owner (qual tied to auth.uid() / the JWT email).
  const { rows: wideReads } = await db.query<{ t: string; p: string }>(
    `select pol.tablename t, pol.policyname p from pg_policies pol
     where pol.schemaname = 'public' and pol.cmd in ('SELECT', 'ALL')
       and exists (select 1 from information_schema.columns c where c.table_schema = 'public' and c.table_name = pol.tablename and c.column_name like '%email%')
       and coalesce(pol.qual, '') not like '%auth.uid()%' and coalesce(pol.qual, '') not like '%auth.jwt()%'`,
  );
  for (const r of wideReads) problems.push(`public.${r.t} readable beyond own rows (policy "${r.p}"); it has an email column`);

  for (const fn of SERVER_ONLY_FUNCTIONS) {
    for (const role of ['anon', 'authenticated']) {
      const { rows } = await db.query<{ ok: boolean }>(
        `select bool_or(has_function_privilege($1, p.oid, 'execute')) ok from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public' and p.proname = $2`,
        [role, fn],
      );
      if (rows[0]?.ok) problems.push(`${role} can execute public.${fn}() (returns emails; service_role only)`);
    }
  }

  assert.deepEqual(problems, [], `RLS problems:\n  ${problems.join('\n  ')}`);
  const { rows } = await db.query<{ n: number }>(`select count(*)::int n from pg_tables where schemaname = 'public'`);
  console.log(`rls ok (${rows[0].n} tables)`);
}

if (process.argv[1]?.endsWith('check-rls.ts')) {
  main().catch((e) => {
    console.error(e.message ?? e);
    process.exit(1);
  });
}
