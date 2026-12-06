-- Admin → Questions (§5). Run after 0026.
--
-- Every edit to an Agent Breaker, Midnight at the Lab or daily challenge question is a new row here. Rows are never
-- updated or deleted (no update/delete grant), so the history is complete and a revert is a new row with an old body.
-- The built-in banks (code, breaker_questions, challenge_questions) stay the fallback: a question with no row here
-- plays as built in. The newest row per question wins; `live` is the draft → live switch.
-- Served questions keep their served version: the app hands out "<id>@v<version>" and looks that exact row up later.
-- Hot Seat keeps its own bank versions (0015 hotseat_banks); the treasure stays in breaker_treasure (0005).
-- Who changed what and why is also in audit_log (the app writes it).

create table if not exists public.question_versions (
  game text not null check (game in ('breaker', 'escape', 'challenge')),
  question_id text not null check (question_id ~ '^[a-z0-9][a-z0-9-]{0,39}$'),
  version int not null check (version >= 1),
  body jsonb not null check (jsonb_typeof(body) = 'object' and octet_length(body::text) <= 8000),
  live boolean not null,
  created_at timestamptz not null default now(),
  created_by text not null,
  reason text not null check (char_length(reason) between 1 and 500),
  primary key (game, question_id, version)
);

alter table public.question_versions enable row level security; -- no policies: service role only
revoke all on public.question_versions from anon, authenticated;
grant select, insert on public.question_versions to service_role;
