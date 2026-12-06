import 'server-only';
// Midnight at the Lab game service. Timers, penalties and grading all happen here; the client only displays.
import { BreakerError } from '@/lib/breaker/service';
import { IS_SUPABASE, MOCK_RIVAL_KEYS, playerProfiles, type Player } from '@/lib/breaker/team';
import { playerKeys, type Keys } from '@/lib/adventure/keys';
import { ESCAPE } from './config';
import { applyCorrect, applyHint, applyWrong, roomEndsAt, secondsLeft, settle, totalEndsAt, pickQuestion, type EscapeEvent, type EscapeSession, type EscapeStatus } from './engine';
import { grade } from './grader';
import { QUESTIONS, normalizeAnswer, type EscapeQuestion } from './questions';
import { ROOMS, type RoomType } from './rooms';
import { escapeStore } from './store';
import { escapeBank } from '@/lib/questions/banks';
import type { Overlaid } from '@/lib/questions/versions';

// The bank with Admin → Questions edits (lib/questions/banks.ts). Every entry point refreshes it first (5 s cache, no
// query on a hit); the sync helpers below read the latest copy. byId keeps every served version, so swapping is safe.
let bank: Overlaid<EscapeQuestion> = { pool: [...QUESTIONS], byId: new Map(QUESTIONS.map((q) => [q.id, q])) };
const refreshBank = async () => {
  bank = await escapeBank();
};
const roomIds = (room: number) => bank.pool.filter((q) => q.room === room).map((q) => q.id);
const question = (id: string): EscapeQuestion => {
  const q = bank.byId.get(id);
  if (!q) throw new Error(`escape: unknown question ${id}`);
  return q;
};
const CHIP_LIMIT = 4;

/** First name shown on answer chips and the "Checking X's answer…" lock. */
export const playerName = (p: Player): string => p.displayName.split(' ')[0] || 'Someone';

/* ---------------- public view (never contains answers while playing) ---------------- */

export interface RecapItem {
  room: number;
  roomName: string;
  question: string;
  answer: string;
  lesson: string;
  cleared: boolean;
}

export interface EscapeView {
  status: EscapeStatus;
  room: number;
  roomName: string;
  roomType: RoomType;
  question: string;
  serverNow: number;
  totalEndsAt: number;
  roomEndsAt: number;
  secondsLeft: number;
  totalSec: number;
  roomSec: number;
  wrong: number;
  hintsThisRoom: number;
  hintsTotal: number;
  roomsCleared: number;
  /** Hints already revealed for the current question. */
  hints: string[];
  /** Wrong answers on the current question, newest first. */
  chips: { answer: string; by: string }[];
  /** Whose answer is being checked right now. */
  checking: string | null;
  /** The question cleared most recently and its lesson (shown during the door transition). */
  lastCleared: { room: number; lesson: string; by: string; at: number } | null;
  score: number | null;
  recap: RecapItem[] | null;
  /** AI Adventure keys held by the player; filled only once the game has ended. */
  keys: Keys | null;
}

function toView(s: EscapeSession, events: readonly EscapeEvent[], now: number, checking: string | null): EscapeView {
  const q = question(s.questionId);
  const onThis = events.filter((e) => e.payload.questionId === s.questionId && e.at >= s.roomStartedAt);
  const ended = s.status !== 'active';
  const clearedIds = new Set(events.filter((e) => e.type === 'answer' && e.payload.correct).map((e) => String(e.payload.questionId)));
  return {
    status: s.status,
    room: s.room,
    roomName: ROOMS[s.room - 1].name,
    roomType: ROOMS[s.room - 1].type,
    question: q.question,
    serverNow: now,
    totalEndsAt: totalEndsAt(s),
    roomEndsAt: roomEndsAt(s),
    secondsLeft: secondsLeft(s, now),
    totalSec: s.totalSec,
    roomSec: s.roomSec,
    wrong: s.wrong,
    hintsThisRoom: s.hintsThisRoom,
    hintsTotal: s.hintsTotal,
    roomsCleared: s.roomsCleared,
    hints: [q.hint1, q.hint2].slice(0, s.hintsThisRoom),
    chips: onThis
      .filter((e) => e.type === 'answer' && e.payload.correct === false)
      .slice(-CHIP_LIMIT)
      .reverse()
      .map((e) => ({ answer: String(e.payload.answer), by: e.by ?? '' })),
    checking,
    lastCleared: (() => {
      const e = events.findLast((x) => x.type === 'room_cleared');
      return e ? { room: e.room, lesson: question(String(e.payload.questionId)).explanation, by: e.by ?? '', at: e.at } : null;
    })(),
    score: s.score,
    // Answers are revealed only after the game ends, and only for questions the player saw.
    recap: ended
      ? [...new Set(s.seen)].map((id) => {
          const x = question(id);
          return { room: x.room, roomName: ROOMS[x.room - 1].name, question: x.question, answer: x.canonical, lesson: x.explanation, cleared: clearedIds.has(id) };
        })
      : null,
    keys: null,
  };
}

async function withKeys(v: EscapeView, playerKey: string): Promise<EscapeView> {
  return v.status === 'active' ? v : { ...v, keys: await playerKeys(playerKey) };
}

