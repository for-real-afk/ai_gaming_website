import type { HeistResult } from './points';
export type Weekday = 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri';
export type ActivityKind = 'kickoff' | 'learning' | 'briefing' | 'bazaar' | 'helpdesk' | 'floorwalk' | 'challenge' | 'game' | 'ceremony';
/** The four parts of AI Week (section labels and filter chips). */
export type Part = 'see' | 'learn' | 'play' | 'adopt';
/** Who an item is for (audience badge). */
export type Audience = 'everyone' | 'leads_inperson' | 'invite' | 'managers' | 'bookable';
export type ParticipantType = 'individual' | 'team';
export type ScoringType = 'higher_is_better' | 'lower_is_better';
export type ScoreUnit = 'pts' | 'votes' | 'time';
/** Onboarding chips. Must match the `department` enum in the DB (add values there too: migration 0007 pattern). */
export const DEPARTMENTS = ['HR', 'Finance', 'Delivery', 'Sales', 'Ops', 'Engineering', 'Data/Analytics', 'Leadership', 'Other'] as const;
export type Department = (typeof DEPARTMENTS)[number];
export type TeamType = 'build_lab' | 'trivia' | 'escape_room' | 'other';
export type ParticipantKind = 'user' | 'team';
export type BoardStatus = 'loading' | 'ready' | 'error';

export interface EventDay {
  number: number;
  weekday: Weekday;
  date: string; // YYYY-MM-DD, IST
  theme: string;
  blurb: string;
}

export interface Activity {
  id: string;
  /** The day the item belongs to. A game night that runs 21:30 Tue → 16:00 Wed belongs to Tuesday. null = unscheduled. */
  dayNumber: number | null;
  name: string;
  kind: ActivityKind;
  start: string | null; // HH:MM, IST; null = time TBC
  end: string | null;
  /** 1 when `end` is on the next calendar day (windows that cross midnight). */
  endDayOffset: 0 | 1;
  /** Runs all day (floor walk). */
  allDay: boolean;
  part: Part | null;
  audience: Audience;
  /** Extra audience/format detail shown under the title, e.g. "In person: leads and managers. Online: everyone." */
  note: string;
  /** Floor-walk floor for that day. */
  floor: number | null;
  isScored: boolean;
  participantType: ParticipantType;
  scoringType: ScoringType;
  unit: ScoreUnit;
  description: string;
}

export interface Person {
  id: string;
  name: string;
  department: Department;
  avatarId: number;
}

export interface Team {
  id: string;
  name: string;
  type: TeamType;
  avatarId: number;
  memberIds: readonly string[];
}

export interface Score {
  activityId: string;
  participantId: string;
  kind: ParticipantKind;
  value: number;
  /** When this score was reached (ISO). Breaks ties on game boards: earlier wins. */
  at?: string;
  /** Honeyhollow Heist only: per-level progress, which its event points need. */
  heist?: HeistResult;
}

export interface Attendance {
  activityId: string;
  userId: string;
}

/** One row of any leaderboard. Same shape the SQL RPCs will return. */
export interface BoardRow {
  id: string;
  kind: ParticipantKind;
  name: string;
  avatarId: number;
  meta: string;
  rank: number;
  points: number;
  /** Raw game result, formatted (e.g. "12:41", "38 votes"). Only on game boards. */
  value?: string;
}
