-- Players read only their own rows. The browser no longer talks to Supabase at all (pages read through the app's API,
-- which uses the service role and never returns other people's emails), so the old "any signed-in user reads
-- everything" policies only widened what a stolen session could scrape: every email, team join codes, award winners.
-- Own-row reads stay for the few user-scoped server reads (profiles.onboarded, my_profile). Onboarding team lists
-- and joins go through security definer RPCs. Run after 0023.

drop policy if exists "read: allowed users" on public.profiles;
create policy "read: own profile" on public.profiles for select to authenticated using (user_id = auth.uid());

do $$
declare t text;
begin
  -- email column per table: a player sees only rows with their own (JWT) email.
  foreach t in array array['scores', 'breaker_sessions', 'heist_progress', 'adventure_keys_people', 'attendance', 'rank_snapshots']
  loop
    execute format('drop policy if exists "read: allowed users" on public.%I', t);
    execute format('create policy "read: own rows" on public.%I for select to authenticated using (public.is_allowed_user() and player_email = lower(auth.jwt() ->> %L))', t, 'email');
  end loop;
end $$;

drop policy if exists "read: allowed users" on public.team_members;
create policy "read: own rows" on public.team_members for select to authenticated
  using (public.is_allowed_user() and member_email = lower(auth.jwt() ->> 'email'));

-- No direct reads: teams carry join codes, awards carry winner emails. The server reads both with the service role.
drop policy if exists "read: allowed users" on public.teams;
drop policy if exists "read: allowed users" on public.awards;