/* ---------------- operations ---------------- */

async function settled(playerKey: string, now: number) {
  const store = await escapeStore();
  const s = await store.get(playerKey);
  if (!s) return null;
  const { session, events } = settle(s, now, roomIds);
  return { store, stored: s, session, newEvents: events };
}

async function persist(store: Awaited<ReturnType<typeof escapeStore>>, before: EscapeSession, after: EscapeSession, events: EscapeEvent[]) {
  await store.save(after);
  await store.addEvents(after.id, events);
  if (before.status === 'active' && after.status !== 'active') await store.finish(after);
}

export async function getView(p: Player): Promise<EscapeView | null> {
  await refreshBank();
  const now = Date.now();
  const r = await settled(p.playerKey, now);
  if (!r) return null;
  const { store, stored, session, newEvents } = r;
  // Write back only when the game ended on its own (timeout); room timeouts are re-derived deterministically on every read.
  if (stored.status === 'active' && session.status !== 'active') {
    const lock = await store.lock(session.id, 'PHANTOM', '#settle', now);
    if (lock.ok) {
      try {
        await persist(store, stored, session, newEvents);
      } finally {
        await store.unlock(session.id, '#settle', now);
      }
    }
  }
  return withKeys(toView(session, [...(await store.events(session.id)), ...(stored.status === session.status ? newEvents : [])], now, await store.holder(session.id, now)), p.playerKey);
}

/* ---------------- venue board ---------------- */

export interface EscapeBoardEntry {
  playerKey: string;
  playerName: string;
  avatarId: number;
  status: EscapeStatus;
  room: number;
  roomsCleared: number;
  secondsLeft: number;
  score: number | null;
  mood: 'shiver' | 'hide' | 'cheer';
}

const RIVAL_EPOCH = Date.now();
const DANGER_SEC = 60;

/** Every player's progress for /live, best first. No questions, answers or attempts. */
export async function escapeBoard(): Promise<EscapeBoardEntry[]> {
  await refreshBank();
  const now = Date.now();
  const sessions = await (await escapeStore()).all();
  const rivals = IS_SUPABASE ? [] : MOCK_RIVAL_KEYS.filter((k) => !sessions.some((s) => s.playerKey === k));
  const profiles = await playerProfiles([...sessions.map((s) => s.playerKey), ...rivals]);
  const who = (k: string) => ({ playerKey: k, playerName: profiles.get(k)?.name ?? k, avatarId: profiles.get(k)?.avatarId ?? 0 });
  const rows: EscapeBoardEntry[] = sessions.map((s0) => {
    const s = settle(s0, now, roomIds).session;
    const left = secondsLeft(s, now);
    return {
      ...who(s.playerKey),
      status: s.status,
      room: s.room,
      roomsCleared: s.roomsCleared,
      secondsLeft: left,
      score: s.score,
      mood: s.status === 'escaped' ? 'cheer' : s.status === 'trapped' || left <= DANGER_SEC ? 'hide' : 'shiver',
    };
  });
  // ponytail: mock rivals advance with wall-clock time so the venue screen looks alive; mock only.
  const elapsed = (now - RIVAL_EPOCH) / 1000;
  rivals.forEach((key, i) => {
    const k = i + 1;
    const cleared = Math.min(8, Math.floor((elapsed / 60) * (0.35 + (k % 4) * 0.18)) + (k % 3));
    const left = Math.max(0, ESCAPE.totalSec - Math.floor(elapsed) - k * 25);
    const status: EscapeStatus = cleared >= 8 ? 'escaped' : left === 0 ? 'trapped' : 'active';
    rows.push({ ...who(key), status, room: Math.min(8, cleared + 1), roomsCleared: cleared, secondsLeft: left, score: status === 'escaped' ? 1000 + left * 2 : status === 'trapped' ? cleared * 100 : null, mood: status === 'escaped' ? 'cheer' : left <= DANGER_SEC ? 'hide' : 'shiver' });
  });
  const rank = (r: EscapeBoardEntry) => (r.status === 'escaped' ? 2e6 + (r.score ?? 0) : r.roomsCleared * 1e4 + r.secondsLeft);
  return rows.sort((a, b) => rank(b) - rank(a));
}

const allowOverrides = () => process.env.NODE_ENV !== 'production' && !IS_SUPABASE;

export async function start(p: Player, overrides: { total?: number; room?: number } = {}): Promise<EscapeView> {
  await refreshBank();
  const store = await escapeStore();
  const existing = await store.get(p.playerKey);
  if (!existing) {
    const now = Date.now();
    const first = pickQuestion(p.playerKey, 1, [], roomIds(1));
    const s: EscapeSession = {
      id: `esc-${p.playerKey}-${now}`,
      playerKey: p.playerKey,
      startedAt: now,
      endedAt: null,
      totalSec: allowOverrides() && overrides.total ? Math.max(10, Math.min(3600, overrides.total)) : ESCAPE.totalSec,
      roomSec: allowOverrides() && overrides.room ? Math.max(5, Math.min(600, overrides.room)) : ESCAPE.roomSec,
      room: 1,
      roomStartedAt: now,
      questionId: first,
      status: 'active',
      penaltySec: 0,
      wrong: 0,
      hintsTotal: 0,
      hintsThisRoom: 0,
      roomsCleared: 0,
      seen: [first],
      score: null,
    };
    const created = await store.create(s);
    if (created.id === s.id) await store.addEvents(s.id, [{ at: now, type: 'start', room: 1, by: playerName(p), payload: { questionId: first } }]);
  }
  return (await getView(p))!;
}

