-- 0012 · Official AI Week plan, part 1: new enum values.
-- Run this on its own and let it commit BEFORE 0013 (Postgres cannot use a new enum value in the transaction that adds it).

alter type public.activity_kind add value if not exists 'kickoff';
alter type public.activity_kind add value if not exists 'learning';
alter type public.activity_kind add value if not exists 'briefing';
alter type public.activity_kind add value if not exists 'bazaar';
alter type public.activity_kind add value if not exists 'helpdesk';
alter type public.activity_kind add value if not exists 'floorwalk';
alter type public.activity_kind add value if not exists 'challenge';

alter type public.company add value if not exists 'tk';
