-- Realtime: boards refetch on any change to scores or attendance.
-- postgres_changes respects RLS, so only allowed-domain users receive events.
alter publication supabase_realtime add table public.scores, public.attendance;

-- Nightly rank snapshot at 23:55 IST (18:25 UTC). Needs the pg_cron extension
-- (Dashboard -> Database -> Extensions). Skipped silently if pg_cron is not enabled;
-- run `select public.take_rank_snapshot();` by hand in that case.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('ai-week-rank-snapshot', '25 18 * * *', 'select public.take_rank_snapshot()');
  end if;
end $$;
