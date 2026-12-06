import 'server-only';
// Game writes: an Idempotency-Key header makes a retried request return the first response instead of acting twice,
// and only one move per player per game runs at a time (a second, different request gets 409 while one is in flight).
// The database backs this up: one run per player per game and one scan per person per solution are unique constraints.
// ponytail: per-instance memory; a retry that lands on another instance falls through to those constraints.
import { currentPlayer } from '@/lib/breaker/team';

interface Stored {
  status: number;
  body: string;
  headers: [string, string][];
}

const TTL_MS = 10 * 60_000;
const MAX_KEYS = 20_000;
const replies = new Map<string, { at: number; reply: Promise<Stored> }>();
const inFlight = new Set<string>();

const busy = () =>
  Response.json({ error: { code: 'busy', message: 'One move at a time: your last move is still being scored.' } }, { status: 409 });
const toResponse = (s: Stored, replay: boolean) => {
  const headers = new Headers(s.headers);
  if (replay) headers.set('idempotent-replay', 'true');
  return new Response(s.body, { status: s.status, headers });
};

function remember(id: string, now: number, reply: Promise<Stored>): void {
  if (replies.size >= MAX_KEYS) {
    for (const [k, v] of replies) if (now - v.at > TTL_MS) replies.delete(k);
    if (replies.size >= MAX_KEYS) replies.clear();
  }
  replies.set(id, { at: now, reply });
  reply.catch(() => replies.delete(id));
}

/** Wraps a game POST handler. Signed-out requests pass straight through (the handler answers 401). */
export function actionRoute<A extends [Request, ...unknown[]]>(scope: string, handler: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    const p = await currentPlayer();
    if (!p) return handler(...args);
    const key = args[0].headers.get('idempotency-key')?.slice(0, 100);
    const now = Date.now();
    const id = key ? `${p.playerKey}:${scope}:${key}` : null;
    const seen = id ? replies.get(id) : undefined;
    if (seen && now - seen.at < TTL_MS) return toResponse(await seen.reply, true);

    const lock = `${p.playerKey}:${scope}`;
    if (inFlight.has(lock)) return busy();
    inFlight.add(lock);
    let res: Response;
    try {
      res = await handler(...args);
    } catch (e) {
      inFlight.delete(lock);
      throw e;
    }
    // Streamed replies (Heist attempts) pass straight through; the lock holds until the stream ends, and a replayed
    // key gets "already done" rather than a second attempt.
    if (res.body && res.headers.get('content-type')?.startsWith('text/event-stream')) {
      if (id) remember(id, now, Promise.resolve({ status: 409, body: JSON.stringify({ error: { code: 'duplicate', message: 'That move was already sent.' } }), headers: [['content-type', 'application/json']] }));
      const release = new TransformStream({ flush: () => void inFlight.delete(lock) });
      res.body.pipeTo(release.writable).catch(() => inFlight.delete(lock));
      return new Response(release.readable, { status: res.status, headers: res.headers });
    }
    const reply = res
      .text()
      .then((body): Stored => ({ status: res.status, body, headers: [...res.headers.entries()] }))
      .finally(() => inFlight.delete(lock));
    if (id) remember(id, now, reply);
    return toResponse(await reply, false);
  };
}
