-- Board functions return participant_id = the player's email. The browser no longer calls them (it reads /api/boards,
-- which swaps emails for opaque ids), so only the server (service_role) may execute them. A signed-in user calling
-- the RPC directly through PostgREST would otherwise get every player's email. Run after 0022.
revoke execute on function public.overall_leaderboard(), public.team_leaderboard(), public.day_leaderboard(int),
  public.game_leaderboard(text), public.challenge_leaderboard(int), public.ledger_points()
  from public, anon, authenticated;
grant execute on function public.overall_leaderboard(), public.team_leaderboard(), public.day_leaderboard(int),
  public.game_leaderboard(text), public.challenge_leaderboard(int), public.ledger_points()
  to service_role;
