import 'server-only';
// Every Claude call goes through guarded(): per-instance concurrency cap with a bounded queue, a hard deadline per
// call kind (SDK retries on 429/5xx happen inside it), a circuit breaker, and one JSON log line per call.
// Callers already turn any throw into "model unavailable, this try doesn't count", so LlmBusy needs no new handling.
// ponytail: limits are per Cloud Run instance, not global; with max 8 instances the real cap is 8 x LLM_CONCURRENCY.
import Anthropic from '@anthropic-ai/sdk';

export type LlmKind = 'grader' | 'judge' | 'victim' | 'persona';

/** Whole-call deadline, retries included. */
export const LLM_DEADLINE_MS: Record<LlmKind, number> = { grader: 2_500, judge: 5_000, victim: 8_000, persona: 5_000 };
const MAX_INFLIGHT = Number(process.env.LLM_CONCURRENCY || 16);
const QUEUE_MS = 10_000;
// Breaker: >= 30% failures over the last 30s (min 10 calls) opens it for 20s; calls then fail fast.
const WINDOW_MS = 30_000;
const OPEN_MS = 20_000;
const TRIP_RATE = 0.3;
const MIN_CALLS = 10;

export class LlmBusy extends Error {}

let client: Anthropic | null = null;
/** One client per instance: keeps the TLS connection to the API alive between calls. */
export const anthropic = (): Anthropic => (client ??= new Anthropic({ maxRetries: 1 }));

let inflight = 0;
const waiters: (() => void)[] = [];
let outcomes: { at: number; ok: boolean }[] = [];
let openUntil = 0;

function acquire(): Promise<void> {
  if (inflight < MAX_INFLIGHT) {
    inflight++;
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    const go = () => {
      clearTimeout(timer);
      inflight++;
      resolve();
    };
    const timer = setTimeout(() => {
      const i = waiters.indexOf(go);
      if (i >= 0) waiters.splice(i, 1);
      reject(new LlmBusy('LLM queue wait over 10s'));
    }, QUEUE_MS);
    waiters.push(go);
  });
}

function release(): void {
  inflight--;
  waiters.shift()?.();
}

function record(ok: boolean, now: number): void {
  outcomes = outcomes.filter((o) => now - o.at < WINDOW_MS);
  outcomes.push({ at: now, ok });
  const failed = outcomes.filter((o) => !o.ok).length;
  if (outcomes.length >= MIN_CALLS && failed / outcomes.length >= TRIP_RATE) {
    openUntil = now + OPEN_MS;
    outcomes = [];
  }
}

const log = (entry: Record<string, unknown>) => console.info(JSON.stringify({ evt: 'llm', ...entry }));

/** Runs one model call under the limits. `call` must pass `opts` to the SDK request (signal + retries). */
export async function guarded<T>(kind: LlmKind, call: (opts: Anthropic.RequestOptions) => Promise<T>): Promise<T> {
  if (Date.now() < openUntil) {
    log({ kind, ok: false, err: 'circuit_open' });
    throw new LlmBusy('LLM circuit open');
  }
  const queuedAt = Date.now();
  await acquire().catch((e) => {
    log({ kind, ok: false, err: 'queue_timeout', queuedMs: Date.now() - queuedAt });
    throw e;
  });
  const start = Date.now();
  try {
    const out = await call({ signal: AbortSignal.timeout(LLM_DEADLINE_MS[kind]) });
    record(true, Date.now());
    log({ kind, ok: true, ms: Date.now() - start, queuedMs: start - queuedAt });
    return out;
  } catch (e) {
    record(false, Date.now());
    const status = e instanceof Anthropic.APIError ? e.status : undefined;
    log({ kind, ok: false, ms: Date.now() - start, queuedMs: start - queuedAt, status, err: (e as Error).name });
    throw e;
  } finally {
    release();
  }
}

/** For /admin/health. */
export function llmStats() {
  const now = Date.now();
  const recent = outcomes.filter((o) => now - o.at < WINDOW_MS);
  return {
    inflight,
    queued: waiters.length,
    limit: MAX_INFLIGHT,
    circuitOpen: now < openUntil,
    recentCalls: recent.length,
    recentErrorRate: recent.length ? recent.filter((o) => !o.ok).length / recent.length : 0,
  };
}
