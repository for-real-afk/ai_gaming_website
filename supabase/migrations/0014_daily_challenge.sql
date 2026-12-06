-- 0014 · Daily AI challenge: 5 timed questions a day (Mon–Thu), one attempt each, scored on the server.
--  * challenge_questions: the bank WITH answers. No client access at all (RLS on, no policies); only the
--    server (service role) reads it. Organisers can edit or deactivate rows in the SQL editor.
--  * challenge_attempts: one row per (player, day). Players may read their own row; every write goes through
--    the server routes (/api/challenge, /api/challenge/[day]) with the service role.
--  * Finishing writes ONE row to public.scores on that day's challenge activity (challenge-mon … challenge-thu).
--    Those points go straight into the ledger (not through game placements), so they count on the overall,
--    day and profile boards. challenge_leaderboard(p_day) ranks challenge points alone (null = whole week).
--  * Replaces the old "+10 per daily_challenge_submissions row" rule from 0013 (that table is left in place, unused).
-- Run AFTER 0013. Then re-run supabase/seed.sql (scripts/gen-seed.ts) to load the questions.

-- ---------- Questions (server only) ----------
create table if not exists public.challenge_questions (
  id text primary key,
  day smallint not null check (day between 1 and 4),
  type text not null check (type in ('quick_pick', 'spot_fake', 'better_prompt', 'safe_or_not', 'quick_number')),
  evidence text check (char_length(evidence) <= 400),
  prompt text not null check (char_length(prompt) between 1 and 400),
  options jsonb check (options is null or jsonb_typeof(options) = 'array'),
  answer text not null check (char_length(answer) between 1 and 40),
  explanation text not null default '',
  active boolean not null default true
);
create index if not exists challenge_questions_day_idx on public.challenge_questions (day);
alter table public.challenge_questions enable row level security;
revoke all on public.challenge_questions from anon, authenticated;

-- ---------- Attempts ----------
create table if not exists public.challenge_attempts (
  player_email text not null check (player_email = lower(player_email)),
  day smallint not null check (day between 1 and 4),
  question_ids text[] not null check (cardinality(question_ids) = 5),
  current_index smallint not null default 0 check (current_index between 0 and 5),
  started_at timestamptz not null default now(),
  question_started_at timestamptz not null default now(),
  answers jsonb not null default '[]'::jsonb,
  score int,
  breakdown jsonb,
  finished_at timestamptz,
  rank_before int,
  rank_after int,
  primary key (player_email, day) -- one attempt per person per day
);
alter table public.challenge_attempts enable row level security;
revoke insert, update, delete on public.challenge_attempts from anon, authenticated;
drop policy if exists "read: own rows" on public.challenge_attempts;
create policy "read: own rows" on public.challenge_attempts for select to authenticated
  using (player_email = (select email from public.profiles where user_id = auth.uid()));

-- ---------- Challenge activities take a score row (validate_score needs is_scored) ----------
update public.activities set is_scored = true where kind = 'challenge';

-- ...but they are not game nights: no placement points for them.
create or replace view public.game_placements with (security_invoker = true) as
select s.activity_id, s.player_email, s.team_id, s.score,
       rank() over (
         partition by s.activity_id
         order by case when a.scoring_type = 'higher_is_better' then -s.score else s.score end
       ) as rank
from public.scores s
join public.activities a on a.id = s.activity_id
where a.is_scored and a.kind <> 'challenge';

-- ---------- Points ledger: challenge score counts as-is ----------
create or replace function public.ledger_points()
returns table (player_email text, day_number int, points numeric)
language sql stable security definer set search_path = '' as $$
  select ic.player_email, a.day_number::int, ic.points::numeric
  from public.individual_credits ic join public.activities a on a.id = ic.activity_id
  union all
  select s.player_email, a.day_number::int, s.score
  from public.scores s join public.activities a on a.id = s.activity_id
  where a.kind = 'challenge' and s.player_email is not null
  union all
  select f.player_email, f.day, least(2 * count(*), 6)
  from (select player_email, substring(booth_id from 2 for 1)::int as day from public.bazaar_feedback) f
  group by f.player_email, f.day
  union all
  select at.player_email, a.day_number::int, 5
  from public.attendance at join public.activities a on a.id = at.activity_id
  where at.activity_id = 'kickoff'
$$;

-- ---------- Challenge board: one day (p_day) or the whole week (null) ----------
create or replace function public.challenge_leaderboard(p_day int default null)
returns table (rank int, participant_id text, kind text, display_name text, avatar_id int, meta text, points numeric, value_display text)
language sql stable set search_path = '' as $$
  select * from public.individual_board((
    select coalesce(jsonb_object_agg(player_email, pts), '{}'::jsonb) from (
      select s.player_email, sum(s.score) as pts
      from public.scores s join public.activities a on a.id = s.activity_id
      where a.kind = 'challenge' and s.player_email is not null and (p_day is null or a.day_number = p_day)
      group by s.player_email
    ) y
  ))
$$;

revoke execute on function public.challenge_leaderboard(int) from public, anon;
grant execute on function public.challenge_leaderboard(int) to authenticated;
-- The challenge server routes read your rank (overall_leaderboard) with the service role.
grant execute on all functions in schema public to service_role;
grant select, insert, update on public.challenge_attempts to service_role;
grant select, insert, update, delete on public.challenge_questions to service_role;
