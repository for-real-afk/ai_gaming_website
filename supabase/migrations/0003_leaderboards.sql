-- Ranking rules (identical to src/lib/ranking.ts + src/lib/boards.ts):
--  * Ties: standard competition rank (1,1,3). Same score => same rank => same points.
--  * Direction per activity: higher_is_better or lower_is_better (escape room time).
--  * Placement points: 1st 10, 2nd 8, 3rd 6, 4th 5, 5th 4, 6th 3, 7th 2, everyone else 1.
--  * Individual board: own placement points + full team placement points for every team game
--    the player's team scored in + 1 point per attendance row.
--  * Day board: placement points from that day's scored games only (no attendance).
--  * Team board: team placement points + 2 x (attendance rows of members / member count), rounded to 1 dp.
-- All functions are SECURITY INVOKER, so RLS (allowed-domain read) applies to callers.

create function public.placement_points(p_rank bigint) returns int
language sql immutable as $$
  select case p_rank when 1 then 10 when 2 then 8 when 3 then 6 when 4 then 5
                     when 5 then 4 when 6 then 3 when 7 then 2 else 1 end
$$;

create function public.format_score(p_unit public.score_unit, p_score numeric) returns text
language sql immutable as $$
  select case p_unit
    when 'time' then floor(p_score / 60)::int || ':' || lpad((floor(p_score)::int % 60)::text, 2, '0')
    else trim_scale(p_score)::text || ' ' || p_unit::text
  end
$$;

-- Fallbacks for players who appear in game data but have never signed in.
create function public.email_display_name(p_email text) returns text
language sql immutable as $$ select initcap(replace(split_part(p_email, '@', 1), '.', ' ')) $$;

create function public.email_avatar(p_email text) returns int
language sql immutable as $$ select abs(hashtext(p_email)) % 48 $$;

create function public.team_meta(p_team_id text) returns text
language sql stable set search_path = '' as $$
  select case t.type when 'build_lab' then 'Build lab' when 'trivia' then 'Trivia'
                     when 'escape_room' then 'Escape room' else 'Team' end
         || ' · ' || (select count(*) from public.team_members m where m.team_id = t.id) || ' members'
  from public.teams t where t.id = p_team_id
$$;

create view public.game_placements with (security_invoker = true) as
select s.activity_id, s.player_email, s.team_id, s.score,
       rank() over (
         partition by s.activity_id
         order by case when a.scoring_type = 'higher_is_better' then -s.score else s.score end
       ) as rank
from public.scores s
join public.activities a on a.id = s.activity_id
where a.is_scored;

-- Placement points credited to individuals (own games + every member of a scoring team).
create view public.individual_credits with (security_invoker = true) as
select gp.activity_id, gp.player_email, public.placement_points(gp.rank) as points
from public.game_placements gp where gp.player_email is not null
union all
select gp.activity_id, tm.member_email, public.placement_points(gp.rank)
from public.game_placements gp join public.team_members tm on tm.team_id = gp.team_id;

-- Every board returns the same row shape (src/lib/data/supabase.ts -> parseRows).

create function public.game_leaderboard(p_activity_id text)
returns table (rank int, participant_id text, kind text, display_name text, avatar_id int, meta text, points numeric, value_display text)
language sql stable set search_path = '' as $$
  select gp.rank::int,
         coalesce(gp.player_email, gp.team_id),
         case when gp.team_id is null then 'user' else 'team' end,
         coalesce(t.name, p.display_name, public.email_display_name(gp.player_email)),
         coalesce(t.avatar_id, p.avatar_id, public.email_avatar(gp.player_email))::int,
         case when t.id is not null then public.team_meta(t.id) else coalesce(p.department::text, '') end,
         public.placement_points(gp.rank)::numeric,
         public.format_score(a.unit, gp.score)
  from public.game_placements gp
  join public.activities a on a.id = gp.activity_id
  left join public.teams t on t.id = gp.team_id
  left join public.profiles p on p.email = gp.player_email
  where gp.activity_id = p_activity_id
  order by 1, 4
$$;

create function public.individual_board(p_totals jsonb)
returns table (rank int, participant_id text, kind text, display_name text, avatar_id int, meta text, points numeric, value_display text)
language sql stable set search_path = '' as $$
  with totals as (
    select key as player_email, value::numeric as points from jsonb_each_text(p_totals)
  )
  select (rank() over (order by tot.points desc))::int,
         tot.player_email,
         'user',
         coalesce(p.display_name, public.email_display_name(tot.player_email)),
         coalesce(p.avatar_id, public.email_avatar(tot.player_email))::int,
         coalesce(p.department::text, ''),
         tot.points,
         null::text
  from totals tot left join public.profiles p on p.email = tot.player_email
  order by 1, 4
$$;

create function public.overall_leaderboard()
returns table (rank int, participant_id text, kind text, display_name text, avatar_id int, meta text, points numeric, value_display text)
language sql stable set search_path = '' as $$
  select * from public.individual_board((
    select coalesce(jsonb_object_agg(player_email, pts), '{}'::jsonb) from (
      select player_email, sum(points) as pts from (
        select player_email, points from public.individual_credits
        union all
        select player_email, 1 from public.attendance
      ) x group by player_email
    ) y
  ))
