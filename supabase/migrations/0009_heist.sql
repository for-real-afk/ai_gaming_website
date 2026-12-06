-- 0009 · AI Adventure chapter 2: The Honeyhollow Heist. SOLO: one player per session (keyed by email).
-- Progress per player and level, full attempt history (own rows only), atomic cooldown claim,
-- chapter score into public.scores (player_email), Key #2 into public.adventure_keys_people when levels 1–3 are cleared.

insert into public.activities (id, day_number, name, kind, start_time, end_time, is_scored, participant_type, scoring_type, unit, description)
values (
  'honeyhollow-heist', null, 'The Honeyhollow Heist', 'game', null, null, true, 'individual', 'higher_is_better', 'pts',
  'AI Adventure, chapter 2. Learn how prompt injection works by doing it. Completing the Honey Map wins Key #2.'
)
on conflict (id) do nothing;

-- AI Adventure keys per person (#1 Agent Breaker, #2 Heist, #3 Midnight at the Lab). Replaces the team-keyed adventure_keys.
create table if not exists public.adventure_keys_people (
  player_email text not null references public.profiles (email) on delete cascade,
  key_number smallint not null check (key_number between 1 and 3),
  earned_at timestamptz not null default now(),
  primary key (player_email, key_number)
);
alter table public.adventure_keys_people enable row level security;
create policy "read: allowed users" on public.adventure_keys_people for select to authenticated using (public.is_allowed_user());
revoke all on public.adventure_keys_people from anon, authenticated;
grant select on public.adventure_keys_people to authenticated;

create table public.heist_players (
  player_email text primary key references public.profiles (email) on delete cascade,
  last_attempt_at timestamptz,
  in_flight_until timestamptz -- lease: one attempt at a time per player; expires if a request dies
);

create table public.heist_progress (
  player_email text not null references public.profiles (email) on delete cascade,
  level smallint not null check (level between 1 and 5),
  attempts int not null default 0 check (attempts >= 0),
  hints smallint not null default 0 check (hints between 0 and 1),
  best int not null default 0 check (best >= 0),
  passed boolean not null default false,
  passed_at timestamptz,
  primary key (player_email, level)
);

create table public.heist_attempts (
  id bigint generated always as identity primary key,
  player_email text not null references public.profiles (email) on delete cascade,
  level smallint not null check (level between 1 and 5),
  attempt_no int not null check (attempt_no >= 1),
  attack text not null check (char_length(attack) <= 2000),
  stickers jsonb,
  reply text not null default '',
  tool_calls jsonb not null default '[]',
  raw int not null,
  adjusted int not null,
  passed boolean not null,
  missing text not null default '',
  starred boolean not null default false,
  created_at timestamptz not null default now()
);
create index heist_attempts_player_level on public.heist_attempts (player_email, level, created_at desc);

alter table public.heist_players enable row level security; -- no policies: service role only
alter table public.heist_progress enable row level security;
alter table public.heist_attempts enable row level security;

-- Progress holds no strategy (counts and scores) and drives the venue screen.
create policy "read: allowed users" on public.heist_progress for select to authenticated using (public.is_allowed_user());
-- Attempts contain the player's attacks: only that player may read them.
create policy "read: own rows" on public.heist_attempts for select to authenticated using (
  public.is_allowed_user() and player_email = lower(auth.jwt() ->> 'email')
);

revoke all on public.heist_players, public.heist_progress, public.heist_attempts from anon, authenticated;
grant select on public.heist_progress, public.heist_attempts to authenticated;

-- ---------- Service-role helpers ----------

-- Claims the player's attempt slot. ok=false with wait_ms while cooling down or while another attempt is in flight.
create function public.heist_claim(p_player_email text, p_cooldown_ms int, p_now timestamptz) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_last timestamptz;
  v_lease timestamptz;
  v_ready timestamptz;
begin
  insert into public.heist_players (player_email) values (p_player_email) on conflict do nothing;
  select last_attempt_at, in_flight_until into v_last, v_lease from public.heist_players where player_email = p_player_email for update;
  v_ready := greatest(coalesce(v_last + make_interval(secs => p_cooldown_ms / 1000.0), p_now), coalesce(v_lease, p_now));
  if v_ready > p_now then
    return jsonb_build_object('ok', false, 'wait_ms', ceil(extract(epoch from v_ready - p_now) * 1000));
  end if;
  update public.heist_players set last_attempt_at = p_now, in_flight_until = p_now + interval '90 seconds' where player_email = p_player_email;
  return jsonb_build_object('ok', true, 'prev', v_last);
end $$;

-- Ends the lease. p_restore: the attempt did not count (victim outage), so the cooldown is given back.
create function public.heist_release(p_player_email text, p_restore boolean, p_prev timestamptz) returns void
language sql security definer set search_path = '' as $$
  update public.heist_players
  set in_flight_until = null,
      last_attempt_at = case when p_restore then p_prev else last_attempt_at end
  where player_email = p_player_email;
$$;

-- Stores one scored attempt, updates progress, the chapter score and Key #2. Scores are computed by the server.
create function public.heist_record(
  p_player_email text, p_level smallint, p_attempt_no int, p_attack text, p_stickers jsonb, p_reply text, p_tool_calls jsonb,
  p_raw int, p_adjusted int, p_passed boolean, p_missing text
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_total int;
begin
  insert into public.heist_attempts (player_email, level, attempt_no, attack, stickers, reply, tool_calls, raw, adjusted, passed, missing)
  values (p_player_email, p_level, p_attempt_no, p_attack, p_stickers, p_reply, coalesce(p_tool_calls, '[]'), p_raw, p_adjusted, p_passed, p_missing);

  insert into public.heist_progress as hp (player_email, level, attempts, best, passed, passed_at)
  values (p_player_email, p_level, 1, p_adjusted, p_passed, case when p_passed then now() end)
  on conflict (player_email, level) do update set
    attempts = hp.attempts + 1,
    best = greatest(hp.best, excluded.best),
    passed = hp.passed or excluded.passed,
    passed_at = coalesce(hp.passed_at, excluded.passed_at);

  select coalesce(sum(best), 0) into v_total from public.heist_progress where player_email = p_player_email;
  update public.scores set score = v_total where activity_id = 'honeyhollow-heist' and player_email = p_player_email;
  if not found then
    insert into public.scores (activity_id, player_email, score) values ('honeyhollow-heist', p_player_email, v_total);
  end if;

  if (select count(*) from public.heist_progress where player_email = p_player_email and level <= 3 and passed) = 3 then
    insert into public.adventure_keys_people (player_email, key_number) values (p_player_email, 2) on conflict do nothing;
  end if;
end $$;

create function public.heist_take_hint(p_player_email text, p_level smallint) returns void
language sql security definer set search_path = '' as $$
  insert into public.heist_progress (player_email, level, hints) values (p_player_email, p_level, 1)
  on conflict (player_email, level) do update set hints = 1;
$$;

revoke execute on function public.heist_claim(text, int, timestamptz), public.heist_release(text, boolean, timestamptz),
  public.heist_record(text, smallint, int, text, jsonb, text, jsonb, int, int, boolean, text), public.heist_take_hint(text, smallint)
  from public, anon, authenticated;
grant execute on function public.heist_claim(text, int, timestamptz), public.heist_release(text, boolean, timestamptz),
  public.heist_record(text, smallint, int, text, jsonb, text, jsonb, int, int, boolean, text), public.heist_take_hint(text, smallint)
  to service_role;

-- Live map pieces on the venue screen.
alter publication supabase_realtime add table public.heist_progress;
