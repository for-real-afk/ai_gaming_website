-- Agent Breaker: multiple-choice "moves", forfeit, streak/crit logging.
-- Question options are stored in canonical order with correct_index; the server shuffles per team.
-- Option text and correct_index stay service-role only (breaker_questions has no read policy).

alter table public.breaker_questions
  add column options text[] not null default '{}',
  add column correct_index smallint not null default 0 check (correct_index between 0 and 3),
  add column badge text not null default 'AI WEEK'
    check (badge in ('PROMPT', 'AGENT', 'DATA', 'SECURITY', 'AI WEEK', 'COMPANY'));

alter table public.breaker_sessions drop constraint breaker_sessions_status_check;
alter table public.breaker_sessions add constraint breaker_sessions_status_check
  check (status in ('active', 'broken', 'timeout', 'forfeit'));

alter table public.breaker_turns drop constraint breaker_turns_type_check;
alter table public.breaker_turns add constraint breaker_turns_type_check
  check (type in ('start', 'answer', 'break', 'hint', 'flee'));
alter table public.breaker_turns
  add column pick smallint,
  add column correct_pos smallint,
  add column crit boolean not null default false;

-- Options/badges for the 40 seeded questions come from scripts/gen-seed.ts (re-run it and apply supabase/seed.sql,
-- or run the generated breaker_questions upsert on its own).
