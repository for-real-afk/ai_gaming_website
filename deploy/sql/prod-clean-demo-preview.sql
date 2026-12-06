-- [S3a] READ-ONLY preview of deploy/prod-clean-demo.sql: the rows it will delete, per table. Changes nothing.
-- Same conditions as the cleanup. Works at any migration step from 0001. Tested by scripts/check-prod-run-order.ts.
with doomed_teams as (
  select t.id from public.teams t
  where not exists (select 1 from public.team_members m where m.team_id = t.id and m.member_email not like '%@databeat.example')
)
select
  (select count(*) from doomed_teams) as teams,
  (select count(*) from public.team_members
     where team_id in (select id from doomed_teams) or member_email like '%@databeat.example') as team_members,
  (select count(*) from public.scores
     where team_id in (select id from doomed_teams) or player_email like '%@databeat.example') as scores,
  (select count(*) from public.attendance where player_email like '%@databeat.example') as attendance,
  (select count(*) from public.profiles where email like '%@databeat.example' and user_id is null) as profiles,
  (select count(*) from public.profiles where email like '%@databeat.example' and user_id is not null) as demo_profiles_signed_in_kept;
