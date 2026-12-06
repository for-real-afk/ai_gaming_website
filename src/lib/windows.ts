// §2 Game windows: the ONE place for when each game and the daily challenge open and close. All times IST.
//
//   Mon 7 Dec                      daily challenge only
//   Tue 8 Dec 21:30 → Wed 16:00    Agent Breaker
//   Wed 9 Dec 21:30 → Thu 16:00    The Honeyhollow Heist
//   Thu 10 Dec 21:30 → Fri 16:00   Midnight at the Lab
//   Fri 11 Dec 21:30 → HOT_SEAT_CLOSES_AT   The Hot Seat
//   Daily challenge: Mon–Thu
//
// event.ts builds the activities from this; the server refuses play outside a window (gameWindow.ts) unless
// windows are switched off (GAME_WINDOWS=off) or dry run is on.

export interface GameWindow {
  /** Day 1 = Mon 7 Dec. */
  day: number;
  opens: string; // HH:MM
  closes: string; // HH:MM
  /** 1 = closes the next day. */
  closesNextDay: 0 | 1;
}

/** The Hot Seat closes the same night (IST, HH:MM). Awards are final only after this. Set HOT_SEAT_CLOSES_AT to change it. [TBC: confirm with Sarthak] */
export const HOT_SEAT_CLOSES_AT = process.env.HOT_SEAT_CLOSES_AT || '23:30';

export const GAME_WINDOWS: Readonly<Record<string, GameWindow>> = {
  'agent-breaker': { day: 2, opens: '21:30', closes: '16:00', closesNextDay: 1 },
  'honeyhollow-heist': { day: 3, opens: '21:30', closes: '16:00', closesNextDay: 1 },
  'escape-room': { day: 4, opens: '21:30', closes: '16:00', closesNextDay: 1 },
  'hot-seat': { day: 5, opens: '21:30', closes: HOT_SEAT_CLOSES_AT, closesNextDay: 0 },
};

/** Daily challenge days (Mon–Thu) and their unlock times (decided 6 Dec): Monday 20:05 after the kickoff, Tue–Thu 18:00. */
export const CHALLENGE_LIVE_AT: Readonly<Record<number, string>> = { 1: '20:05', 2: '18:00', 3: '18:00', 4: '18:00' };
/** Each day's challenge closes at this time the next day (decided 6 Dec). */
export const CHALLENGE_CLOSES_AT = '16:00';
export const CHALLENGE_THEMES: Readonly<Record<number, string>> = { 1: 'AI basics and safe use', 2: 'Prompting', 3: 'AI at work', 4: 'Spot the risk' };

/** Schedule and booth bookings live on the booking platform (set NEXT_PUBLIC_BOOKING_URL). */
export const BOOKING_URL = process.env.NEXT_PUBLIC_BOOKING_URL || '';
