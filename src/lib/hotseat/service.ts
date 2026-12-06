import 'server-only';
// Hot Seat service: one run per player per window, the server's clock, and the score on finish.
//  - start needs the window open (DRY_RUN=on opens it early and marks the run is_test; test runs never score)
//  - every read applies the clock first (timeouts, auto-advance) and saves what changed
//  - saves are optimistic (rev); a double tap gets 409 and the client re-reads
//  - the answer is only in the response after the lock
//  - after the window closes (HOT_SEAT_CLOSES_AT), an open run ends at the rung already reached
//  - Ask the AI calls the model first; if the model can't answer, the lifeline is not used (503)
import { BreakerError } from '@/lib/breaker/service';
import type { Player } from '@/lib/breaker/team';
import { assertGameOpen, isDryRun } from '@/lib/gameWindow';
import { HOTSEAT_ACTIVITY_ID, type LifelineId } from './config';
import { BUILTIN_BANK, type Bank } from './bank';
import { HotSeatRuleError, advance, catchUp, closeRun, lockIn, newRun, toView, useLifeline, walkAway, type HotSeatView, type Run } from './engine';
import { AI_UNAVAILABLE, askAiHint } from './hint';
import { llmStats } from '@/lib/llm/guard';
import { hotSeatStore, type StoredRun } from './store';

const WINDOW_ID = HOTSEAT_ACTIVITY_ID;

export type HotSeatAction =
  | { type: 'start' }
  | { type: 'next' }
  | { type: 'lock'; optionId: string }
  | { type: 'lifeline'; id: LifelineId }
  | { type: 'walk' }
  | { type: 'reset' };

export interface HotSeatState {
  /** null: no run yet in this window. */
  view: HotSeatView | null;
  /** DRY_RUN=on: runs are test runs (reset allowed, no Ladder points). */
  dryRun: boolean;
}

async function bankFor(id: string): Promise<Bank> {
  return (await hotSeatStore().getBank(id)) ?? BUILTIN_BANK;
}

/** Saves `next` if it differs; writes new answers and, on a real run's finish, the score. */
async function persist(stored: StoredRun, next: Run): Promise<void> {
  if (next === stored.run) return;
  const store = hotSeatStore();
  if (!(await store.saveRun(next, stored.rev))) throw new BreakerError(409, 'conflict', 'Your last move was already counted. Refreshing.');
  await store.addAnswers(next, next.answers.slice(stored.run.answers.length));
  if (stored.run.status === 'active' && next.status !== 'active' && !next.isTest) await store.writeScore(next.playerKey, next.ladderPoints);
}

/** True once the Hot Seat window has closed (or an organiser closed it). */
const isClosed = (): Promise<boolean> =>
  assertGameOpen(HOTSEAT_ACTIVITY_ID).then(
    () => false,
    (e) => e instanceof BreakerError && e.code === 'closed',
  );

/** The player's view; Ask the AI shows unavailable while the LLM guard's circuit is open. */
function viewOf(run: Run, bank: Bank, now: number): HotSeatView {
  const view = toView(run, bank, now);
  if (view.lifelines.ask_ai.state === 'ready' && llmStats().circuitOpen) view.lifelines.ask_ai = { state: 'unavailable', reason: AI_UNAVAILABLE };
  return view;
}

/** Clock first (timeouts, auto-advance), then the window close. */
async function settle(run: Run, bank: Bank, now: number): Promise<Run> {
  const next = catchUp(run, bank, now);
  return next.status === 'active' && (await isClosed()) ? closeRun(next, now) : next;
}

function rule<T>(fn: () => T): T {
  try {
    return fn();
  } catch (e) {
    if (e instanceof HotSeatRuleError) throw new BreakerError(409, e.code, e.message);
    throw e;
  }
}

export async function hotSeatState(player: Player, now = Date.now()): Promise<HotSeatState> {
  const dryRun = (await isDryRun()) || !!player.testMode; // test mode: run is_test, never scores, can be reset
  const stored = await hotSeatStore().getRun(player.playerKey, WINDOW_ID, dryRun);
  if (!stored) return { view: null, dryRun };
  const bank = await bankFor(stored.run.bankId);
  const run = await settle(stored.run, bank, now);
  await persist(stored, run);
  return { view: viewOf(run, bank, now), dryRun };
}

export async function hotSeatAct(player: Player, action: HotSeatAction, now = Date.now()): Promise<HotSeatState> {
  const dryRun = (await isDryRun()) || !!player.testMode; // test mode: run is_test, never scores, can be reset
  const store = hotSeatStore();

  if (action.type === 'reset') {
    if (!dryRun) throw new BreakerError(403, 'no_reset', 'Runs can only be reset in dry-run mode.');
    await store.deleteTestRuns(player.playerKey, WINDOW_ID);
    return { view: null, dryRun };
  }

  const existing = await store.getRun(player.playerKey, WINDOW_ID, dryRun);

  if (action.type === 'start') {
    if (existing) return hotSeatState(player, now); // resume: a refresh never restarts a run
    await assertGameOpen(HOTSEAT_ACTIVITY_ID);
    const bank = await bankFor(await store.activeBankId());
    const run = newRun({ id: crypto.randomUUID(), playerKey: player.playerKey, windowId: WINDOW_ID, isTest: dryRun, bank, now });
    if (!(await store.createRun(run))) throw new BreakerError(409, 'played', 'You have already taken the Hot Seat tonight.');
    return { view: viewOf(run, bank, now), dryRun };
  }

  if (!existing) throw new BreakerError(409, 'no_run', 'Take the Hot Seat first.');
  const bank = await bankFor(existing.run.bankId);
  const run = await settle(existing.run, bank, now);
  if (run.status !== 'active') {
    await persist(existing, run); // timed out or closed while away: show where it ended
    return { view: viewOf(run, bank, now), dryRun };
  }
  // Crowd Pulse is a simulated poll (never other players' real picks). Ask the AI: the model's line, asked first.
  const aiHint = action.type === 'lifeline' && action.id === 'ask_ai' && run.live && !run.lock && !run.used.includes('ask_ai') ? await askAiHint(run, bank) : null;
  const next = rule(() => {
    switch (action.type) {
      case 'next':
        return advance(run, bank, now);
      case 'lock':
        return lockIn(run, bank, action.optionId, now);
      case 'lifeline':
        return useLifeline(run, bank, action.id, now, {}, aiHint ?? undefined);
      case 'walk':
        return walkAway(run, bank, now);
    }
  });
  await persist(existing, next);
  return { view: viewOf(next, bank, now), dryRun };
}
