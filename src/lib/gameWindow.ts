import 'server-only';
// Game nights open 21:30 and close 16:00 the next day. The server refuses play outside the window.
// Testing: GAME_WINDOWS=off (or the older BREAKER_TIME_LIMIT=off) lets you play any time.
import { BreakerError } from '@/lib/breaker/service';
import { currentPlayer } from '@/lib/breaker/team';
import { formatTime, getActivity, getDay, istNow, weekMinutes, windowState } from './event';
import { getFlags, setFlags } from './flags';
import { withWindow } from './windowEdits';

/**
 * §11 dry run: on when an organiser switches it on (flags.dryRun) or DRY_RUN=on. Every game window is open and
 * everything written is is_test (Supabase stamps it in the database: 0022). DRY_RUN=on keeps the flag on, so the
 * database stamps rows too.
 */
export async function isDryRun(): Promise<boolean> {
  const flags = await getFlags();
  if (process.env.DRY_RUN === 'on' && !flags.dryRun) await setFlags({ dryRun: true });
  return process.env.DRY_RUN === 'on' || !!flags.dryRun;
}
export const windowsEnforced = async (): Promise<boolean> => !(await currentPlayer())?.testMode && !(await isDryRun()) && process.env.GAME_WINDOWS !== 'off' && process.env.BREAKER_TIME_LIMIT !== 'off';

/** §10 admin override for one game: 'open' | 'closed', else null (follow the window). */
export async function gameOverride(activityId: string): Promise<'open' | 'closed' | null> {
  if ((await currentPlayer())?.testMode) return null; // test mode ignores overrides too
  return (await getFlags()).gameOverride?.[activityId] ?? null;
}

/** Throws 403 when the game is not open: test mode passes, then an admin override, then the window (unless windows are off). */
export async function assertGameOpen(activityId: string): Promise<void> {
  if ((await currentPlayer())?.testMode) return; // organiser test mode: any game, any time (timers unchanged)
  const o = await gameOverride(activityId);
  if (o === 'open') return;
  if (o === 'closed') throw new BreakerError(403, 'closed', `${getActivity(activityId)?.name ?? 'This game'} is closed right now.`);
  if (!(await windowsEnforced())) return;
  const base = getActivity(activityId);
  if (!base) return;
  const a = withWindow(base, (await getFlags()).windows); // Admin → Games edits (e.g. the Hot Seat close)
  const w = windowState(a, weekMinutes(istNow()));
  if (w === 'before') throw new BreakerError(403, 'not_open', `${a.name} opens ${getDay(a.dayNumber)?.weekday ?? ''} at ${formatTime(a.start ?? '21:30')}.`);
  if (w === 'closed') throw new BreakerError(403, 'closed', `${a.name} has closed. See the results.`);
}
