// Preview-only live store. Stands in for Supabase Realtime: one shared state,
// every subscribed board re-ranks on the same tick.
import { useSyncExternalStore } from 'react';
import { getActivity } from '../event';
import { DEMO_ME, DEMO_SCORED_THROUGH_DAY, PEOPLE, initialState, type DemoState } from './seed';

const TICK_MS = 4000;
const INITIAL = initialState();

let state: DemoState = INITIAL;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;

const randomOf = <T,>(items: readonly T[]): T => items[Math.floor(Math.random() * items.length)];

function tick(prev: DemoState): DemoState {
  const target = randomOf(prev.scores);
  const activity = getActivity(target.activityId);
  const delta = Math.max(1, Math.round(target.value * (0.05 + Math.random() * 0.2)));
  const value = activity?.scoringType === 'lower_is_better' ? Math.max(60, target.value - delta) : target.value + delta;
  const scores = prev.scores.map((s) => (s === target ? { ...s, value } : s));

  if (Math.random() > 0.3) return { ...prev, scores };
  // Someone (not the demo user) finishes a daily challenge they had not done yet.
  const day = 1 + Math.floor(Math.random() * Math.min(4, DEMO_SCORED_THROUGH_DAY));
  const userId = randomOf(PEOPLE.filter((p) => p.id !== DEMO_ME)).id;
  const seen = prev.challengeScores.some((c) => c.dayNumber === day && c.userId === userId);
  const points = 20 + Math.floor(Math.random() * 15) * 5;
  return { ...prev, scores, challengeScores: seen ? prev.challengeScores : [...prev.challengeScores, { dayNumber: day, userId, points, at: new Date().toISOString() }] };
}

/** Preview: put a finished challenge (from the server's mock store) into the shared demo state, once. */
export function recordChallenge(dayNumber: number, userId: string, points: number): void {
  if (state.challengeScores.some((c) => c.dayNumber === dayNumber && c.userId === userId)) return;
  state = { ...state, challengeScores: [...state.challengeScores, { dayNumber, userId, points, at: new Date().toISOString() }] };
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  timer ??= setInterval(() => {
    state = tick(state);
    listeners.forEach((l) => l());
  }, TICK_MS);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer) {
      clearInterval(timer);
      timer = null;
    }
  };
}

export function useDemoState(): DemoState {
  return useSyncExternalStore(subscribe, () => state, () => INITIAL);
}
