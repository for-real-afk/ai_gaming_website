-- 0017 · QR booth scans (§6): solutions (booths) and adoption scans by leads/managers/directors/VPs.
--  * Service role only: the app's server reads and writes both tables (the scan page needs no login). RLS on, no policies.
--  * One scan per person per solution (unique). A repeat scan updates choice/comment and earns nothing.
--  * VP points are NOT stored: the VP board resolves each scanner's VP from public.people when it is read, so points
--    earned while someone is unmapped attach to their VP once the HRMS mapping is fixed (§4).
--  * is_test: written in dry-run mode; "Reset for go-live" deletes those rows (§11).
-- Run AFTER 0016.

create table if not exists public.solutions (
  id text primary key check (id ~ '^[a-z0-9][a-z0-9-]{0,39}$'),
  name text not null check (char_length(name) between 1 and 80),
  description text not null default '' check (char_length(description) <= 280),
  team text not null default '',
  owner_vp_email text check (owner_vp_email = lower(owner_vp_email)),
  booth_day smallint check (booth_day between 1 and 5),
  active boolean not null default true,
  qr_token text not null unique check (char_length(qr_token) >= 24),
  pre_event boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.booth_scans (
  solution_id text not null references public.solutions (id) on delete cascade,
  scanner_email text not null check (scanner_email = lower(scanner_email)),
  choice text not null check (choice in ('adopt', 'adopt_changes', 'no')),
  comment text not null default '' check (char_length(comment) <= 200),
  vp_email_at_scan text,
  created_key text not null,
  is_test boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (solution_id, scanner_email)
);
create index if not exists booth_scans_scanner on public.booth_scans (scanner_email);

alter table public.solutions enable row level security;
alter table public.booth_scans enable row level security;
revoke all on public.solutions, public.booth_scans from anon, authenticated;
grant select, insert, update, delete on public.solutions, public.booth_scans to service_role;
