-- §10 admin tools: audit log, score adjustments (person → The Ladder, VP → VP board), reset one player's run,
-- merge a duplicate person into the right one. Run after 0020. Service role only (the app checks organisers).

-- ---------- audit log ----------
create table if not exists public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor text not null,
  action text not null,
  target text,
  detail jsonb not null default '{}'::jsonb
);
create index if not exists audit_log_at on public.audit_log (at desc);
alter table public.audit_log enable row level security;
revoke all on public.audit_log from public, anon, authenticated;
grant select, insert on public.audit_log to service_role;

-- ---------- score adjustments ----------
create table if not exists public.score_adjustments (
  id uuid primary key,
  target_kind text not null check (target_kind in ('person', 'vp')),
  target_email text not null check (target_email = lower(btrim(target_email))),
  delta int not null check (delta <> 0 and abs(delta) <= 1000),
  reason text not null check (char_length(btrim(reason)) between 3 and 300),
  actor text not null,
  created_at timestamptz not null default now(),
  is_test boolean not null default false
);
create index if not exists score_adjustments_target on public.score_adjustments (target_kind, target_email);
alter table public.score_adjustments enable row level security;
revoke all on public.score_adjustments from public, anon, authenticated;
grant select, insert, delete on public.score_adjustments to service_role;

-- Person adjustments count on The Ladder (overall) only: day_number is null, so day boards skip them.
create or replace function public.ledger_points()
returns table (player_email text, day_number int, points numeric)
language sql stable security definer set search_path = '' as $$
  select gr.player_email, a.day_number::int, gr.points::numeric
  from public.game_results gr join public.activities a on a.id = gr.activity_id
  union all
  select s.player_email, a.day_number::int, least(s.score, public.challenge_day_max())
  from public.scores s join public.activities a on a.id = s.activity_id
  where a.kind = 'challenge' and s.player_email is not null
  union all
  select sa.target_email, null::int, sa.delta::numeric
  from public.score_adjustments sa
  where sa.target_kind = 'person'
$$;
revoke execute on function public.ledger_points() from public, anon;
grant execute on function public.ledger_points() to authenticated, service_role;

-- ---------- reset one player's run ----------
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
  else
    raise exception 'unknown game %', p_activity_id;
  end if;
  delete from public.scores where activity_id = p_activity_id and player_email = p_player_email;
  if p_key_number is not null then
    delete from public.adventure_keys_people where player_email = p_player_email and key_number = p_key_number;
  end if;
end $$;

-- ---------- merge a duplicate person ----------
-- Everything p_from did moves to p_to. Where both have a row that can only exist once (a game run, a scan of the same
-- booth, a challenge score), p_to's row is kept and p_from's is dropped. Then p_from's profile and person row go.
create or replace function public.admin_merge_player(p_from text, p_to text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_from = p_to then raise exception 'same person'; end if;
  if not exists (select 1 from public.people where email = p_to) then raise exception 'unknown person %', p_to; end if;

  update public.scores s set player_email = p_to where s.player_email = p_from
    and not exists (select 1 from public.scores t where t.activity_id = s.activity_id and t.player_email = p_to);
  update public.attendance s set player_email = p_to where s.player_email = p_from
    and not exists (select 1 from public.attendance t where t.activity_id = s.activity_id and t.player_email = p_to);
  update public.team_members s set member_email = p_to where s.member_email = p_from
    and not exists (select 1 from public.team_members t where t.team_id = s.team_id and t.member_email = p_to);
  update public.booth_scans s set scanner_email = p_to where s.scanner_email = p_from
    and not exists (select 1 from public.booth_scans t where t.solution_id = s.solution_id and t.scanner_email = p_to);
  update public.solution_creations s set submitter_email = p_to where s.submitter_email = p_from
    and not exists (select 1 from public.solution_creations t where t.created_key = s.created_key and t.submitter_email = p_to);
  update public.hotseat_runs s set player_email = p_to where s.player_email = p_from
    and (s.is_test or not exists (select 1 from public.hotseat_runs t where t.window_id = s.window_id and t.player_email = p_to and not t.is_test));
  update public.hotseat_answers a set player_email = p_to
    where a.player_email = p_from and exists (select 1 from public.hotseat_runs r where r.id = a.run_id and r.player_email = p_to);
  update public.score_adjustments set target_email = p_to where target_kind = 'person' and target_email = p_from;
  update public.people set manager_email = p_to where manager_email = p_from;
  update public.people set director_email = p_to where director_email = p_from;
  update public.people set vp_email = p_to where vp_email = p_from;

  -- Tables keyed to profiles(email): move only when p_to has a profile to point at.
  if exists (select 1 from public.profiles where email = p_to) then
    update public.breaker_sessions s set player_email = p_to where s.player_email = p_from
      and not exists (select 1 from public.breaker_sessions t where t.player_email = p_to);
    update public.escape_sessions s set player_email = p_to where s.player_email = p_from
      and not exists (select 1 from public.escape_sessions t where t.player_email = p_to);
    update public.heist_players s set player_email = p_to where s.player_email = p_from
      and not exists (select 1 from public.heist_players t where t.player_email = p_to);
    update public.heist_progress s set player_email = p_to where s.player_email = p_from
      and not exists (select 1 from public.heist_progress t where t.level = s.level and t.player_email = p_to);
    update public.heist_attempts set player_email = p_to where player_email = p_from;
    update public.adventure_keys_people s set player_email = p_to where s.player_email = p_from
      and not exists (select 1 from public.adventure_keys_people t where t.key_number = s.key_number and t.player_email = p_to);
  end if;

  delete from public.scores where player_email = p_from;
  delete from public.attendance where player_email = p_from;
  delete from public.team_members where member_email = p_from;
  delete from public.booth_scans where scanner_email = p_from;
  delete from public.solution_creations where submitter_email = p_from;
  delete from public.hotseat_runs where player_email = p_from;
  delete from public.profiles where email = p_from;   -- cascades the rest of p_from's game rows
  delete from public.people where email = p_from;
end $$;

revoke execute on function public.admin_reset_run(text, text, smallint), public.admin_merge_player(text, text) from public, anon, authenticated;
grant execute on function public.admin_reset_run(text, text, smallint), public.admin_merge_player(text, text) to service_role;
