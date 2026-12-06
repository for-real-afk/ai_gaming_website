-- Production DB status. One row per check: ok = true is good. Read-only, safe to run any time.
-- Catalog lookups only, so it runs on a DB at any migration step: the first false migration row is where to resume.
-- Run in the Supabase SQL editor (or psql) after each migration step: deploy/migrate-prod.md.
-- Seed checks (need every table): deploy/prod-seed-status.sql. npm run check:prod-db runs both in a local PGlite.
with checks(step, severity, name, ok, detail) as (
  values
  -- Migrations: did each step land? The first false row is where to resume.
  ('0001', 'fail', 'core schema', to_regclass('public.scores') is not null and to_regclass('public.activities') is not null, 'tables scores, activities'),
  ('0002', 'fail', 'auth + RLS', exists (select 1 from pg_proc where proname = 'allowed_domain'), 'function allowed_domain'),
  ('0003', 'fail', 'leaderboards', exists (select 1 from pg_proc where proname = 'placement_points'), 'function placement_points'),
  ('0004', 'fail', 'realtime', exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'scores'), 'scores in publication supabase_realtime'),
  ('0005', 'fail', 'agent breaker', to_regclass('public.breaker_sessions') is not null, 'table breaker_sessions'),
  ('0006', 'fail', 'multi domain', exists (select 1 from pg_proc where proname = 'allowed_domains'), 'function allowed_domains'),
  ('0007', 'fail', 'onboarding teams', exists (select 1 from pg_proc where proname = 'list_onboarding_teams'), 'function list_onboarding_teams'),
  ('0008', 'fail', 'breaker moves', exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'breaker_questions' and column_name = 'correct_index'), 'column breaker_questions.correct_index'),
  ('0009', 'fail', 'heist', to_regclass('public.heist_progress') is not null, 'table heist_progress'),
  ('0010', 'fail', 'escape', to_regclass('public.escape_sessions') is not null, 'table escape_sessions'),
  ('0011', 'fail', 'solo games', exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'breaker_sessions' and column_name = 'player_email'), 'column breaker_sessions.player_email'),
  ('0012', 'fail', 'plan enums', exists (select 1 from pg_enum e join pg_type t on t.oid = e.enumtypid where t.typname = 'activity_kind' and e.enumlabel = 'bazaar'), 'activity_kind has bazaar'),
  ('0013', 'fail', 'official plan', exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'activities' and column_name = 'end_day_offset'), 'column activities.end_day_offset'),
  ('0014', 'fail', 'daily challenge', to_regclass('public.challenge_attempts') is not null, 'table challenge_attempts'),
  ('0015', 'fail', 'hot seat + points', exists (select 1 from pg_proc where proname = 'hotseat_event_points'), 'function hotseat_event_points'),
  ('0016', 'fail', 'people allowlist', to_regclass('public.people') is not null, 'table people'),
  ('0017', 'fail', 'booth scans', to_regclass('public.booth_scans') is not null, 'table booth_scans'),
  ('0018', 'fail', 'solution creations', to_regclass('public.solution_creations') is not null, 'table solution_creations'),
  ('0019', 'fail', 'admin flags', exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'app_settings' and column_name = 'flags'), 'column app_settings.flags'),
  ('0020', 'fail', 'board reads', exists (select 1 from pg_proc where proname = 'challenge_leaderboard' and prosrc like '%reached_at%'), 'challenge_leaderboard ranks ties by reached_at'),
  ('0021', 'fail', 'admin tools', to_regclass('public.audit_log') is not null and to_regclass('public.score_adjustments') is not null, 'tables audit_log, score_adjustments'),
  ('0022', 'fail', 'dry run', exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'scores' and column_name = 'is_test'), 'column scores.is_test'),
  ('0023', 'fail', 'boards server-only', case when to_regprocedure('public.overall_leaderboard()') is null then false else not has_function_privilege('authenticated', 'public.overall_leaderboard()', 'execute') end, 'authenticated cannot execute overall_leaderboard()'),
  ('0024', 'fail', 'own rows only', exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'profiles' and policyname = 'read: own profile'), 'policy "read: own profile"'),
  ('0025', 'fail', 'test mode', to_regclass('public.live_breaker_sessions') is not null and exists (select 1 from pg_proc where proname = 'admin_reset_test_runs'), 'view live_breaker_sessions, function admin_reset_test_runs'),
  ('0026', 'fail', 'admin scores', exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'scores' and column_name = 'voided') and exists (select 1 from pg_proc where proname = 'admin_reconcile'), 'column scores.voided, function admin_reconcile'),
  ('0027', 'fail', 'question editor', to_regclass('public.question_versions') is not null and not has_table_privilege('service_role', 'public.question_versions', 'update'), 'table question_versions (append-only)'),

  -- Safety: holds after every step from 0024 on.
  ('safety', 'fail', 'RLS on every public table', not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity),
    (select coalesce(string_agg(c.relname, ', '), 'all on') from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity)),
  ('safety', 'fail', 'no anonymous writes', not exists (select 1 from pg_policies where schemaname = 'public' and cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL') and roles && array['anon', 'public']::name[]), 'no write policy for anon/public')
)
select step, severity, name, ok, detail from checks order by step = 'safety', step;
