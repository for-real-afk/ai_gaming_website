// Admin → Games: edited game and challenge windows (IST), stored in app_settings.flags.windows (0019; no new table).
// lib/windows.ts stays the default; an edit replaces one game's or one challenge day's times. Client-safe: the game
// cards and gates apply the same edits the server enforces.
import { CHALLENGE_CLOSES_AT, CHALLENGE_LIVE_AT, GAME_WINDOWS } from './windows';
import type { Activity } from './types';

export interface WindowEdit {
  opens: string; // HH:MM IST
  closes: string; // HH:MM IST
  /** 1 = closes the next day. */
  closesNextDay: 0 | 1;
}
/** Keyed by game activity id, or challenge-mon … challenge-thu. */
export type WindowEdits = Readonly<Record<string, WindowEdit>>;

export const CHALLENGE_KEYS = ['challenge-mon', 'challenge-tue', 'challenge-wed', 'challenge-thu'] as const;
export const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/** null = valid; else the reason. A same-day window must close after it opens. */
export function windowError(w: WindowEdit): string | null {
  if (!HHMM.test(w.opens) || !HHMM.test(w.closes)) return 'Use 24-hour HH:MM times.';
  if (!w.closesNextDay && mins(w.closes) <= mins(w.opens)) return 'A same-day window must close after it opens.';
  return null;
}

/** The built-in window for a game or challenge day (what an edit is compared with, and reset to). */
export function defaultWindow(key: string): WindowEdit | null {
  const g = GAME_WINDOWS[key];
  if (g) return { opens: g.opens, closes: g.closes, closesNextDay: g.closesNextDay };
  const day = (CHALLENGE_KEYS as readonly string[]).indexOf(key) + 1;
  return day ? { opens: CHALLENGE_LIVE_AT[day], closes: CHALLENGE_CLOSES_AT, closesNextDay: 1 } : null;
}

/** The activity with its edited window, if any (windowState / gameStatus then use the edit). */
export function withWindow(a: Activity, edits: WindowEdits | undefined): Activity {
  const w = edits?.[a.id];
  return w ? { ...a, start: w.opens, end: w.closes, endDayOffset: w.closesNextDay } : a;
}

/** Challenge day window as absolute week minutes (Mon 00:00 IST = 0). */
export function challengeWindow(day: number, edits: WindowEdits | undefined): { unlockAt: number; closeAt: number; opens: string; closes: string } {
  const w = edits?.[CHALLENGE_KEYS[day - 1]] ?? defaultWindow(CHALLENGE_KEYS[day - 1])!;
  const base = (day - 1) * 1440;
  return { unlockAt: base + mins(w.opens), closeAt: base + w.closesNextDay * 1440 + mins(w.closes), opens: w.opens, closes: w.closes };
}
