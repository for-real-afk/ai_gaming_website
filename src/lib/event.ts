import type { Activity, ActivityKind, Audience, EventDay, Part, ScoreUnit, TeamType } from './types';
import { CHALLENGE_CLOSES_AT, CHALLENGE_LIVE_AT, CHALLENGE_THEMES, GAME_WINDOWS, HOT_SEAT_CLOSES_AT } from './windows';

export { CHALLENGE_CLOSES_AT, CHALLENGE_LIVE_AT, CHALLENGE_THEMES, HOT_SEAT_CLOSES_AT };

// Source of truth: "MediaMint AI Week at a glance: 7 to 11 December 2026". All times IST.
// [BRACKETED] values are still to be confirmed by the organisers; search for "TBC" to find them.

/** Event identity, in one place. */
export const SITE = {
  name: 'AI Week',
  /** "A MediaMint · DataBeat · Taktical initiative" */
  partners: [
    { short: 'MM', full: 'MediaMint' },
    { short: 'DB', full: 'DataBeat' },
    { short: 'TK', full: 'Taktical' },
  ],
  subtitle: 'A MediaMint · DataBeat · Taktical initiative',
  dates: '7–11 December 2026',
  tagline: 'See real AI builds, learn to use AI safely, play for points, and tell us which builds you want to adopt.',
  contact: 'Questions? Contact Sarthak or the Business Excellence team.',
} as const;

export const PARTS: readonly { id: Part; label: string; blurb: string }[] = [
  { id: 'see', label: 'See', blurb: 'The AI Bazaar' },
  { id: 'learn', label: 'Learn', blurb: 'AI basics and The Briefing Room' },
  { id: 'play', label: 'Play', blurb: 'The daily challenge and game nights' },
  { id: 'adopt', label: 'Adopt', blurb: 'AI Help Desk and the floor walk' },
];
export const PART_LABEL: Record<Part, string> = { see: 'See', learn: 'Learn', play: 'Play', adopt: 'Adopt' };

export const AUDIENCE_LABEL: Record<Audience, string> = {
  everyone: 'Everyone',
  leads_inperson: 'Leads and managers in person, everyone online',
  invite: 'By invite',
  managers: 'Managers and above',
  bookable: 'Book a slot',
};

export const DAYS: readonly EventDay[] = [
  { number: 1, weekday: 'Mon', date: '2026-12-07', theme: 'Kickoff', blurb: 'Live from your desk: what AI Week is, how points work, and a live agent demo. Then the first daily challenge goes live.' },
  { number: 2, weekday: 'Tue', date: '2026-12-08', theme: 'The Bazaar opens', blurb: 'AI basics, the first AI Bazaar evening, the MIA origins briefing, and game night one: Agent Breaker.' },
  { number: 3, weekday: 'Wed', date: '2026-12-09', theme: 'Business 101', blurb: 'Six new Bazaar booths, the Business 101 briefing, and game night two: The Honeyhollow Heist.' },
  { number: 4, weekday: 'Thu', date: '2026-12-10', theme: 'Implementation', blurb: 'The last Bazaar evening, two real MIA client projects, and game night three: Midnight at the Lab.' },
  { number: 5, weekday: 'Fri', date: '2026-12-11', theme: 'Awards', blurb: 'Midnight at the Lab closes at 16:00. Game night four, The Hot Seat, opens at 21:30; the winners are announced after it closes.' },
];

type ItemDef = Pick<Activity, 'id' | 'dayNumber' | 'name' | 'kind' | 'description'> & Partial<Omit<Activity, 'id' | 'dayNumber' | 'name' | 'kind' | 'description'>>;

const item = (a: ItemDef): Activity => ({
  start: null,
  end: null,
  endDayOffset: 0,
  allDay: false,
  part: null,
  audience: 'everyone',
  note: '',
  floor: null,
  isScored: false,
  participantType: 'individual',
  scoringType: 'higher_is_better',
  unit: 'pts',
  ...a,
});

const WEEKDAYS = ['mon', 'tue', 'wed', 'thu'] as const;

