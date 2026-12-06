-- 0020 · §5: boards are read by the app's server (service role) and cached, not by each browser over Realtime.
-- Explicit grants so the server can call the board RPCs whatever the project's default privileges are.
-- Run AFTER 0019.

grant execute on function public.overall_leaderboard(), public.game_leaderboard(text), public.challenge_leaderboard(int)
  to service_role;

-- §5: the daily challenge board ranks like the game boards: score, then whoever reached it first (the latest
-- reached_at among the counted attempts). Only identical score and time share a rank.
create or replace function public.challenge_leaderboard(p_day int default null)
returns table (rank int, participant_id text, kind text, display_name text, avatar_id int, meta text, points numeric, value_display text)
language sql stable set search_path = '' as $$
  with t as (
    select s.player_email, sum(s.score)::numeric as pts, max(s.reached_at) as at
    from public.scores s join public.activities a on a.id = s.activity_id
    where a.kind = 'challenge' and s.player_email is not null and (p_day is null or a.day_number = p_day)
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
revoke execute on function public.challenge_leaderboard(int) from public, anon;
grant execute on function public.challenge_leaderboard(int) to authenticated, service_role;
