-- Auth: Google SSO only. Domain lock is enforced here (sign-up trigger + every read policy),
-- in addition to the /auth/callback check in the app.

create function public.allowed_domain() returns text
language sql stable security definer set search_path = '' as $$
  select nullif(lower(allowed_email_domain), '') from public.app_settings
$$;

create function public.is_allowed_user() returns boolean
language sql stable set search_path = '' as $$
  select auth.uid() is not null
     and (public.allowed_domain() is null
          or lower(split_part(auth.jwt() ->> 'email', '@', 2)) = public.allowed_domain())
$$;

-- New auth user -> profile row (or link the pre-provisioned one with the same email).
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  dom text := public.allowed_domain();
  em text := lower(new.email);
begin
  if dom is not null and split_part(em, '@', 2) <> dom then
    raise exception 'Please use your DataBeat Google account' using errcode = '42501';
  end if;
  insert into public.profiles (email, user_id, display_name, avatar_id)
  values (
    em,
    new.id,
    left(coalesce(nullif(new.raw_user_meta_data ->> 'full_name', ''), nullif(new.raw_user_meta_data ->> 'name', ''), split_part(em, '@', 1)), 60),
    floor(random() * 48)::smallint
  )
  on conflict (email) do update set user_id = excluded.user_id;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- Row Level Security ----------

alter table public.app_settings enable row level security;   -- no policies: only definer functions read it
alter table public.event_days enable row level security;
alter table public.activities enable row level security;
alter table public.profiles enable row level security;
alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.scores enable row level security;
alter table public.attendance enable row level security;
alter table public.awards enable row level security;
alter table public.rank_snapshots enable row level security;

create policy "read: allowed users" on public.event_days for select to authenticated using (public.is_allowed_user());
create policy "read: allowed users" on public.activities for select to authenticated using (public.is_allowed_user());
create policy "read: allowed users" on public.profiles for select to authenticated using (public.is_allowed_user());
create policy "read: allowed users" on public.teams for select to authenticated using (public.is_allowed_user());
create policy "read: allowed users" on public.team_members for select to authenticated using (public.is_allowed_user());
create policy "read: allowed users" on public.scores for select to authenticated using (public.is_allowed_user());
create policy "read: allowed users" on public.attendance for select to authenticated using (public.is_allowed_user());
create policy "read: allowed users" on public.awards for select to authenticated using (public.is_allowed_user());
create policy "read: allowed users" on public.rank_snapshots for select to authenticated using (public.is_allowed_user());

create policy "profiles: update own" on public.profiles for update to authenticated
  using (user_id = auth.uid() and public.is_allowed_user())
  with check (user_id = auth.uid());

-- Privileges: the app is read-only except 4 profile columns. Scores/attendance are written by games with the service key.
revoke all on all tables in schema public from anon, authenticated;
grant select on all tables in schema public to authenticated;
revoke select on public.app_settings from authenticated;
grant update (display_name, department, avatar_id, onboarded) on public.profiles to authenticated;
