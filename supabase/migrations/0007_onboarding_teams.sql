-- Onboarding: role (company, department, job title) + main team.
-- Team model: team_members stays the source of truth for every game's teams (trivia, escape room, ...).
-- profiles.team_id is the person's MAIN team (the AI Adventure crew), mirrored into team_members by join_team(),
-- so leaderboards and Agent Breaker keep working unchanged.

create type public.company as enum ('mm', 'db');
alter type public.department add value if not exists 'Data/Analytics';
alter type public.department add value if not exists 'Leadership';

alter table public.profiles
  add column company public.company,
  add column job_title text check (job_title is null or char_length(job_title) <= 80),
  add column team_id text references public.teams (id) on delete set null,
  add column onboarding_step smallint not null default 0 check (onboarding_step between 0 and 3);

alter table public.teams
  add column join_code text,
  add column max_members smallint not null default 5 check (max_members between 1 and 50);

alter table public.app_settings
  add column team_join_mode text not null default 'open' check (team_join_mode in ('open', 'code')),
  add column onboarding_team_type text not null default 'escape_room';

-- Backfill main team for seeded people.
update public.profiles p
set team_id = m.team_id
from public.team_members m
join public.teams t on t.id = m.team_id and t.type = 'escape_room'
where m.member_email = p.email;

-- join_code must never be readable by players: hide the column, expose teams through functions/views instead.
revoke select on public.teams from authenticated;
grant select (id, name, type, avatar_id, max_members) on public.teams to authenticated;

-- Profile columns a user may change themselves (team_id only via join_team / leave_team).
grant update (company, job_title, onboarding_step) on public.profiles to authenticated;

-- Team changes lock once the first team game has started (onboarding's first join is always allowed).
create function public.team_change_locked() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.activities a
    join public.event_days d on d.number = a.day_number
    where a.is_scored and a.participant_type = 'team' and a.start_time is not null
      and ((d.date + a.start_time) at time zone 'Asia/Kolkata') <= now()
  )
$$;

create function public.list_onboarding_teams()
returns table (id text, name text, avatar_id int, member_count int, max_members int, requires_code boolean, member_avatars int[])
language sql stable security definer set search_path = '' as $$
  select t.id, t.name, t.avatar_id::int,
         (select count(*) from public.team_members m where m.team_id = t.id)::int,
         t.max_members::int,
         (t.join_code is not null or s.team_join_mode = 'code'),
         array(
           select coalesce(p.avatar_id, public.email_avatar(m.member_email))::int
           from public.team_members m left join public.profiles p on p.email = m.member_email
           where m.team_id = t.id
           order by m.member_email
           limit 5
         )
  from public.teams t cross join public.app_settings s
  where t.type::text = s.onboarding_team_type
    and public.is_allowed_user()
  order by t.name
$$;

-- Atomic join with a row lock on the team: the member cap can't be raced past.
create function public.join_team(p_team_id text, p_code text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles%rowtype;
  t public.teams%rowtype;
  s public.app_settings%rowtype;
  n int;
begin
  if not public.is_allowed_user() then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into me from public.profiles where user_id = auth.uid();
  if not found then raise exception 'no_profile'; end if;
  select * into s from public.app_settings;
  if me.onboarded and me.team_id is not null and public.team_change_locked() then raise exception 'team_locked'; end if;

  select * into t from public.teams where id = p_team_id for update;
  if not found or t.type::text <> s.onboarding_team_type then raise exception 'team_not_found'; end if;
  if t.join_code is not null or s.team_join_mode = 'code' then
    if t.join_code is null or p_code is null or upper(trim(p_code)) <> upper(t.join_code) then raise exception 'bad_code'; end if;
  end if;
  if me.team_id = t.id then return t.id; end if;

  select count(*) into n from public.team_members where team_id = t.id and member_email <> me.email;
  if n >= t.max_members then raise exception 'team_full'; end if;

  delete from public.team_members m using public.teams tt
  where m.team_id = tt.id and tt.type::text = s.onboarding_team_type and m.member_email = me.email;
  insert into public.team_members (team_id, member_email) values (t.id, me.email);
  update public.profiles set team_id = t.id where email = me.email;
  return t.id;
end $$;

create function public.join_team_by_code(p_code text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  tid text;
begin
  select t.id into tid
  from public.teams t cross join public.app_settings s
  where t.join_code is not null and upper(t.join_code) = upper(trim(p_code)) and t.type::text = s.onboarding_team_type;
  if tid is null then raise exception 'bad_code'; end if;
  return public.join_team(tid, p_code);
end $$;

-- "I don't have a team yet": unassigned; organisers assign later.
create function public.leave_team() returns void
language plpgsql security definer set search_path = '' as $$
declare
  me public.profiles%rowtype;
  s public.app_settings%rowtype;
begin
  if not public.is_allowed_user() then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into me from public.profiles where user_id = auth.uid();
  if not found then raise exception 'no_profile'; end if;
  select * into s from public.app_settings;
  if me.onboarded and me.team_id is not null and public.team_change_locked() then raise exception 'team_locked'; end if;
  delete from public.team_members m using public.teams tt
  where m.team_id = tt.id and tt.type::text = s.onboarding_team_type and m.member_email = me.email;
  update public.profiles set team_id = null where email = me.email;
end $$;

create or replace function public.my_profile() returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('email', p.email, 'display_name', p.display_name, 'department', p.department,
                            'avatar_id', p.avatar_id, 'onboarded', p.onboarded, 'company', p.company,
                            'job_title', p.job_title, 'team_id', p.team_id, 'onboarding_step', p.onboarding_step)
  from public.profiles p where p.user_id = auth.uid()
$$;

revoke execute on function public.team_change_locked(), public.list_onboarding_teams(), public.join_team(text, text),
  public.join_team_by_code(text), public.leave_team() from public, anon;
grant execute on function public.team_change_locked(), public.list_onboarding_teams(), public.join_team(text, text),
  public.join_team_by_code(text), public.leave_team() to authenticated;

-- ---------- Test data (safe to keep for the preview; remove before the event) ----------
-- Seeded escape-room teams have 5 members each, so give them one open slot, and add an empty code-only team.
update public.teams set max_members = 6 where type = 'escape_room';
insert into public.teams (id, name, type, avatar_id, join_code, max_members)
values ('escape_room-7', 'Prompt Pirates', 'escape_room', 33, 'BEAT42', 5)
on conflict (id) do nothing;
