-- 0016 · AI Week allowlist (HRMS export + people added by hand) and email + password auth.
--
-- Only people on public.people can get an account. The app's /api/auth/register creates users with the service
-- role (email already confirmed); this trigger is the backstop for any other path (e.g. a direct signUp call).
-- Dashboard settings to change by hand (not SQL):
--   Authentication → Providers → Google: OFF
--   Authentication → Providers → Email: ON, "Confirm email" OFF
--   Authentication → Sign In / Up → "Allow new users to sign up": OFF (the app registers people with the service role)

create table public.people (
  email text primary key check (email = lower(btrim(email)) and email like '%_@_%._%'),
  name text not null check (char_length(name) between 1 and 120),
  employee_id text,
  designation text,
  role_level text check (role_level in ('ic', 'lead', 'manager', 'director', 'vp')),
  role_inferred boolean not null default false,  -- role_level came from the designation keyword map
  manager_email text,
  director_email text,
  vp_email text,
  vp_name text,
  company text,
  department text,
  source text not null default 'import' check (source in ('import', 'manual', 'dev')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index people_vp on public.people (vp_email);
alter table public.people enable row level security; -- service role only

-- Sign-up backstop: allowlisted emails only. Display name comes from the allowlist.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  em text := lower(btrim(new.email));
  person_name text;
begin
  select name into person_name from public.people where email = em;
  if not found then
    raise exception 'This email is not on the AI Week list' using errcode = '42501';
  end if;
  insert into public.profiles (email, user_id, display_name, avatar_id)
  values (em, new.id, left(person_name, 60), floor(random() * 48)::smallint)
  on conflict (email) do update set user_id = excluded.user_id;
  return new;
end $$;