$$;

create function public.day_leaderboard(p_day int)
returns table (rank int, participant_id text, kind text, display_name text, avatar_id int, meta text, points numeric, value_display text)
language sql stable set search_path = '' as $$
  select * from public.individual_board((
    select coalesce(jsonb_object_agg(player_email, pts), '{}'::jsonb) from (
      select ic.player_email, sum(ic.points) as pts
      from public.individual_credits ic
      join public.activities a on a.id = ic.activity_id
      where a.day_number = p_day
      group by ic.player_email
    ) y
  ))
$$;

create function public.team_leaderboard()
returns table (rank int, participant_id text, kind text, display_name text, avatar_id int, meta text, points numeric, value_display text)
language sql stable set search_path = '' as $$
  with placement as (
    select gp.team_id, sum(public.placement_points(gp.rank)) as pts
    from public.game_placements gp where gp.team_id is not null group by gp.team_id
  ),
  members as (select team_id, count(*) as n from public.team_members group by team_id),
  attended as (
    select tm.team_id, count(*) as n
    from public.team_members tm join public.attendance at on at.player_email = tm.member_email
    group by tm.team_id
  ),
  scored as (
    select t.id, t.name, t.avatar_id,
           round(coalesce(pl.pts, 0) + 2 * coalesce(att.n::numeric / nullif(m.n, 0), 0), 1) as points
    from public.teams t
    left join placement pl on pl.team_id = t.id
    left join members m on m.team_id = t.id
    left join attended att on att.team_id = t.id
  )
  select (rank() over (order by s.points desc))::int, s.id, 'team', s.name, s.avatar_id::int,
         public.team_meta(s.id), s.points, null::text
  from scored s
  order by 1, 4
$$;

-- ---------- Profile ----------

create function public.my_profile() returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('email', p.email, 'display_name', p.display_name, 'department', p.department,
                            'avatar_id', p.avatar_id, 'onboarded', p.onboarded)
  from public.profiles p where p.user_id = auth.uid()
$$;

create function public.my_profile_stats() returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  me text := (select email from public.profiles where user_id = auth.uid());
  today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if me is null then
    return null;
  end if;
  return jsonb_build_object(
    'email', me,
    'overall', (
      select jsonb_build_object(
        'rank', o.rank, 'points', o.points,
        'previous_rank', (select rs.rank from public.rank_snapshots rs
                          where rs.player_email = me and rs.snapshot_date < today
                          order by rs.snapshot_date desc limit 1))
      from public.overall_leaderboard() o where o.participant_id = me),
    'teams', coalesce((
      select jsonb_agg(jsonb_build_object('team_id', tl.participant_id, 'name', tl.display_name,
                                          'meta', tl.meta, 'rank', tl.rank, 'points', tl.points) order by tl.rank)
      from public.team_leaderboard() tl
      join public.team_members tm on tm.team_id = tl.participant_id and tm.member_email = me), '[]'::jsonb),
    'games', coalesce((
      select jsonb_agg(jsonb_build_object('activity_id', a.id, 'name', a.name, 'day_number', a.day_number,
                                          'team_id', gp.team_id, 'rank', gp.rank,
                                          'points', public.placement_points(gp.rank),
                                          'value', public.format_score(a.unit, gp.score))
                       order by a.day_number nulls last, a.start_time)
      from public.game_placements gp
      join public.activities a on a.id = gp.activity_id
      where gp.player_email = me
         or gp.team_id in (select team_id from public.team_members where member_email = me)), '[]'::jsonb),
    'attended', coalesce((
      select jsonb_agg(jsonb_build_object('activity_id', a.id, 'name', a.name, 'kind', a.kind,
                                          'day_number', a.day_number, 'checked_in_at', at.checked_in_at)
                       order by a.day_number nulls last, a.start_time)
      from public.attendance at join public.activities a on a.id = at.activity_id
      where at.player_email = me), '[]'::jsonb)
  );
end $$;

-- ---------- Daily rank snapshot (feeds the ▲▼ on Profile) ----------

create function public.take_rank_snapshot(p_date date default (now() at time zone 'Asia/Kolkata')::date) returns int
language sql security definer set search_path = '' as $$
  with ins as (
    insert into public.rank_snapshots (snapshot_date, player_email, rank, points)
    select p_date, o.participant_id, o.rank, o.points from public.overall_leaderboard() o
    on conflict (snapshot_date, player_email) do update set rank = excluded.rank, points = excluded.points
    returning 1
  )
  select count(*)::int from ins
$$;

revoke execute on all functions in schema public from public, anon;
grant execute on function
  public.game_leaderboard(text), public.day_leaderboard(int), public.overall_leaderboard(),
  public.team_leaderboard(), public.my_profile(), public.my_profile_stats(),
  public.individual_board(jsonb), public.placement_points(bigint), public.format_score(public.score_unit, numeric),
  public.email_display_name(text), public.email_avatar(text), public.team_meta(text),
  public.is_allowed_user(), public.allowed_domain()
  to authenticated;
revoke execute on function public.take_rank_snapshot(date) from authenticated;
