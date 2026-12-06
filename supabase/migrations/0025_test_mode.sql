-- Admin test mode and test accounts. Run after 0024.
--
-- Test mode: while an organiser has it on (profiles.admin_test_mode; null = on, the default), the app keys their game
-- runs by a separate test identity, <local>+<domain>@aiweek-test.invalid (lib/testMode.ts), with its own profiles row.
-- Real runs and test runs never share a row, so "one attempt" stays one attempt for both. `.invalid` is a reserved
-- TLD: no real person can ever sign in with that address.
-- Test accounts: people.test_account marks a real login as a tester; their rows are hidden like test runs.
--
-- Every row a test identity or test account writes is stamped is_test by trigger (the app never sends the flag), and
-- the board views and functions show a row only when counts_on_boards(is_test, email): not is_test (except during
-- the dry run, so the rehearsal still shows its boards) and never a test identity or test account.

alter table public.profiles add column if not exists admin_test_mode boolean; -- null = on (organisers only)
alter table public.people add column if not exists test_account boolean not null default false;
alter table public.people add column if not exists disabled boolean not null default false;

create or replace function public.is_test_email(p_email text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(p_email like '%@aiweek-test.invalid', false)
      or exists (select 1 from public.people p where p.email = p_email and p.test_account)
$$;

create or replace function public.counts_on_boards(p_is_test boolean, p_email text) returns boolean
language sql stable security definer set search_path = '' as $$
  select (not p_is_test or public.is_dry_run()) and not public.is_test_email(p_email)
$$;

revoke execute on function public.is_test_email(text), public.counts_on_boards(boolean, text) from public, anon, authenticated;
grant execute on function public.is_test_email(text), public.counts_on_boards(boolean, text) to service_role;

-- ---------- stamping: dry run (0022) or a test player ----------
-- TG_ARGV[0] names the table's email column.
create or replace function public.stamp_dry_run() returns trigger
language plpgsql set search_path = '' as $$
begin
  if public.is_dry_run() or public.is_test_email(to_jsonb(new) ->> tg_argv[0]) then new.is_test := true; end if;
  return new;
end $$;

do $$
declare
  t text;
  c text;
begin
  for t, c in select * from (values
    ('scores', 'player_email'), ('breaker_sessions', 'player_email'), ('escape_sessions', 'player_email'),
    ('heist_players', 'player_email'), ('heist_progress', 'player_email'), ('heist_attempts', 'player_email'),
    ('adventure_keys_people', 'player_email'), ('challenge_attempts', 'player_email'), ('booth_scans', 'scanner_email'),
    ('solution_creations', 'submitter_email'), ('hotseat_runs', 'player_email'), ('hotseat_answers', 'player_email'),
    ('score_adjustments', 'target_email')) v(t, c)
  loop
    execute format('drop trigger if exists stamp_dry_run on public.%I', t);
    execute format('create trigger stamp_dry_run before insert or update on public.%I for each row execute function public.stamp_dry_run(%L)', t, c);
  end loop;
end $$;

-- ---------- boards: hide test rows ----------

create or replace view public.game_placements with (security_invoker = true) as
select s.activity_id, s.player_email, s.team_id, s.score,
       rank() over (
         partition by s.activity_id
         order by case when a.scoring_type = 'higher_is_better' then -s.score else s.score end, s.reached_at
       ) as rank,
       s.reached_at
from public.scores s
join public.activities a on a.id = s.activity_id
where a.is_scored and a.kind <> 'challenge' and public.counts_on_boards(s.is_test, s.player_email);

create or replace function public.ledger_points()
returns table (player_email text, day_number int, points numeric)
language sql stable security definer set search_path = '' as $$
  select gr.player_email, a.day_number::int, gr.points::numeric
  from public.game_results gr join public.activities a on a.id = gr.activity_id
  union all
  select s.player_email, a.day_number::int, least(s.score, public.challenge_day_max())
  from public.scores s join public.activities a on a.id = s.activity_id
  where a.kind = 'challenge' and s.player_email is not null and public.counts_on_boards(s.is_test, s.player_email)
  union all
  select sa.target_email, null::int, sa.delta::numeric
  from public.score_adjustments sa
  where sa.target_kind = 'person' and public.counts_on_boards(sa.is_test, sa.target_email)
$$;

create or replace function public.challenge_leaderboard(p_day int default null)
returns table (rank int, participant_id text, kind text, display_name text, avatar_id int, meta text, points numeric, value_display text)
language sql stable set search_path = '' as $$
  with t as (
    select s.player_email, sum(s.score)::numeric as pts, max(s.reached_at) as at
    from public.scores s join public.activities a on a.id = s.activity_id
    where a.kind = 'challenge' and s.player_email is not null and (p_day is null or a.day_number = p_day)
      and public.counts_on_boards(s.is_test, s.player_email)
    group by s.player_email
  )
  select (rank() over (order by t.pts desc, t.at))::int,
         t.player_email,
         'user',
         coalesce(p.display_name, public.email_display_name(t.player_email)),
         coalesce(p.avatar_id, public.email_avatar(t.player_email))::int,
         coalesce(p.department::text, ''),
         t.pts,
         null::text
  from t left join public.profiles p on p.email = t.player_email
  order by 1, 4
$$;

-- Crowd Pulse: real picks only. 0015 skipped is_test; this also skips test identities and test accounts.
create or replace function public.hotseat_picks(p_bank_id text, p_question_id text, p_exclude_email text)
returns table (option_id text, n bigint)
language sql stable security definer set search_path = '' as $$
  select option_id, count(*) from public.hotseat_answers
  where bank_id = p_bank_id and question_id = p_question_id and not is_test and option_id is not null and player_email <> p_exclude_email
    and not public.is_test_email(player_email)
  group by option_id
$$;

-- ---------- reset an organiser's test runs ----------
-- Only ever a test identity: refuses any other email. p_activity_id null = every game and challenge day.
create or replace function public.admin_reset_test_runs(p_email text, p_activity_id text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  out jsonb := '{}'::jsonb;
  n int;
  all_games boolean := p_activity_id is null;
begin
  if p_email is null or p_email not like '%@aiweek-test.invalid' then
    raise exception 'not a test identity: %', p_email;
  end if;
  if all_games or p_activity_id = 'agent-breaker' then
    delete from public.breaker_sessions where player_email = p_email; get diagnostics n = row_count; out := out || jsonb_build_object('breaker_sessions', n);
  end if;
  if all_games or p_activity_id = 'escape-room' then
    delete from public.escape_sessions where player_email = p_email; get diagnostics n = row_count; out := out || jsonb_build_object('escape_sessions', n);
  end if;
  if all_games or p_activity_id = 'honeyhollow-heist' then
    delete from public.heist_attempts where player_email = p_email;
    delete from public.heist_progress where player_email = p_email; get diagnostics n = row_count; out := out || jsonb_build_object('heist_progress', n);
    delete from public.heist_players where player_email = p_email;
  end if;
  if all_games or p_activity_id = 'hot-seat' then
    delete from public.hotseat_runs where player_email = p_email; get diagnostics n = row_count; out := out || jsonb_build_object('hotseat_runs', n);
  end if;
  if all_games or p_activity_id like 'challenge-%' then
    delete from public.challenge_attempts ca
    using public.activities a
    where ca.player_email = p_email and a.kind = 'challenge' and a.day_number = ca.day and (all_games or a.id = p_activity_id);
    get diagnostics n = row_count; out := out || jsonb_build_object('challenge_attempts', n);
  end if;
  delete from public.scores where player_email = p_email and (all_games or activity_id = p_activity_id);
  get diagnostics n = row_count; out := out || jsonb_build_object('scores', n);
  delete from public.adventure_keys_people where player_email = p_email
    and (all_games or key_number = case p_activity_id when 'agent-breaker' then 1 when 'honeyhollow-heist' then 2 when 'escape-room' then 3 end);
  if all_games then
    delete from public.score_adjustments where target_email = p_email; get diagnostics n = row_count; out := out || jsonb_build_object('score_adjustments', n);
  end if;
  return out;
end $$;
revoke execute on function public.admin_reset_test_runs(text, text) from public, anon, authenticated;
grant execute on function public.admin_reset_test_runs(text, text) to service_role;

-- ---------- /live grids: the same rule ----------
create or replace view public.live_breaker_sessions with (security_invoker = true) as
  select * from public.breaker_sessions where public.counts_on_boards(is_test, player_email);
create or replace view public.live_escape_sessions with (security_invoker = true) as
  select * from public.escape_sessions where public.counts_on_boards(is_test, player_email);
create or replace view public.live_heist_players with (security_invoker = true) as
  select * from public.heist_players where public.counts_on_boards(is_test, player_email);
create or replace view public.live_heist_progress with (security_invoker = true) as
  select * from public.heist_progress where public.counts_on_boards(is_test, player_email);
revoke all on public.live_breaker_sessions, public.live_escape_sessions, public.live_heist_players, public.live_heist_progress from public, anon, authenticated;
grant select on public.live_breaker_sessions, public.live_escape_sessions, public.live_heist_players, public.live_heist_progress to service_role;
