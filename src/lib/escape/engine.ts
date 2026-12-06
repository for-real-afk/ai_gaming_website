// Midnight at the Lab: pure session rules. Timers are timestamps; every read settles them against "now".
import { GAME_POINTS } from '@/lib/points';
import { ESCAPE } from './config';

export type EscapeStatus = 'active' | 'escaped' | 'trapped';

export interface EscapeSession {
  id: string;
  playerKey: string;
  startedAt: number;
  endedAt: number | null;
  totalSec: number;
  roomSec: number;
  room: number;
  roomStartedAt: number;
  questionId: string;
  status: EscapeStatus;
  penaltySec: number;
  wrong: number;
  hintsTotal: number;
  /** Hints taken for the current question (0–2). */
  hintsThisRoom: number;
  roomsCleared: number;
  /** Every question shown, in order (drives question choice and the recap). */
  seen: string[];
  score: number | null;
}

export type EventType = 'answer' | 'hint' | 'room_timeout' | 'room_cleared' | 'start' | 'end';
export interface EscapeEvent {
  at: number;
  type: EventType;
  room: number;
  by: string | null;
  payload: Record<string, unknown>;
}

const hash = (s: string) => {
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
};

/** Deterministic per player and position: different players get different orders, a player never repeats while fresh ones remain. */
export function pickQuestion(playerKey: string, room: number, seen: readonly string[], roomIds: readonly string[]): string {
  const base = (id: string) => id.split('@')[0]; // an edited "id@v2" counts as seen when "id" was
  const seenBase = new Set(seen.map(base));
  const fresh = roomIds.filter((id) => !seenBase.has(base(id)));
  const pool = fresh.length ? fresh : roomIds.filter((id) => id !== seen.at(-1));
  const from = pool.length ? pool : roomIds;
  return from[hash(`${playerKey}:${room}:${seen.length}`) % from.length];
}

export const totalEndsAt = (s: EscapeSession) => s.startedAt + (s.totalSec - s.penaltySec) * 1000;
export const roomEndsAt = (s: EscapeSession) => s.roomStartedAt + s.roomSec * 1000;
export const secondsLeft = (s: EscapeSession, now: number) =>
  s.status === 'active' ? Math.max(0, Math.ceil((totalEndsAt(s) - now) / 1000)) : Math.max(0, Math.ceil((totalEndsAt(s) - (s.endedAt ?? now)) / 1000));

export function finalScore(s: EscapeSession): number {
  const c = ESCAPE.score;
  // Escaped never scores below 800, above any trapped score (≤ 700): lib/points.ts reads the result from the score.
  if (s.status === 'escaped') return Math.max(GAME_POINTS.escape.escapedMin, c.escapedBase + secondsLeft(s, s.endedAt ?? 0) * c.perSecondLeft - s.wrong * c.perWrong);
  return s.roomsCleared * c.perRoomTrapped;
}

function end(s: EscapeSession, status: 'escaped' | 'trapped', at: number): EscapeSession {
  const done = { ...s, status, endedAt: at };
  return { ...done, score: finalScore(done) };
}

/** Applies every room timeout and the overall timeout that happened by `now`, in time order. */
export function settle(s: EscapeSession, now: number, roomIds: (room: number) => readonly string[]): { session: EscapeSession; events: EscapeEvent[] } {
  let t = s;
  const events: EscapeEvent[] = [];
  while (t.status === 'active') {
    const total = totalEndsAt(t);
    const roomEnd = roomEndsAt(t);
    if (total <= now && total <= roomEnd) {
      t = end(t, 'trapped', total);
      events.push({ at: total, type: 'end', room: t.room, by: null, payload: { status: 'trapped' } });
      break;
    }
    if (roomEnd > now) break;
    const questionId = pickQuestion(t.playerKey, t.room, t.seen, roomIds(t.room));
    events.push({ at: roomEnd, type: 'room_timeout', room: t.room, by: null, payload: { from: t.questionId, to: questionId, penaltySec: ESCAPE.penalty.roomTimeout } });
    t = { ...t, penaltySec: t.penaltySec + ESCAPE.penalty.roomTimeout, roomStartedAt: roomEnd, questionId, seen: [...t.seen, questionId], hintsThisRoom: 0 };
  }
  return { session: t, events };
}

/** Correct answer: next room (new question, fresh room clock) or escape after room 8. */
export function applyCorrect(s: EscapeSession, now: number, roomIds: (room: number) => readonly string[]): EscapeSession {
  const cleared = { ...s, roomsCleared: s.roomsCleared + 1 };
  if (s.room >= ESCAPE.rooms) return end(cleared, 'escaped', now);
  const room = s.room + 1;
  const questionId = pickQuestion(s.playerKey, room, s.seen, roomIds(room));
  return { ...cleared, room, roomStartedAt: now, questionId, seen: [...s.seen, questionId], hintsThisRoom: 0 };
}

export const applyWrong = (s: EscapeSession): EscapeSession => ({ ...s, wrong: s.wrong + 1, penaltySec: s.penaltySec + ESCAPE.penalty.wrong });

/** Next hint for the current question, or null when both are used. */
export function applyHint(s: EscapeSession): { session: EscapeSession; hintNo: 1 | 2; costSec: number } | null {
  if (s.hintsThisRoom >= ESCAPE.penalty.hints.length) return null;
  const hintNo = (s.hintsThisRoom + 1) as 1 | 2;
  const costSec = ESCAPE.penalty.hints[s.hintsThisRoom];
  return { session: { ...s, hintsThisRoom: hintNo, hintsTotal: s.hintsTotal + 1, penaltySec: s.penaltySec + costSec }, hintNo, costSec };
}
