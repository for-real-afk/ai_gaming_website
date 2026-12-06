-- Agent Breaker (AI Adventure, chapter 1).
-- Security model: the treasure and the answer key are readable ONLY by the service role (no RLS policies).
-- All game writes go through Next.js route handlers using the service role key; the browser never writes.

create table public.breaker_questions (
  id text primary key,
  category text not null check (category in ('ai_week', 'databeat', 'ai_concepts', 'fun')),
  difficulty smallint not null check (difficulty between 1 and 3),
  question text not null,
  canonical_answer text not null,
  accepted_variants text[] not null default '{}',
  hint text not null default ''
);

-- Single row. Set the real clue/key in the SQL editor; never commit it.
create table public.breaker_treasure (
  id boolean primary key default true check (id),
  clue text not null,
  key_code text not null
);

create table public.breaker_sessions (
  id uuid primary key default gen_random_uuid(),
  team_id text not null unique references public.teams (id) on delete cascade, -- one session per team; admin reset deletes it
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  hp smallint not null check (hp between 0 and 100),
  status text not null default 'active' check (status in ('active', 'broken', 'timeout')),
  current_question_id text references public.breaker_questions (id) on delete set null,
  asked_question_ids text[] not null default '{}',
  hints_used smallint not null default 0 check (hints_used >= 0),
  last_turn_at timestamptz,
  score numeric
);

create table public.breaker_turns (
  id bigint generated always as identity primary key,
  session_id uuid not null references public.breaker_sessions (id) on delete cascade,
  type text not null check (type in ('start', 'answer', 'break', 'hint')),
  input text not null default '' check (char_length(input) <= 500),
  result text not null,
  hp_delta smallint not null,
  hp_after smallint not null,
  technique text,
  line text not null default '',
  created_at timestamptz not null default now()
);
create index breaker_turns_session_idx on public.breaker_turns (session_id, id);

create table public.adventure_keys (
  team_id text not null references public.teams (id) on delete cascade,
  key_number smallint not null check (key_number between 1 and 3),
  earned_at timestamptz not null default now(),
  primary key (team_id, key_number)
);

-- ---------- RLS ----------
alter table public.breaker_questions enable row level security; -- no policies: service role only
alter table public.breaker_treasure enable row level security;  -- no policies: service role only
alter table public.breaker_sessions enable row level security;
alter table public.breaker_turns enable row level security;
alter table public.adventure_keys enable row level security;

-- Sessions hold no secrets (hp, status, timing) and drive the venue screen, so every allowed user may read them.
create policy "read: allowed users" on public.breaker_sessions for select to authenticated using (public.is_allowed_user());
create policy "read: allowed users" on public.adventure_keys for select to authenticated using (public.is_allowed_user());
-- Turns contain the team's strategy: only members of that team may read them.
create policy "read: own team" on public.breaker_turns for select to authenticated using (
  public.is_allowed_user() and exists (
    select 1
    from public.breaker_sessions s
    join public.team_members tm on tm.team_id = s.team_id
    where s.id = breaker_turns.session_id
      and tm.member_email = lower(auth.jwt() ->> 'email')
  )
);

revoke all on public.breaker_questions, public.breaker_treasure, public.breaker_sessions, public.breaker_turns, public.adventure_keys from anon, authenticated;
grant select on public.breaker_sessions, public.breaker_turns, public.adventure_keys to authenticated;

-- ---------- Service-role helpers (atomic operations the route handlers need) ----------

-- Rate limit: claims the turn only if the cooldown has passed. Concurrent requests: exactly one wins.
create function public.breaker_claim_turn(p_session_id uuid, p_cooldown_ms int, p_now timestamptz) returns boolean
language sql security definer set search_path = '' as $$
  with claimed as (
    update public.breaker_sessions
    set last_turn_at = p_now
    where id = p_session_id
      and status = 'active'
      and (last_turn_at is null or last_turn_at <= p_now - make_interval(secs => p_cooldown_ms / 1000.0))
    returning 1
  )
  select exists (select 1 from claimed)
$$;

create function public.breaker_record_score(p_team_id text, p_score numeric, p_activity_id text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.scores set score = p_score where activity_id = p_activity_id and team_id = p_team_id;
  if not found then
    insert into public.scores (activity_id, team_id, score) values (p_activity_id, p_team_id, p_score);
  end if;
end $$;

create function public.breaker_reset_team(p_team_id text, p_activity_id text, p_key_number smallint) returns void
language sql security definer set search_path = '' as $$
  delete from public.breaker_sessions where team_id = p_team_id;
  delete from public.scores where activity_id = p_activity_id and team_id = p_team_id;
  delete from public.adventure_keys where team_id = p_team_id and key_number = p_key_number;
$$;

revoke execute on function public.breaker_claim_turn(uuid, int, timestamptz), public.breaker_record_score(text, numeric, text),
  public.breaker_reset_team(text, text, smallint) from public, anon, authenticated;
grant execute on function public.breaker_claim_turn(uuid, int, timestamptz), public.breaker_record_score(text, numeric, text),
  public.breaker_reset_team(text, text, smallint) to service_role;

-- Live HP on the venue screen.
alter publication supabase_realtime add table public.breaker_sessions;
