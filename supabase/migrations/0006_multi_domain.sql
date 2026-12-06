-- Allow several company domains: app_settings.allowed_email_domain is now a comma-separated list,
-- e.g. 'mediamint.com, databeat.com'. Empty = no lock (local testing only).

create function public.allowed_domains() returns text[]
language sql stable security definer set search_path = '' as $$
  select array(
    select lower(trim(d))
    from public.app_settings, unnest(string_to_array(allowed_email_domain, ',')) as d
    where trim(d) <> ''
  )
$$;

create or replace function public.is_allowed_user() returns boolean
language sql stable set search_path = '' as $$
  select auth.uid() is not null
     and (cardinality(public.allowed_domains()) = 0
          or lower(split_part(auth.jwt() ->> 'email', '@', 2)) = any (public.allowed_domains()))
$$;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  doms text[] := public.allowed_domains();
  em text := lower(new.email);
begin
  if cardinality(doms) > 0 and not (split_part(em, '@', 2) = any (doms)) then
    raise exception 'Please use your company Google account' using errcode = '42501';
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

revoke execute on function public.allowed_domains() from public, anon;
grant execute on function public.allowed_domains() to authenticated;
