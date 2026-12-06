-- Admin → Scores (§4). Run after 0025.
--
-- Void a run: scores.voided hides the run from every board and takes its points off the ledger (the ledger is
-- computed from scores, so un-voiding puts them back). The run row stays, so a voided player cannot replay unless
-- an organiser also allows a replay (admin_reset_run, extended here to challenge days).
-- Point changes keep using score_adjustments (0021); this adds no second adjustment mechanism.
-- Who voided and why is in audit_log (the app writes it), not here.

alter table public.scores add column if not exists voided boolean not null default false;

-- ---------- boards: 0025's definitions plus "and not s.voided" ----------

create or replace view public.game_placements with (security_invoker = true) as
select s.activity_id, s.player_email, s.team_id, s.score,
       rank() over (
         partition by s.activity_id
         order by case when a.scoring_type = 'higher_is_better' then -s.score else s.score end, s.reached_at
       ) as rank,
       s.reached_at
from public.scores s
join public.activities a on a.id = s.activity_id
where a.is_scored and a.kind <> 'challenge' and not s.voided and public.counts_on_boards(s.is_test, s.player_email);

create or replace function public.ledger_points()
returns table (player_email text, day_number int, points numeric)
language sql stable security definer set search_path = '' as $$
  select gr.player_email, a.day_number::int, gr.points::numeric
  from public.game_results gr join public.activities a on a.id = gr.activity_id
  union all
  select s.player_email, a.day_number::int, least(s.score, public.challenge_day_max())
  from public.scores s join public.activities a on a.id = s.activity_id
  where a.kind = 'challenge' and s.player_email is not null and not s.voided and public.counts_on_boards(s.is_test, s.player_email)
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
      and not s.voided and public.counts_on_boards(s.is_test, s.player_email)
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

-- ---------- runs table and player drill-down ----------
-- One row per scored run. points = what the run puts on the ledger right now (0 when voided or not counted).
-- p_player matches part of the email. p_include_test adds test runs, test identities and test accounts.
create or replace function public.admin_runs(p_activity_id text default null, p_player text default null, p_include_test boolean default false)
returns table (activity_id text, player_email text, score numeric, reached_at timestamptz, is_test boolean, voided boolean, rank int, points numeric)
language sql stable security definer set search_path = '' as $$
  select s.activity_id, s.player_email, s.score, s.reached_at,
         s.is_test or public.is_test_email(s.player_email),
         s.voided,
         gr.rank::int,
         case when a.kind = 'challenge'
              then case when not s.voided and public.counts_on_boards(s.is_test, s.player_email) then least(s.score, public.challenge_day_max()) else 0 end
              else coalesce(gr.points, 0) end::numeric
  from public.scores s
  join public.activities a on a.id = s.activity_id
  left join public.game_results gr on gr.activity_id = s.activity_id and gr.player_email = s.player_email
  where s.player_email is not null
    and (p_activity_id is null or s.activity_id = p_activity_id)
    and (p_player is null or position(lower(p_player) in s.player_email) > 0)
    and (p_include_test or not (s.is_test or public.is_test_email(s.player_email)))
  order by s.activity_id, gr.rank nulls last, s.reached_at
  limit 5000
$$;

-- Every ledger entry with its source (what the Ladder adds up), for the drill-down and the CSV export.
create or replace function public.admin_ledger(p_player text default null)
returns table (player_email text, source text, activity_id text, day_number int, points numeric, at timestamptz, note text)
language sql stable security definer set search_path = '' as $$
  select * from (
    select gr.player_email, 'game'::text, gr.activity_id, a.day_number::int, gr.points::numeric, gr.reached_at, null::text
    from public.game_results gr join public.activities a on a.id = gr.activity_id
    union all
    select s.player_email, 'challenge', s.activity_id, a.day_number::int, least(s.score, public.challenge_day_max()), s.reached_at, null
    from public.scores s join public.activities a on a.id = s.activity_id
    where a.kind = 'challenge' and s.player_email is not null and not s.voided and public.counts_on_boards(s.is_test, s.player_email)
    union all
    select sa.target_email, 'adjustment', null, null, sa.delta::numeric, sa.created_at, sa.reason
    from public.score_adjustments sa
    where sa.target_kind = 'person' and public.counts_on_boards(sa.is_test, sa.target_email)
  ) l
  where p_player is null or l.player_email = lower(p_player)
  order by 1, 6
$$;

