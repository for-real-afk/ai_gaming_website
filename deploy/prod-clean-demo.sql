-- Removes the demo seed (supabase/seed.sql, applied to the main project on 3 Dec) from production:
-- the @databeat.example demo people and everything they own, and teams with no real member.
-- Keeps configuration (activities, awards, questions, treasure) and every real person's rows. Safe to re-run.
-- Run after the migrations and deploy/prod-seed.sql, before anyone plays. Tested in PGlite by scripts/check-prod-db.ts.
begin;

-- Teams with no real member (demo teams, 0007's test team). Their scores and members go with them (on delete cascade).
delete from public.teams t
where not exists (
  select 1 from public.team_members m where m.team_id = t.id and m.member_email not like '%@databeat.example'
);

delete from public.scores where player_email like '%@databeat.example';
delete from public.attendance where player_email like '%@databeat.example';
delete from public.team_members where member_email like '%@databeat.example';
-- Demo profiles never signed in (user_id null). Game progress keyed by profile email cascades with them.
delete from public.profiles where email like '%@databeat.example' and user_id is null;

commit;

-- Must return 0 in every column.
select
  (select count(*) from public.profiles where email like '%@databeat.example') as demo_profiles,
  (select count(*) from public.scores where player_email like '%@databeat.example') as demo_player_scores,
  (select count(*) from public.scores s where s.team_id is not null
     and not exists (select 1 from public.teams t where t.id = s.team_id)) as orphan_team_scores,
  (select count(*) from public.attendance where player_email like '%@databeat.example') as demo_attendance;
