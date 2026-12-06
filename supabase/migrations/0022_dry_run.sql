-- §11 dry run, then go-live. While app_settings.flags.dryRun is on, every row the games, scans, solutions, challenge
-- and adjustments write is stamped is_test = true by a column default, so no code path can forget it.
-- admin_go_live_reset() deletes every is_test row (users, the people list and booth solutions stay) and turns the
-- dry run off. Run after 0021.

create or replace function public.is_dry_run() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select (s.flags ->> 'dryRun')::boolean from public.app_settings s where s.id), false)
$$;
grant execute on function public.is_dry_run() to authenticated, service_role;

alter table public.scores add column if not exists is_test boolean not null default false;
alter table public.breaker_sessions add column if not exists is_test boolean not null default false;
alter table public.escape_sessions add column if not exists is_test boolean not null default false;
alter table public.heist_players add column if not exists is_test boolean not null default false;
alter table public.heist_progress add column if not exists is_test boolean not null default false;
alter table public.heist_attempts add column if not exists is_test boolean not null default false;
alter table public.adventure_keys_people add column if not exists is_test boolean not null default false;
alter table public.challenge_attempts add column if not exists is_test boolean not null default false;

alter table public.scores alter column is_test set default public.is_dry_run();
alter table public.breaker_sessions alter column is_test set default public.is_dry_run();
alter table public.escape_sessions alter column is_test set default public.is_dry_run();
alter table public.heist_players alter column is_test set default public.is_dry_run();
alter table public.heist_progress alter column is_test set default public.is_dry_run();
alter table public.heist_attempts alter column is_test set default public.is_dry_run();
alter table public.adventure_keys_people alter column is_test set default public.is_dry_run();
alter table public.challenge_attempts alter column is_test set default public.is_dry_run();
alter table public.booth_scans alter column is_test set default public.is_dry_run();
alter table public.solution_creations alter column is_test set default public.is_dry_run();
alter table public.hotseat_runs alter column is_test set default public.is_dry_run();
alter table public.score_adjustments alter column is_test set default public.is_dry_run();

-- A row written or changed during the dry run is test data, even if the app sent is_test = false.
-- (The dry run happens before go-live, so no real row should be touched by it.)
create or replace function public.stamp_dry_run() returns trigger
language plpgsql set search_path = '' as $$
begin
  if public.is_dry_run() then new.is_test := true; end if;
  return new;
end $$;
do $$
declare t text;
begin
  foreach t in array array['scores', 'breaker_sessions', 'escape_sessions', 'heist_players', 'heist_progress', 'heist_attempts',
                           'adventure_keys_people', 'challenge_attempts', 'booth_scans', 'solution_creations', 'hotseat_runs', 'score_adjustments']
  loop
    execute format('drop trigger if exists stamp_dry_run on public.%I', t);
    execute format('create trigger stamp_dry_run before insert or update on public.%I for each row execute function public.stamp_dry_run()', t);
  end loop;
end $$;

-- Organisers only (the app checks; service role only here). Returns how many rows went, per table.
create or replace function public.admin_go_live_reset() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  out jsonb := '{}'::jsonb;
  t text;
  n int;
begin
  -- hotseat_answers, breaker_turns and escape_events cascade from their runs.
  foreach t in array array['score_adjustments', 'booth_scans', 'solution_creations', 'challenge_attempts', 'hotseat_runs', 'adventure_keys_people',
                           'heist_attempts', 'heist_progress', 'heist_players', 'escape_sessions', 'breaker_sessions', 'scores']
  loop
    execute format('delete from public.%I where is_test', t);
    get diagnostics n = row_count;
    out := out || jsonb_build_object(t, n);
  end loop;
  delete from public.hotseat_answers where is_test;
  update public.app_settings set flags = flags - 'dryRun' where id;
  return out;
end $$;
revoke execute on function public.admin_go_live_reset() from public, anon, authenticated;
grant execute on function public.admin_go_live_reset() to service_role;
