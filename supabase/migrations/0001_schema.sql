-- AI Week core schema.
-- Identity rule: an individual player is their lower-case WORK EMAIL everywhere
-- (scores, attendance, team_members). Games never need a Supabase user id.
-- profiles links an email to an auth user once that person signs in with Google.

create type public.activity_kind as enum ('talk', 'workshop', 'game', 'contest', 'showcase', 'peer', 'ceremony');
create type public.participant_type as enum ('individual', 'team');
create type public.scoring_type as enum ('higher_is_better', 'lower_is_better');
create type public.score_unit as enum ('pts', 'votes', 'time');
create type public.team_type as enum ('build_lab', 'trivia', 'escape_room', 'other');
create type public.department as enum ('HR', 'Finance', 'Delivery', 'Sales', 'Ops', 'Engineering', 'Other');

-- Single-row settings. allowed_email_domain = '' means "no domain lock" (local dev only).
create table public.app_settings (
  id boolean primary key default true check (id),
  allowed_email_domain text not null default ''
);
insert into public.app_settings default values;

create table public.event_days (
  number smallint primary key check (number between 1 and 5),
  date date not null unique,
  weekday text not null check (weekday in ('Mon', 'Tue', 'Wed', 'Thu', 'Fri')),
  theme text not null,
  blurb text not null default ''
);

create table public.activities (
  id text primary key,
  day_number smallint references public.event_days (number) on update cascade on delete set null, -- null = unscheduled bonus
  name text not null,
  kind public.activity_kind not null,
  start_time time,
  end_time time,
  is_scored boolean not null default false,
  participant_type public.participant_type not null default 'individual',
  scoring_type public.scoring_type not null default 'higher_is_better',
  unit public.score_unit not null default 'pts',
  description text not null default '',
  constraint activities_time_order check (start_time is null or end_time is null or end_time > start_time)
);

create table public.profiles (
  email text primary key check (email = lower(email) and position('@' in email) > 1),
  user_id uuid unique references auth.users (id) on delete set null, -- null until the person signs in
  display_name text not null check (char_length(display_name) between 1 and 60),
  department public.department,
  avatar_id smallint not null default 0 check (avatar_id between 0 and 47),
  onboarded boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.teams (
  id text primary key,
  name text not null,
  type public.team_type not null,
  avatar_id smallint not null default 0 check (avatar_id between 0 and 47)
);

create table public.team_members (
  team_id text not null references public.teams (id) on delete cascade,
  member_email text not null check (member_email = lower(member_email)),
  primary key (team_id, member_email)
);
create index team_members_email_idx on public.team_members (member_email);

create table public.scores (
  id bigint generated always as identity primary key,
  activity_id text not null references public.activities (id) on delete cascade,
  player_email text check (player_email = lower(player_email)),
  team_id text references public.teams (id) on delete cascade,
  score numeric not null,
  updated_at timestamptz not null default now(),
  constraint scores_one_participant check (num_nonnulls(player_email, team_id) = 1)
);
create unique index scores_player_uniq on public.scores (activity_id, player_email) where player_email is not null;
create unique index scores_team_uniq on public.scores (activity_id, team_id) where team_id is not null;

create table public.attendance (
  activity_id text not null references public.activities (id) on delete cascade,
  player_email text not null check (player_email = lower(player_email)),
  checked_in_at timestamptz not null default now(),
  primary key (activity_id, player_email)
);
create index attendance_email_idx on public.attendance (player_email);

create table public.awards (
  id text primary key,
  name text not null,
  description text not null default '',
  winner_email text,
  winner_team_id text references public.teams (id) on delete set null,
  is_final boolean not null default false
);

create table public.rank_snapshots (
  snapshot_date date not null,
  player_email text not null,
  rank int not null,
  points numeric not null,
  primary key (snapshot_date, player_email)
);

-- ---------- Write-path guards (games write with the service key; these still run) ----------

create function public.normalise_player_email() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.player_email := lower(trim(new.player_email));
  return new;
end $$;

create function public.normalise_member_email() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.member_email := lower(trim(new.member_email));
  return new;
end $$;

create trigger scores_normalise before insert or update on public.scores
  for each row execute function public.normalise_player_email();
create trigger attendance_normalise before insert or update on public.attendance
  for each row execute function public.normalise_player_email();
create trigger team_members_normalise before insert or update on public.team_members
  for each row execute function public.normalise_member_email();

-- Reject scores that don't fit the activity (wrong participant kind, unscored activity).
create function public.validate_score() returns trigger
language plpgsql set search_path = '' as $$
declare
  a record;
begin
  select is_scored, participant_type into a from public.activities where id = new.activity_id;
  if not found or not a.is_scored then
    raise exception 'activity % is not a scored activity', new.activity_id;
  end if;
  if a.participant_type = 'team' and new.team_id is null then
    raise exception 'activity % is a team game: set team_id, not player_email', new.activity_id;
  end if;
  if a.participant_type = 'individual' and new.player_email is null then
    raise exception 'activity % is individual: set player_email, not team_id', new.activity_id;
  end if;
  new.updated_at := now();
  return new;
end $$;

create trigger scores_validate before insert or update on public.scores
  for each row execute function public.validate_score();
