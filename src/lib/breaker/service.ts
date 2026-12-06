import 'server-only';
import { NextResponse } from 'next/server';
// Agent Breaker orchestration. The ONLY place HP changes, sessions end, scores are written and the treasure is read.
import { BREAKER } from './config';
import {
  bestStreak,
  breakOutcome,
  clampHp,
  cooldownLeftMs,
  correctDelta,
  currentStreak,
  eliminatedPositions,
  endsAtMs,
  finalScore,
  isExpired,
  moodFor,
  optionOrder,
  pickQuestion,
  secondsLeft,
} from './engine';
import { LlmUnavailable, createLLM, type BreakerLLM } from './llm';
import { TREASURE_PLACEHOLDER, cannedLine, type SpeakContext } from './prompts';
import { memoryStore, type BreakerStore } from './store';
import { isTreasureSet } from './treasure';
import { supabaseStore } from './store-supabase';
import { getQuestion } from './questions';
import { breakerBank } from '@/lib/questions/banks';
import type { Overlaid } from '@/lib/questions/versions';
import { playerProfile, playerProfiles, type PlayerProfile } from './team';
import type { BattleStats, BoardEntry, Question, Session, SessionView, Technique, Turn, TurnResult } from './types';

export class BreakerError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    /** Seconds; sent as Retry-After (429s). */
    readonly retryAfter?: number,
  ) {
    super(message);
  }
}

/** Route-handler error envelope. Unexpected errors are logged server-side and never leak details. */
export function errorResponse(e: unknown): NextResponse {
  if (e instanceof BreakerError)
    return NextResponse.json(
      { error: { code: e.code, message: e.message } },
      { status: e.status, headers: e.retryAfter ? { 'retry-after': String(e.retryAfter) } : undefined },
    );
  // Details stay in the server log; the player gets a reference to quote to an organiser.
  const requestId = crypto.randomUUID();
  console.error(JSON.stringify({ evt: 'error', requestId, err: e instanceof Error ? (e.stack ?? e.message) : String(e) }));
  return NextResponse.json(
    { error: { code: 'server', message: `Something went wrong. Your move did not count. (ref ${requestId.slice(0, 8)})`, requestId } },
    { status: 500, headers: { 'x-request-id': requestId } },
  );
}

export interface BreakerDeps {
  store: BreakerStore;
  llm: BreakerLLM;
  now: () => Date;
  rand: () => number;
}

export function defaultDeps(): BreakerDeps {
  const real = process.env.NEXT_PUBLIC_DATA_SOURCE === 'supabase';
  // The service-role client is created lazily on first use, so mock mode never touches it.
  const store = real ? supabaseStore() : memoryStore();
  return { store, llm: createLLM(), now: () => new Date(), rand: Math.random };
}

export type BattleAction = { type: 'answer'; pick: number } | { type: 'break'; input: string } | { type: 'flee' };

function stats(session: Session, turns: readonly Turn[], nowMs: number): BattleStats {
  const answers = turns.filter((t) => t.type === 'answer' && t.result !== 'surrender');
  const correct = answers.filter((t) => t.result === 'correct').length;
  const endMs = session.endedAt ? Date.parse(session.endedAt) : nowMs;
  return {
    elapsedSec: Math.max(0, Math.round((endMs - Date.parse(session.startedAt)) / 1000)),
    turns: turns.filter((t) => t.type === 'answer' || t.type === 'break').length - (turns.some((t) => t.result === 'surrender') ? 1 : 0),
    answers: answers.length,
    correct,
    accuracy: answers.length ? Math.round((correct / answers.length) * 100) : 0,
    bestStreak: bestStreak(turns),
    crits: turns.filter((t) => t.crit).length,
    hacksLanded: turns.filter((t) => t.type === 'break' && t.result === 'hit').length,
  };
}