/** Game night per day number (from windows.ts). */
export const GAME_NIGHTS: Readonly<Record<string, number>> = Object.fromEntries(Object.entries(GAME_WINDOWS).map(([id, w]) => [id, w.day]));
const gameNight = (id: string, name: string, description: string): Activity => {
  const w = GAME_WINDOWS[id];
  return item({
    id,
    dayNumber: w.day,
    name,
    kind: 'game',
    start: w.opens,
    end: w.closes,
    endDayOffset: w.closesNextDay,
    part: 'play',
    isScored: true,
    note: `Play solo, from your desk. Opens ${w.opens}, closes ${w.closes}${w.closesNextDay ? ' the next day' : ''}.`,
    description,
  });
};

// §1 pure gaming site: only the game windows and the daily challenge (schedule and booths live on the booking platform).
export const ACTIVITIES: readonly Activity[] = [
  ...WEEKDAYS.map((w, i) =>
    item({
      id: `challenge-${w}`,
      dayNumber: i + 1,
      name: `Daily AI challenge #${i + 1}`,
      kind: 'challenge',
      start: CHALLENGE_LIVE_AT[i + 1],
      end: CHALLENGE_CLOSES_AT,
      endDayOffset: 1,
      part: 'play',
      note: `${CHALLENGE_THEMES[i + 1]} · 5 questions · ~3 min · solo`,
      description: 'A new surprise each day: 5 quick questions, 30 seconds each. Every finished challenge counts.',
    }),
  ),
  gameNight('agent-breaker', 'Agent Breaker', 'AI Adventure, chapter 1. Learn by doing: answer AI questions fast to wear down the Treasure Guardian. Breaking it wins Key #1.'),
  gameNight('honeyhollow-heist', 'The Honeyhollow Heist', 'AI Adventure, chapter 2. Learn how prompt injection works by doing it: plant hidden instructions so Honeyhollow’s AI helpers send the honey your way. Completing the Honey Map wins Key #2.'),
  gameNight('escape-room', 'Midnight at the Lab', 'AI Adventure, chapter 3. Eight haunted rooms, one AI concept each. Work your way out before PHANTOM’s clock runs out to win Key #3.'),
  gameNight('hot-seat', 'The Hot Seat: AI Edition', 'Twelve AI questions, one seat, and Dr. Token asking. Climb the ladder, use your four lifelines well, and know when to walk away.'),
];

export const KIND_LABEL: Record<ActivityKind, string> = {
  kickoff: 'Kickoff',
  learning: 'Learning',
  briefing: 'Briefing Room',
  bazaar: 'AI Bazaar',
  helpdesk: 'Help Desk',
  floorwalk: 'Floor walk',
  challenge: 'Daily challenge',
  game: 'Game night',
  ceremony: 'Awards',
};

export const TEAM_TYPE_LABEL: Record<TeamType, string> = {
  build_lab: 'Build lab',
  trivia: 'Trivia',
  escape_room: 'Escape room',
  other: 'Team',
};

export const toMinutes = (hhmm: string): number => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

export function formatMinutes(total: number): string {
  const h = Math.floor(total / 60);
  const m = total % 60;
  const h12 = ((h + 11) % 12) + 1;
  return `${h12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'pm' : 'am'}`;
}

export const formatTime = (hhmm: string): string => formatMinutes(toMinutes(hhmm));

export function formatDate(
  iso: string,
  opts: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long' },
): string {
  return new Intl.DateTimeFormat('en-GB', { ...opts, timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));
}

