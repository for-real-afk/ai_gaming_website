-- 0015 · The Hot Seat: AI Edition (game night four, Fri 11 Dec) + performance-based event points for every game.
--
-- 1. Event points (mirror of src/lib/points.ts; scripts/check-points-sql.ts compares the two on sample runs).
--    Each game turns performance into 0…game_max_points(); rank no longer gives points.
--    Game boards (and Game Champions) rank the raw score; equal scores go to whoever reached it first (scores.reached_at).
--    The ledger is game points + daily challenge points (capped per day). Bazaar feedback and the kickoff earn nothing.
--    All games are solo: team rows no longer credit anyone.
--    placement_points() (0003) stays defined but nothing on the boards uses it; my_profile_stats() (unused by the app) still does.
-- 2. Question banks (imported by organisers; the built-in bank lives in code as 'builtin').
-- 3. Runs (one per player per window; test runs from dry-run mode don't count) and answers (feed Crowd Pulse).
-- Service role only: the app's server reads and writes the hotseat_* tables. No client policies.

-- ---------- 1 · event points ----------
-- POINTS FUNCTIONS START (scripts/check-points-sql.ts loads this block on its own)

create or replace function public.game_max_points() returns int
language sql immutable as $$ select 60 $$; -- GAME_MAX_POINTS [TBC after the dry run]

create or replace function public.challenge_day_max() returns int
language sql immutable as $$ select 60 $$; -- CHALLENGE.dayCap

create or replace function public.event_points_cap(p numeric) returns int
language sql immutable as $$ select least(public.game_max_points(), greatest(0, round(p)))::int $$;

-- Agent Breaker. Broken scores are ≥ 100 (engine floor), unbroken ≤ 99.
create or replace function public.breaker_event_points(p_score numeric) returns int
language sql immutable as $$
  select public.event_points_cap(case
    when p_score >= 100 then 36 + 24 * least(1, greatest(0, (p_score - 130) / 870.0))
    else 30 * p_score / 100.0 end)
$$;

-- Midnight at the Lab. Escaped scores are ≥ 800 (engine floor), trapped = 100 × rooms ≤ 700.
create or replace function public.escape_event_points(p_score numeric) returns int
language sql immutable as $$
  select public.event_points_cap(case
    when p_score >= 800 then 36 + 24 * least(1, greatest(0, (p_score - 1000) / 1800.0))
    else 30 * p_score / 800.0 end)
$$;

-- Honeyhollow Heist: 36 × core cleared / 3 + 16 × bonus cleared / 2 + 8 × min(1, best-score sum / 590).
create or replace function public.heist_event_points(p_core int, p_bonus int, p_best_sum numeric) returns int
language sql immutable as $$
  select public.event_points_cap(36 * coalesce(p_core, 0) / 3.0 + 16 * coalesce(p_bonus, 0) / 2.0
                                 + least(8, 8 * coalesce(p_best_sum, 0) / 590.0))
$$;

-- The Hot Seat: ladder points → 0 / 17 / 67 / 100 % of game_max_points() at 0 / 1,000 / 32,000 / 125,000, linear between.
create or replace function public.hotseat_event_points(p_score numeric) returns int
language sql immutable as $$
  with a(x0, p0, x1, p1) as (values (0, 0, 1000, 17), (1000, 17, 32000, 67), (32000, 67, 125000, 100))
  select case
    when p_score <= 0 then 0
    when p_score >= 125000 then public.game_max_points()
    else (select public.event_points_cap(public.game_max_points() * (p0 * (x1 - x0) + (p_score - x0) * (p1 - p0)) / (100.0 * (x1 - x0)))
          from a where p_score > x0 and p_score <= x1)
  end
$$;

create or replace function public.game_event_points(p_activity_id text, p_score numeric, p_heist_core int, p_heist_bonus int)
returns int language sql immutable as $$
  select case p_activity_id
    when 'agent-breaker' then public.breaker_event_points(p_score)
    when 'escape-room' then public.escape_event_points(p_score)
    when 'honeyhollow-heist' then public.heist_event_points(p_heist_core, p_heist_bonus, p_score)
    when 'hot-seat' then public.hotseat_event_points(p_score)
    else 0 end
$$;

-- POINTS FUNCTIONS END

-- When a score was reached: now() on insert (the column default; seed.sql passes demo times), and again whenever the
-- score changes. Re-saving the same score keeps the original time.
alter table public.scores add column if not exists reached_at timestamptz not null default now();
create or replace function public.scores_reached_at() returns trigger
language plpgsql as $$
begin
  new.reached_at := case when new.score is distinct from old.score then now() else old.reached_at end;
  return new;
end $$;
drop trigger if exists scores_reached_at on public.scores;
create trigger scores_reached_at before update on public.scores
  for each row execute function public.scores_reached_at();

-- Game boards: raw score, then earliest reached_at. Challenges are not game nights. (reached_at is appended.)
create or replace view public.game_placements with (security_invoker = true) as
select s.activity_id, s.player_email, s.team_id, s.score,
       rank() over (
         partition by s.activity_id
         order by case when a.scoring_type = 'higher_is_better' then -s.score else s.score end, s.reached_at
       ) as rank,
       s.reached_at
from public.scores s
join public.activities a on a.id = s.activity_id
where a.is_scored and a.kind <> 'challenge';

-- One row per player per game, with event points. The Heist's points need its per-level progress.
create or replace view public.game_results with (security_invoker = true) as
select gp.activity_id, gp.player_email, gp.score, gp.rank, gp.reached_at,
       public.game_event_points(gp.activity_id, gp.score, hp.core, hp.bonus) as points
from public.game_placements gp
left join (
  select player_email,
         (count(*) filter (where level <= 3 and passed))::int as core,
         (count(*) filter (where level >= 4 and passed))::int as bonus
  from public.heist_progress group by player_email
) hp on gp.activity_id = 'honeyhollow-heist' and hp.player_email = gp.player_email
where gp.player_email is not null;

create or replace view public.individual_credits with (security_invoker = true) as
select activity_id, player_email, points from public.game_results;

-- SECURITY DEFINER so boards can count everyone's rows while the tables stay own-row only. Returns points only.
create or replace function public.ledger_points()
returns table (player_email text, day_number int, points numeric)
language sql stable security definer set search_path = '' as $$
  select gr.player_email, a.day_number::int, gr.points::numeric
  from public.game_results gr join public.activities a on a.id = gr.activity_id
  union all
  select s.player_email, a.day_number::int, least(s.score, public.challenge_day_max())
  from public.scores s join public.activities a on a.id = s.activity_id
  where a.kind = 'challenge' and s.player_email is not null
$$;

create or replace function public.game_leaderboard(p_activity_id text)
returns table (rank int, participant_id text, kind text, display_name text, avatar_id int, meta text, points numeric, value_display text)
language sql stable set search_path = '' as $$
  select gr.rank::int,
         gr.player_email,
         'user',
         coalesce(p.display_name, public.email_display_name(gr.player_email)),
         coalesce(p.avatar_id, public.email_avatar(gr.player_email))::int,
         coalesce(p.department::text, ''),
         gr.points::numeric,
         public.format_score(a.unit, gr.score)
  from public.game_results gr
  join public.activities a on a.id = gr.activity_id
  left join public.profiles p on p.email = gr.player_email
  where gr.activity_id = p_activity_id
  order by 1, gr.reached_at, 4
$$;

revoke execute on function public.ledger_points() from public, anon;
grant execute on function public.ledger_points() to authenticated;

-- ---------- the activity (seed.sql also has it; this covers databases seeded before 0015) ----------
-- Skipped on a fresh database (no event days yet): seed.sql adds it there.

insert into public.activities (id, day_number, name, kind, start_time, end_time, end_day_offset, is_scored, participant_type, scoring_type, unit, description)
select 'hot-seat', 5, 'The Hot Seat: AI Edition', 'game', '21:30', '23:30', 0, true, 'individual', 'higher_is_better', 'pts',
       'Twelve AI questions, one seat, and Dr. Token asking. Climb the ladder, use your four lifelines well, and know when to walk away.'
where exists (select 1 from public.event_days where number = 5)
on conflict (id) do update set day_number = excluded.day_number, name = excluded.name, kind = excluded.kind, start_time = excluded.start_time,
  end_time = excluded.end_time, end_day_offset = excluded.end_day_offset, is_scored = excluded.is_scored, description = excluded.description;

-- ---------- 2 · question banks ----------

create table public.hotseat_banks (
  id text primary key,
  name text not null,
  created_by text,
  created_at timestamptz not null default now(),
  question_count int not null
);

create table public.hotseat_questions (
  bank_id text not null references public.hotseat_banks (id) on delete cascade,
  id text not null,
  level smallint not null check (level between 1 and 12),
  evidence text,
  question text not null check (char_length(question) <= 300),
  options jsonb not null,            -- [{ "id": "o1", "text": "…" }, … ×4]
  correct_id text not null check (correct_id in ('o1', 'o2', 'o3', 'o4')),
  explanation text not null,
  ai_hint jsonb,                     -- { "text": "… {opt:o3} …", "confidence": 70, "isWrong": false } or null
  crowd_bias numeric not null check (crowd_bias > 0 and crowd_bias < 1),
  primary key (bank_id, id)
);

-- Single row: which bank new runs draw from (null = the built-in bank in code).
create table public.hotseat_settings (
  id boolean primary key default true check (id),
  active_bank_id text references public.hotseat_banks (id) on delete set null,
  updated_by text,
  updated_at timestamptz not null default now()
);
insert into public.hotseat_settings (id) values (true) on conflict do nothing;

-- ---------- 3 · runs and answers ----------

create table public.hotseat_runs (
  id uuid primary key,
  player_email text not null,
  window_id text not null,
  is_test boolean not null default false,
  bank_id text not null,             -- 'builtin' or hotseat_banks.id (no FK: the built-in bank is not a row)
  status text not null check (status in ('active', 'won', 'lost', 'walked')),
  level smallint not null,
  ladder_points int not null default 0,
  event_points int not null default 0,
  state jsonb not null,              -- the engine's Run (src/lib/hotseat/engine.ts)
  rev int not null default 0,        -- optimistic concurrency
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  updated_at timestamptz not null default now()
);
-- One real run per player per window. Test runs (dry run) can be reset and replayed.
create unique index hotseat_runs_one_per_window on public.hotseat_runs (player_email, window_id) where not is_test;
create index hotseat_runs_player on public.hotseat_runs (player_email, window_id, is_test);

create table public.hotseat_answers (
  run_id uuid not null references public.hotseat_runs (id) on delete cascade,
  player_email text not null,
  is_test boolean not null,
  bank_id text not null,
  question_id text not null,
  level smallint not null,
  option_id text,                    -- null = timed out
  correct boolean not null,
  ms int not null,
  lifelines text[] not null default '{}',
  created_at timestamptz not null default now(),
  primary key (run_id, level, question_id)
);
create index hotseat_answers_crowd on public.hotseat_answers (bank_id, question_id) where not is_test and option_id is not null;

-- Crowd Pulse: real picks on one question by option id (test runs and the asking player excluded).
create or replace function public.hotseat_picks(p_bank_id text, p_question_id text, p_exclude_email text)
returns table (option_id text, n bigint)
language sql stable security definer set search_path = '' as $$
  select option_id, count(*) from public.hotseat_answers
  where bank_id = p_bank_id and question_id = p_question_id and not is_test and option_id is not null and player_email <> p_exclude_email
  group by option_id
$$;

alter table public.hotseat_banks enable row level security;
alter table public.hotseat_questions enable row level security;
alter table public.hotseat_settings enable row level security;
alter table public.hotseat_runs enable row level security;
alter table public.hotseat_answers enable row level security;

revoke execute on function public.hotseat_picks(text, text, text) from public, anon, authenticated;
grant execute on function public.hotseat_picks(text, text, text) to service_role;