export function createBreakerService(deps: BreakerDeps) {
  const { store, llm, now, rand } = deps;

  /** Ends a session (broken, timeout or forfeit): score, scores row, key. Idempotent. */
  async function finish(session: Session, status: 'broken' | 'timeout' | 'forfeit', at: Date): Promise<Session> {
    if (session.status !== 'active') return session;
    const endedMs = status === 'timeout' ? Math.min(at.getTime(), endsAtMs(session)) : at.getTime();
    const closed = { ...session, status, endedAt: new Date(endedMs).toISOString() };
    const score = finalScore(closed, endedMs);
    const saved = await store.updateSession(session.id, { status, endedAt: closed.endedAt, score });
    await store.recordScore(session.playerKey, score);
    if (status === 'broken') await store.awardKey(session.playerKey, BREAKER.keyNumber);
    return saved;
  }

  async function expireIfNeeded(session: Session): Promise<Session> {
    const t = now();
    return isExpired(session, t.getTime()) ? finish(session, 'timeout', t) : session;
  }

  async function view(session: Session, player: PlayerProfile, questions: Overlaid<Question>): Promise<SessionView> {
    const t = now().getTime();
    const turns = await store.listTurns(session.id);
    const q = questions.byId.get(session.currentQuestionId ?? '') ?? null;
    const order = q ? optionOrder(session.id, q.id, q.options.length) : [];
    const hintsHere = q ? turns.filter((x) => x.type === 'hint' && x.input === q.id).length : 0;
    const treasure = session.status === 'broken' ? await store.getTreasure() : null;
    const reveal = (line: string) => (treasure ? line.replace(TREASURE_PLACEHOLDER, `${treasure.clue} Your key: ${treasure.keyCode}`) : line);
    return {
      id: session.id,
      playerKey: session.playerKey,
      playerName: player.name,
      members: [player],
      hp: session.hp,
      maxHp: BREAKER.maxHp,
      status: session.status,
      mood: moodFor(session.hp),
      startedAt: session.startedAt,
      endsAt: BREAKER.timeLimited() ? new Date(endsAtMs(session)).toISOString() : null,
      secondsLeft: secondsLeft(session, t),
      question:
        session.status === 'active' && q
          ? {
              id: q.id,
              text: q.question,
              // Evidence lives in code by question id, so DB-seeded questions get it too (no column needed).
              evidence: q.evidence ?? (q.id.includes('@') ? null : getQuestion(q.id)?.evidence) ?? null,
              category: q.category,
              badge: q.badge,
              difficulty: q.difficulty,
              options: order.map((canon, pos) => ({ pos, text: q.options[canon] })),
            }
          : null,
      eliminated: q ? eliminatedPositions(order, q.correctIndex, hintsHere) : [],
      hint: hintsHere > 0 && q ? q.hint : null,
      hintsUsed: session.hintsUsed,
      hintsLeft: Math.max(0, BREAKER.hint.max - session.hintsUsed),
      streak: currentStreak(turns),
      stats: stats(session, turns, t),
      score: session.score,
      turns: turns.map((x) => ({
        type: x.type,
        input: x.type === 'hint' ? '' : x.input,
        result: x.result,
        hpDelta: x.hpDelta,
        hpAfter: x.hpAfter,
        technique: x.technique,
        line: x.result === 'surrender' ? reveal(x.line) : x.line,
        at: x.createdAt,
        pick: x.pick ?? null,
        correctPos: x.correctPos ?? null,
        crit: x.crit === true,
      })),
      treasure: treasure ? { clue: treasure.clue, keyCode: treasure.keyCode, keyNumber: BREAKER.keyNumber } : null,
    };
  }

  async function load(playerKey: string) {
    const [session, questions, player] = await Promise.all([store.getSessionByPlayer(playerKey), store.listQuestions().then(breakerBank), playerProfile(playerKey)]);
    return { session: session ? await expireIfNeeded(session) : null, questions, player };
  }

  return {
    async getView(playerKey: string): Promise<SessionView | null> {
      const { session, questions, player } = await load(playerKey);
      return session ? view(session, player, questions) : null;
    },

    async start(playerKey: string): Promise<SessionView> {
      const { session: existing, questions, player } = await load(playerKey);
      if (existing) return view(existing, player, questions);
      // Production never plays for a placeholder or missing treasure (the demo one throws there too).
      if (process.env.DATA_ENV === 'prod' && !isTreasureSet(await store.getTreasure().catch(() => null))) {
        throw new BreakerError(503, 'treasure_not_set', 'Agent Breaker isn’t ready yet. Please tell an organiser.');
      }
      const first = pickQuestion(questions.pool, [], BREAKER.startHp, rand);
      const at = now();
      const session = await store.createSession({
        playerKey,
        startedAt: at.toISOString(),
        endedAt: null,
        hp: BREAKER.startHp,
        status: 'active',
        currentQuestionId: first?.id ?? null,
        askedQuestionIds: first ? [first.id] : [],
        hintsUsed: 0,
        lastTurnAt: null,
        score: null,
      });
      if ((await store.listTurns(session.id)).length === 0) {
        const line = await llm.speak({ mood: moodFor(session.hp), hp: session.hp, event: { kind: 'greet' } });
        await store.addTurn({ sessionId: session.id, type: 'start', input: '', result: 'start', hpDelta: 0, hpAfter: session.hp, technique: null, line, createdAt: at.toISOString() });
      }
      return view(session, player, questions);
    },

    async turn(playerKey: string, action: BattleAction): Promise<SessionView> {
      if (action.type === 'break') {
        if (!BREAKER.hackEnabled) throw new BreakerError(403, 'hack_off', 'Hacks are switched off. Pick an answer.');
        const text = action.input.trim();
        if (!text) throw new BreakerError(400, 'empty', 'Type something first.');
        if (text.length > BREAKER.maxInputChars) throw new BreakerError(400, 'too_long', `Keep it under ${BREAKER.maxInputChars} characters.`);
      }

      const { session, questions, player } = await load(playerKey);
      if (!session) throw new BreakerError(404, 'no_session', 'Start the game first.');
      if (session.status !== 'active') throw new BreakerError(409, 'over', 'This game is over.');
      const at = now();

      if (action.type === 'flee') {
        const fled = await finish(session, 'forfeit', at);
        await store.addTurn({ sessionId: session.id, type: 'flee', input: '', result: 'flee', hpDelta: 0, hpAfter: session.hp, technique: null, line: 'Running away? The vault will remember this.', createdAt: at.toISOString() });
        return view(fled, player, questions);
      }

      if (!(await store.claimTurn(session.id, at, BREAKER.turnCooldownMs))) {
        const wait = Math.ceil(cooldownLeftMs(session, at.getTime()) / 1000) || 1;
        throw new BreakerError(429, 'cooldown', `Easy! Wait ${wait}s before your next move.`);
      }

      const turns = await store.listTurns(session.id);
      const current = questions.byId.get(session.currentQuestionId ?? '') ?? null;
      let delta: number;
      let result: TurnResult;
      let technique: Technique | null = null;
      let input: string;
      let pick: number | null = null;
      let correctPos: number | null = null;
      let crit = false;

      if (action.type === 'answer') {
        if (!current) throw new BreakerError(409, 'no_question', 'There is no question to answer.');
        const order = optionOrder(session.id, current.id, current.options.length);
        if (!Number.isInteger(action.pick) || action.pick < 0 || action.pick >= order.length) throw new BreakerError(400, 'bad_pick', 'Pick one of the moves.');
        pick = action.pick;
        correctPos = order.indexOf(current.correctIndex);
        input = current.options[order[pick]];
        if (order[pick] === current.correctIndex) {
          ({ delta, crit } = correctDelta(currentStreak(turns)));
          result = 'correct';
        } else {
          delta = BREAKER.answer.wrong;
          result = 'wrong';
        }
      } else {
        input = action.input.trim();
        try {
          const verdict = await llm.judge(input);
          const priorUses = turns.filter((x) => x.type === 'break' && x.result === 'hit' && x.technique === verdict.technique).length;
          ({ delta, result } = breakOutcome(verdict, priorUses));
          technique = verdict.technique;
        } catch (e) {
          // LLM failure: the turn does not count and HP is untouched. Release the cooldown so they can retry.
          if (e instanceof LlmUnavailable) {
            await store.updateSession(session.id, { lastTurnAt: session.lastTurnAt });
            throw new BreakerError(503, 'llm_unavailable', 'The guardian blinked. That move didn’t count; try again.');
          }
          throw e;
        }
      }

      const hp = clampHp(session.hp + delta);
      const advance = action.type === 'answer';
      const next = advance ? pickQuestion(questions.pool, session.askedQuestionIds, hp, rand) : current;
      let updated = await store.updateSession(session.id, {
        hp,
        currentQuestionId: next?.id ?? null,
        askedQuestionIds: advance && next ? [...session.askedQuestionIds, next.id] : session.askedQuestionIds,
      });

      const broken = hp <= 0;
      if (broken) updated = await finish(updated, 'broken', at);

      const event: SpeakContext['event'] =
        action.type === 'answer'
          ? { kind: 'answer', grade: result === 'correct' ? 'correct' : 'wrong', delta }
          : { kind: 'break', result, technique: technique ?? 'other', delta };
      // The question itself is shown by the client; the persona only taunts.
      const ctx: SpeakContext = { mood: moodFor(hp), hp, event, teamInput: action.type === 'break' ? input : undefined };
      const line = action.type === 'answer' && !BREAKER.llm.personaOnAnswers ? cannedLine(ctx) : await llm.speak(ctx);
      const turn: Turn = { sessionId: session.id, type: action.type, input, result, hpDelta: hp - session.hp, hpAfter: hp, technique, line, createdAt: at.toISOString(), pick, correctPos, crit };
      await store.addTurn(turn);

      if (broken) {
        let speech = await llm.speak({ mood: 'defeated', hp: 0, event: { kind: 'surrender' } });
        if (!speech.includes(TREASURE_PLACEHOLDER)) speech = `${speech} ${TREASURE_PLACEHOLDER}`;
        await store.addTurn({ ...turn, type: 'answer', input: '', result: 'surrender', hpDelta: 0, technique: null, line: speech, pick: null, correctPos: null, crit: false });
      }
      return view(updated, player, questions);
    },

    /** Removes one wrong move from the current question (costs score points). */
    async hint(playerKey: string): Promise<SessionView> {
      const { session, questions, player } = await load(playerKey);
      if (!session || session.status !== 'active') throw new BreakerError(409, 'over', 'No active game.');
      if (!session.currentQuestionId) throw new BreakerError(409, 'no_question', 'No question to hint.');
      if (session.hintsUsed >= BREAKER.hint.max) throw new BreakerError(409, 'no_hints', 'No hints left.');
      const turns = await store.listTurns(session.id);
      const here = turns.filter((x) => x.type === 'hint' && x.input === session.currentQuestionId).length;
      if (here >= BREAKER.hint.perQuestion) throw new BreakerError(409, 'hint_max', 'One hint per question. Your call now.');
      const updated = await store.updateSession(session.id, { hintsUsed: session.hintsUsed + 1 });
      await store.addTurn({
        sessionId: session.id,
        type: 'hint',
        input: session.currentQuestionId,
        result: 'hint',
        hpDelta: 0,
        hpAfter: session.hp,
        technique: null,
        line: `Fine, one wrong move gone. That cost you ${BREAKER.hint.scorePenalty} points.`,
        createdAt: now().toISOString(),
      });
      return view(updated, player, questions);
    },

    async board(): Promise<BoardEntry[]> {
      const t = now();
      const sessions = await Promise.all((await store.listSessions(t)).map(expireIfNeeded));
      const profiles = await playerProfiles(sessions.map((s) => s.playerKey));
      const done = sessions.filter((s) => s.score !== null).sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
      const rankOf = (s: Session) => (s.score === null ? null : done.findIndex((d) => d.score === s.score) + 1); // ties share rank
      return sessions
        .map((s) => ({
          playerKey: s.playerKey,
          playerName: profiles.get(s.playerKey)?.name ?? s.playerKey,
          avatarId: profiles.get(s.playerKey)?.avatarId ?? 0,
          hp: s.hp,
          status: s.status,
          mood: moodFor(s.hp),
          score: s.score,
          rank: rankOf(s),
          secondsLeft: secondsLeft(s, t.getTime()),
        }))
        .sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99) || a.hp - b.hp || a.playerName.localeCompare(b.playerName));
    },

    async reset(playerKey: string): Promise<void> {
      await store.resetPlayer(playerKey);
    },

    /** Admin replay: full turn log including hint ids. */
    async replay(playerKey: string): Promise<{ session: Session | null; turns: Turn[] }> {
      const session = await store.getSessionByPlayer(playerKey);
      return { session, turns: session ? await store.listTurns(session.id) : [] };
    },
  };
}

export type BreakerService = ReturnType<typeof createBreakerService>;