export function formatScore(unit: ScoreUnit, value: number): string {
  if (unit === 'time') return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, '0')}`;
  return `${value} ${unit}`;
}

/** "21:30 – 16:00 (next day)", "All day", "Time TBC". */
export function formatWindow(a: Activity): string {
  if (a.allDay) return 'All day';
  if (!a.start) return 'Time TBC';
  if (!a.end) return formatTime(a.start);
  return `${formatTime(a.start)} – ${formatTime(a.end)}${a.endDayOffset ? ' (next day)' : ''}`;
}

/* ---------------- absolute time: minutes since Monday 00:00 IST ---------------- */

const DAY_MIN = 1440;
const DAY_MS = 86_400_000;
const daysBetween = (fromIso: string, toIso: string) => Math.round((Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) / DAY_MS);

export interface IstNow {
  date: string; // YYYY-MM-DD
  minutes: number; // minutes since midnight, IST
}

/** Minutes since the week starts (Mon 00:00 IST). Negative before the week, > 5×1440 after it. */
export const weekMinutes = (now: IstNow): number => daysBetween(DAYS[0].date, now.date) * DAY_MIN + now.minutes;

/** Absolute start; TBC items sit at the end of their day (never "live", "done" once the day is over). */
export function absStart(a: Activity): number {
  if (a.dayNumber === null) return Infinity;
  const base = (a.dayNumber - 1) * DAY_MIN;
  if (a.allDay) return base;
  return a.start ? base + toMinutes(a.start) : base + DAY_MIN - 1;
}

export function absEnd(a: Activity): number {
  if (a.dayNumber === null) return Infinity;
  const base = (a.dayNumber - 1) * DAY_MIN;
  if (a.allDay || !a.start) return base + DAY_MIN;
  if (!a.end) return absStart(a) + 60;
  return base + a.endDayOffset * DAY_MIN + toMinutes(a.end);
}

/** Game window state for a game night (open 21:30 → 16:00 next day). */
export type WindowState = 'before' | 'open' | 'closed';
export function windowState(a: Activity, at: number): WindowState {
  if (at < absStart(a)) return 'before';
  return at < absEnd(a) ? 'open' : 'closed';
}

/** §1 game state for cards: Locked "Opens Tue 21:30" · Open "Closes Wed 16:00" · Closed "See results". */
export interface GameStatus {
  state: 'locked' | 'open' | 'closed';
  text: string;
  /** Absolute minute the countdown runs to (unlock when locked, close when open). */
  target: number | null;
}
export function gameStatus(a: Activity, at: number): GameStatus {
  const w = windowState(a, at);
  if (w === 'before') return { state: 'locked', text: `Opens ${getDay(a.dayNumber)?.weekday ?? ''} ${a.start ?? ''}`.trim(), target: absStart(a) };
  if (w === 'open') return { state: 'open', text: `Closes ${getDay(Math.floor(absEnd(a) / DAY_MIN) + 1)?.weekday ?? ''} ${a.end ?? ''}`.replace(/\s+/g, ' ').trim(), target: absEnd(a) };
  return { state: 'closed', text: 'See results', target: null };
}

/** "2d 4h", "3h 05m", "12m" until an absolute minute. */
export function formatCountdown(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  const d = Math.floor(m / DAY_MIN);
  const h = Math.floor((m % DAY_MIN) / 60);
  const mm = m % 60;
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${String(mm).padStart(2, '0')}m`;
  return `${mm}m`;
}

export const SCORED: readonly Activity[] = ACTIVITIES.filter((a) => a.isScored);
export const GAMES: readonly Activity[] = ACTIVITIES.filter((a) => a.kind === 'game');
export const BONUS: readonly Activity[] = SCORED.filter((a) => a.dayNumber === null);
export const getActivity = (id: string): Activity | undefined => ACTIVITIES.find((a) => a.id === id);
export const getDay = (n: number | null): EventDay | undefined => DAYS.find((d) => d.number === n);
export const dayForDate = (iso: string): EventDay | undefined => DAYS.find((d) => d.date === iso);
export const dayFromParam = (param: string): EventDay | undefined =>
  DAYS.find((d) => d.weekday.toLowerCase() === param.toLowerCase() || String(d.number) === param);
/** istNow() with the preview overrides ?t=HH:MM and ?date=YYYY-MM-DD (or ?d=). Server and client share it. */
export function istNowWith(q: { get(name: string): string | null }): IstNow {
  const real = istNow();
  const t = q.get('t');
  const d = q.get('date') ?? q.get('d');
  return {
    date: d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : real.date,
    minutes: t && /^\d{1,2}:\d{2}$/.test(t) ? toMinutes(t) : real.minutes,
  };
}

export function istNow(at: Date = new Date()): IstNow {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(at);
  const get = (t: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === t)?.value ?? '00';
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    minutes: Number(get('hour')) * 60 + Number(get('minute')),
  };
}
