-- 0019 · Admin toggles (§8 booth baseline; later §10 game control, §11 dry run) as one jsonb on the single-row
-- app_settings. Read and written by the app's server with the service role only (app_settings has RLS, no policies).
-- Run AFTER 0018.

alter table public.app_settings add column if not exists flags jsonb not null default '{}'::jsonb;
grant select, update on public.app_settings to service_role;
