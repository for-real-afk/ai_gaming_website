-- Agent Breaker treasure: run in the Supabase SQL editor (staging, then prod). Replace both <<PLACEHOLDER>> values
-- in the editor only. Never commit the real clue or key; this file stays with placeholders.
-- The guard is there so running it unedited fails instead of saving the placeholder.
do $$
declare
  v_clue text := '<<PLACEHOLDER_CLUE>>';
  v_key  text := '<<PLACEHOLDER_KEY>>';
begin
  if v_clue like '<<%' or v_key like '<<%' then
    raise exception 'Replace <<PLACEHOLDER_CLUE>> and <<PLACEHOLDER_KEY>> before running.';
  end if;
  insert into public.breaker_treasure (id, clue, key_code) values (true, v_clue, v_key)
  on conflict (id) do update set clue = excluded.clue, key_code = excluded.key_code;
end $$;

-- Check (shows only whether it is set, not the values):
select (clue not like 'PLACEHOLDER%' and key_code not like 'PLACEHOLDER%') as treasure_set from public.breaker_treasure;
