-- 0010 · AI Adventure chapter 3: Midnight at the Lab (the escape-room activity).
-- SOLO: one session per player (keyed by email) with server-side timers, an event log (own rows only), a one-submission lock,
-- and a finish RPC that writes the score and Key #3. Questions and answers stay in server code, never in the database.

update public.activities
set name = 'Midnight at the Lab',
    scoring_type = 'higher_is_better',
    unit = 'pts',
    participant_type = 'individual',
    description = 'AI Adventure, chapter 3. Eight haunted rooms, one AI question each. Escape PHANTOM before the clock runs out to win Key #3.'
where id = 'escape-room';

create table public.escape_sessions (
  id text primary key,
  player_email text not null unique references public.profiles (email) on delete cascade,
  started_at timestamptz not null,
  ended_at timestamptz,
  total_sec int not null check (total_sec > 0),
  room_sec int not null check (room_sec > 0),
  room smallint not null check (room between 1 and 8),
  room_started_at timestamptz not null,
  question_id text not null,
  status text not null default 'active' check (status in ('active', 'escaped', 'trapped')),
  penalty_sec int not null default 0 check (penalty_sec >= 0),
  wrong int not null default 0 check (wrong >= 0),
  hints_total int not null default 0 check (hints_total >= 0),
  hints_this_room smallint not null default 0 check (hints_this_room between 0 and 2),
  rooms_cleared smallint not null default 0 check (rooms_cleared between 0 and 8),
  seen text[] not null default '{}',
  score int,
  driver_user_id uuid, -- later phase (Driver mode); unused while any teammate may submit
  -- one-submission lock (service role only; never exposed)
  lock_by text,
  lock_key text,
  lock_until timestamptz,
  last_done_by text,
  last_done_key text,
  last_done_at timestamptz
);

create table public.escape_events (
  id bigint generated always as identity primary key,
  session_id text not null references public.escape_sessions (id) on delete cascade,
  at timestamptz not null,
  type text not null check (type in ('start', 'answer', 'hint', 'room_timeout', 'room_cleared', 'end')),
  room smallint not null check (room between 1 and 8),
  by_name text,
  payload jsonb not null default '{}'
);
create index escape_events_session on public.escape_events (session_id, at);

alter table public.escape_sessions enable row level security;
alter table public.escape_events enable row level security;

-- Players read only their own session and events. All writes go through server routes (service role).
create policy "read: own rows" on public.escape_sessions for select to authenticated using (
  public.is_allowed_user() and player_email = lower(auth.jwt() ->> 'email')
);
create policy "read: own rows" on public.escape_events for select to authenticated using (
  public.is_allowed_user() and exists (
    select 1 from public.escape_sessions s
    where s.id = escape_events.session_id and s.player_email = lower(auth.jwt() ->> 'email')
  )
);

revoke all on public.escape_sessions, public.escape_events from anon, authenticated;
-- Column grant: the lock columns stay hidden even from the player.
grant select (id, player_email, started_at, ended_at, total_sec, room_sec, room, room_started_at, question_id, status, penalty_sec, wrong,
  hints_total, hints_this_room, rooms_cleared, score) on public.escape_sessions to authenticated;
grant select on public.escape_events to authenticated;

-- ---------- Service-role helpers ----------

-- One submission in flight per session; the same answer just finished within the debounce window also reports busy.
create function public.escape_lock(p_session_id text, p_by text, p_key text, p_now timestamptz, p_ttl_ms int, p_debounce_ms int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  s public.escape_sessions%rowtype;
begin
  select * into s from public.escape_sessions where id = p_session_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'by', '', 'same', false);
  end if;
  if s.lock_until is not null and s.lock_until > p_now then
    return jsonb_build_object('ok', false, 'by', s.lock_by, 'same', s.lock_key = p_key);
  end if;
  if s.last_done_key = p_key and s.last_done_at > p_now - make_interval(secs => p_debounce_ms / 1000.0) then
    return jsonb_build_object('ok', false, 'by', s.last_done_by, 'same', true);
  end if;
  update public.escape_sessions
  set lock_by = p_by, lock_key = p_key, lock_until = p_now + make_interval(secs => p_ttl_ms / 1000.0)
  where id = p_session_id;
  return jsonb_build_object('ok', true);
end $$;

create function public.escape_unlock(p_session_id text, p_key text, p_now timestamptz) returns void
language sql security definer set search_path = '' as $$
  update public.escape_sessions
  set last_done_by = lock_by, last_done_key = p_key, last_done_at = p_now, lock_by = null, lock_key = null, lock_until = null
  where id = p_session_id;
$$;

-- Score for the escape-room activity, plus Key #3 on escape.
create function public.escape_finish(p_player_email text, p_score int, p_escaped boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.scores set score = p_score where activity_id = 'escape-room' and player_email = p_player_email;
  if not found then
    insert into public.scores (activity_id, player_email, score) values ('escape-room', p_player_email, p_score);
  end if;
  if p_escaped then
    insert into public.adventure_keys_people (player_email, key_number) values (p_player_email, 3) on conflict do nothing;
  end if;
end $$;

revoke execute on function public.escape_lock(text, text, text, timestamptz, int, int), public.escape_unlock(text, text, timestamptz),
  public.escape_finish(text, int, boolean) from public, anon, authenticated;
grant execute on function public.escape_lock(text, text, text, timestamptz, int, int), public.escape_unlock(text, text, timestamptz),
  public.escape_finish(text, int, boolean) to service_role;

-- Team sync and the venue screen.
alter publication supabase_realtime add table public.escape_sessions;