-- ---------- void / un-void ----------
-- Returns the points the run had on the ledger before the change (0 if it had none).
create or replace function public.admin_void_run(p_activity_id text, p_player_email text, p_void boolean)
returns numeric language plpgsql security definer set search_path = '' as $$
declare
  before numeric;
begin
  select r.points into before from public.admin_runs(p_activity_id, null, true) r where r.player_email = p_player_email;
  if not found then raise exception 'no run for % on %', p_player_email, p_activity_id; end if;
  update public.scores set voided = p_void where activity_id = p_activity_id and player_email = p_player_email;
  return before;
end $$;

-- ---------- allow replay: 0021's reset plus challenge days ----------
create or replace function public.admin_reset_run(p_activity_id text, p_player_email text, p_key_number smallint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_activity_id = 'agent-breaker' then
    delete from public.breaker_sessions where player_email = p_player_email;
  elsif p_activity_id = 'escape-room' then
    delete from public.escape_sessions where player_email = p_player_email;
  elsif p_activity_id = 'honeyhollow-heist' then
    delete from public.heist_attempts where player_email = p_player_email;
    delete from public.heist_progress where player_email = p_player_email;
    delete from public.heist_players where player_email = p_player_email;
  elsif p_activity_id = 'hot-seat' then
    delete from public.hotseat_runs where player_email = p_player_email;
  elsif exists (select 1 from public.activities where id = p_activity_id and kind = 'challenge') then
    delete from public.challenge_attempts ca using public.activities a
    where a.id = p_activity_id and ca.day = a.day_number and ca.player_email = p_player_email;
  else
    raise exception 'unknown game %', p_activity_id;
  end if;
  delete from public.scores where activity_id = p_activity_id and player_email = p_player_email;
  if p_key_number is not null then
    delete from public.adventure_keys_people where player_email = p_player_email and key_number = p_key_number;
  end if;
end $$;

-- ---------- reconcile ----------
-- Read-only checks; problems = 0 everywhere is healthy. sample = up to 5 entries.
create or replace function public.admin_reconcile()
returns table (check_name text, problems int, sample text)
language sql stable security definer set search_path = '' as $$
  with counted as (
    select s.activity_id, s.player_email, a.kind, a.day_number
    from public.scores s join public.activities a on a.id = s.activity_id
    where s.player_email is not null and not s.voided and public.counts_on_boards(s.is_test, s.player_email)
  ),
  no_run as (
    select c.player_email || ' ' || c.activity_id as k from counted c
    where not case c.activity_id
      when 'agent-breaker' then exists (select 1 from public.breaker_sessions x where x.player_email = c.player_email)
      when 'escape-room' then exists (select 1 from public.escape_sessions x where x.player_email = c.player_email)
      when 'honeyhollow-heist' then exists (select 1 from public.heist_players x where x.player_email = c.player_email)
      when 'hot-seat' then exists (select 1 from public.hotseat_runs x where x.player_email = c.player_email)
      else c.kind <> 'challenge' or exists (select 1 from public.challenge_attempts x where x.player_email = c.player_email and x.day = c.day_number and x.finished_at is not null)
    end
  ),
  not_listed as (
    select c.player_email || ' ' || c.activity_id as k from counted c
    where not exists (select 1 from public.people p where p.email = c.player_email)
  ),
  ledger as (select player_email, sum(points) as pts from public.ledger_points() group by player_email),
  board_mismatch as (
    select l.player_email || ' ' || l.pts || ' vs ' || coalesce(o.points::text, 'missing') as k
    from ledger l left join public.overall_leaderboard() o on o.participant_id = l.player_email
    where o.points is distinct from l.pts
  )
  select 'score_without_run', count(*)::int, string_agg(k, ', ') filter (where rn <= 5) from (select k, row_number() over () rn from no_run) t
  union all
  select 'score_not_on_people_list', count(*)::int, string_agg(k, ', ') filter (where rn <= 5) from (select k, row_number() over () rn from not_listed) t
  union all
  select 'ladder_differs_from_ledger', count(*)::int, string_agg(k, ', ') filter (where rn <= 5) from (select k, row_number() over () rn from board_mismatch) t
$$;

revoke execute on function public.admin_runs(text, text, boolean), public.admin_ledger(text), public.admin_void_run(text, text, boolean),
  public.admin_reconcile() from public, anon, authenticated;
grant execute on function public.admin_runs(text, text, boolean), public.admin_ledger(text), public.admin_void_run(text, text, boolean),
  public.admin_reconcile() to service_role;
