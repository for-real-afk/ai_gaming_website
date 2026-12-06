-- 0011 · AI Adventure goes solo (Game Champions are individuals).
-- Agent Breaker sessions are re-keyed from team to player (email); its score and Key #1 are written per person.
-- Run AFTER 0008, 0009 (creates adventure_keys_people) and 0010.
-- WARNING: clears existing Agent Breaker sessions/turns and team scores. They are pre-event test data only.

delete from public.breaker_sessions;                                         -- cascades breaker_turns
delete from public.scores where activity_id = 'agent-breaker' and team_id is not null;

drop policy if exists "read: own team" on public.breaker_turns;
alter table public.breaker_sessions drop column team_id;                    -- drops its unique/fk constraints too
alter table public.breaker_sessions
  add column player_email text not null unique references public.profiles (email) on delete cascade;

-- Turns contain the player's strategy: only that player may read them. (Sessions stay readable for the venue screen.)
create policy "read: own rows" on public.breaker_turns for select to authenticated using (
  public.is_allowed_user() and exists (
    select 1 from public.breaker_sessions s
    where s.id = breaker_turns.session_id and s.player_email = lower(auth.jwt() ->> 'email')
  )
);

-- Score and reset RPCs now take the player. (Parameter names change, so drop and recreate.)
drop function if exists public.breaker_record_score(text, numeric, text);
drop function if exists public.breaker_reset_team(text, text, smallint);

create function public.breaker_record_score(p_player_email text, p_score numeric, p_activity_id text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.scores set score = p_score where activity_id = p_activity_id and player_email = p_player_email;
  if not found then
    insert into public.scores (activity_id, player_email, score) values (p_activity_id, p_player_email, p_score);
  end if;
end $$;

create function public.breaker_reset_player(p_player_email text, p_activity_id text, p_key_number smallint) returns void
language sql security definer set search_path = '' as $$
  delete from public.breaker_sessions where player_email = p_player_email;
  delete from public.scores where activity_id = p_activity_id and player_email = p_player_email;
  delete from public.adventure_keys_people where player_email = p_player_email and key_number = p_key_number;
$$;

revoke execute on function public.breaker_record_score(text, numeric, text), public.breaker_reset_player(text, text, smallint)
  from public, anon, authenticated;
grant execute on function public.breaker_record_score(text, numeric, text), public.breaker_reset_player(text, text, smallint)
  to service_role;

-- The three games are individual activities now.
update public.activities set participant_type = 'individual' where id in ('agent-breaker', 'honeyhollow-heist', 'escape-room');

-- The team-keyed adventure_keys table is retired (adventure_keys_people replaces it). Kept, unused, so nothing breaks if read.
