-- Seed status: real configuration present, no demo data. Needs all migrations (deploy/prod-db-status.sql all ok).
-- Run after deploy/prod-seed.sql: deploy/migrate-prod.md step 4. 'warn' rows are left for an organiser (the treasure).
with checks(step, severity, name, ok, detail) as (
  values
  ('seed', 'fail', 'event days', (select count(*) from public.event_days) = 5, (select count(*)::text from public.event_days) || ' of 5'),
  ('seed', 'fail', 'activities on the plan', (select count(*) from public.activities where id in ('challenge-mon', 'challenge-tue', 'challenge-wed', 'challenge-thu', 'agent-breaker', 'honeyhollow-heist', 'escape-room', 'hot-seat')) = 8, (select count(*)::text from public.activities) || ' rows'),
  ('seed', 'fail', 'awards', (select count(*) from public.awards) >= 4, (select count(*)::text from public.awards) || ' rows'),
  ('seed', 'fail', 'breaker questions', (select count(*) from public.breaker_questions) > 0, (select count(*)::text from public.breaker_questions) || ' rows'),
  ('seed', 'fail', 'challenge questions (4 days x 5)', (select count(*) from public.challenge_questions) >= 20, (select count(*)::text from public.challenge_questions) || ' rows'),
  ('seed', 'fail', 'no demo people (@databeat.example)',
    not exists (select 1 from public.profiles where email like '%@databeat.example')
    and not exists (select 1 from public.scores where player_email like '%@databeat.example')
    and not exists (select 1 from public.team_members where member_email like '%@databeat.example')
    and not exists (select 1 from public.heist_progress where player_email like '%@databeat.example')
    and not exists (select 1 from public.people where email like '%@databeat.example'),
    'profiles, scores, team_members, heist_progress, people'),
  ('seed', 'fail', 'no 0007 test team (escape_room-7)', not exists (select 1 from public.teams where id = 'escape_room-7'), 'deploy/prod-seed.sql removes it while it has no members'),
  ('seed', 'warn', 'real treasure set', not exists (select 1 from public.breaker_treasure where key_code like 'PLACEHOLDER%' or clue like 'PLACEHOLDER%'), 'set it in the SQL editor; never commit it')
)
select step, severity, name, ok, detail from checks;
