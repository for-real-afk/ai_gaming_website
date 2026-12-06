-- 0018 · Solution Creation (§7): people log something they built with AI this week.
--  * Service role only (the app's server checks the signed-in user). RLS on, no policies.
--  * VP points are NOT stored: tool -> points comes from points.ts and the VP is resolved from public.people when the
--    VP board is read, so a rejected row earns 0 and a tool change recalculates without a migration.
--  * created_key: client idempotency key, unique per submitter. is_test: written in dry-run mode (§11).
-- Run AFTER 0017.

create table if not exists public.solution_creations (
  id uuid primary key,
  submitter_email text not null check (submitter_email = lower(submitter_email)),
  submitter_name text not null default '' check (char_length(submitter_name) <= 80),
  team text not null default '' check (char_length(team) <= 80),
  manager text not null default '' check (char_length(manager) <= 80),
  description text not null check (char_length(description) between 1 and 280),
  tool text not null check (tool in ('mia', 'apps_script', 'claude')),
  link text not null default '' check (char_length(link) <= 500),
  status text not null default 'active' check (status in ('active', 'rejected')),
  reject_reason text not null default '' check (char_length(reject_reason) <= 200),
  created_key text not null,
  is_test boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (submitter_email, created_key)
);
create index if not exists solution_creations_submitter on public.solution_creations (submitter_email, created_at);

alter table public.solution_creations enable row level security;
revoke all on public.solution_creations from anon, authenticated;
grant select, insert, update, delete on public.solution_creations to service_role;