export type AnswerResult =
  | { result: 'correct'; lesson: string; view: EscapeView }
  | { result: 'wrong'; penaltySec: number; view: EscapeView }
  | { result: 'error'; message: string; view: EscapeView }
  | { result: 'duplicate' | 'busy'; message: string; view: EscapeView };

export async function answer(p: Player, raw: string): Promise<AnswerResult> {
  await refreshBank();
  const text = raw.trim().slice(0, 200);
  if (!text) throw new BreakerError(400, 'empty', 'Type an answer first.');
  const store = await escapeStore();
  const s0 = await store.get(p.playerKey);
  if (!s0) throw new BreakerError(409, 'not_started', 'Start the escape first.');
  const by = playerName(p);
  const key = normalizeAnswer(text) || text.toLowerCase();
  const now = Date.now();
  const lock = await store.lock(s0.id, by, key, now);
  if (!lock.ok) {
    const view = (await getView(p))!;
    return lock.same
      ? { result: 'duplicate', message: `Checking ${lock.by}’s answer…`, view }
      : { result: 'busy', message: 'Hold on, an answer is already being checked.', view };
  }
  try {
    const r = (await settled(p.playerKey, now))!;
    if (r.session.status !== 'active') {
      await persist(r.store, r.stored, r.session, r.newEvents);
      throw new BreakerError(409, 'ended', 'The lab is already closed.');
    }
    if (ROOMS[r.session.room - 1].type !== 'question') throw new BreakerError(501, 'task_room', 'This room type is not playable yet.');
    const q = question(r.session.questionId);
    const g = await grade(q, text);
    const at = Date.now();
    const base = { questionId: q.id, answer: text, via: g.via };
    if (g.verdict === 'error') {
      const ev: EscapeEvent = { at, type: 'answer', room: r.session.room, by, payload: { ...base, correct: null, verdict: 'error' } };
      await persist(r.store, r.stored, r.session, [...r.newEvents, ev]);
      return { result: 'error', message: 'PHANTOM’s line is crackling. Try again.', view: toView(r.session, await r.store.events(r.session.id), at, null) };
    }
    const correct = g.verdict === 'correct';
    const next = correct ? applyCorrect(r.session, at, roomIds) : applyWrong(r.session);
    const events: EscapeEvent[] = [...r.newEvents, { at, type: 'answer', room: r.session.room, by, payload: { ...base, correct } }];
    if (correct) events.push({ at, type: 'room_cleared', room: r.session.room, by, payload: { questionId: q.id } });
    if (next.status !== 'active') events.push({ at, type: 'end', room: next.room, by, payload: { status: next.status, score: next.score } });
    await persist(r.store, r.stored, next, events);
    const view = await withKeys(toView(next, await r.store.events(next.id), at, null), p.playerKey);
    return correct ? { result: 'correct', lesson: q.explanation, view } : { result: 'wrong', penaltySec: ESCAPE.penalty.wrong, view };
  } finally {
    await store.unlock(s0.id, key, Date.now());
  }
}

export async function hint(p: Player): Promise<{ hint: string; costSec: number; view: EscapeView }> {
  await refreshBank();
  const store = await escapeStore();
  const s0 = await store.get(p.playerKey);
  if (!s0) throw new BreakerError(409, 'not_started', 'Start the escape first.');
  const by = playerName(p);
  const now = Date.now();
  const lock = await store.lock(s0.id, by, '#hint', now);
  if (!lock.ok) throw new BreakerError(409, 'busy', 'Hold on, an answer is already being checked.');
  try {
    const r = (await settled(p.playerKey, now))!;
    if (r.session.status !== 'active') throw new BreakerError(409, 'ended', 'The lab is already closed.');
    const h = applyHint(r.session);
    if (!h) throw new BreakerError(409, 'no_hints', 'Byte has no more hints for this question.');
    const q = question(r.session.questionId);
    const text = h.hintNo === 1 ? q.hint1 : q.hint2;
    await persist(r.store, r.stored, h.session, [...r.newEvents, { at: now, type: 'hint', room: r.session.room, by, payload: { questionId: q.id, hintNo: h.hintNo, costSec: h.costSec } }]);
    return { hint: text, costSec: h.costSec, view: toView(h.session, await r.store.events(h.session.id), now, null) };
  } finally {
    await store.unlock(s0.id, '#hint', Date.now());
  }
}

/** Dev only: wipe the player's session to replay. */
export async function resetSession(p: Player) {
  if (!allowOverrides()) throw new BreakerError(403, 'forbidden', 'Reset is only available in local mock mode.');
  await (await escapeStore()).reset(p.playerKey);
}
