import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { BreakerError, errorResponse } from '@/lib/breaker/service';
import { serviceClient } from '@/lib/breaker/store-supabase';
import { IS_SUPABASE, currentPlayer } from '@/lib/breaker/team';
import { GAMES } from '@/lib/event';
import { publicId } from '@/lib/publicId';
import { boardCache } from '@/lib/boardCache';

export const dynamic = 'force-dynamic';

// §5: individual boards are computed once on the server and shared for 15s, instead of every browser holding a
// Realtime channel and calling the RPC itself. Clients poll every 30s while visible.
// Perf: each response is the top TOP rows plus the caller's own row (the Leaderboard pins it), not the whole board,
// with an ETag so an unchanged board costs a 304.
const TTL_MS = 15_000;
const TOP = 50;
const cache = boardCache;

function rpcFor(q: URLSearchParams): [string, Record<string, unknown>] {
  const day = q.get('day');
  const dayNum = day === null || day === '' ? null : Number(day);
  if (dayNum !== null && !(Number.isInteger(dayNum) && dayNum >= 1 && dayNum <= 5)) throw new BreakerError(400, 'bad_day', 'Bad day.');
  switch (q.get('kind')) {
    case 'overall':
      return ['overall_leaderboard', {}];
    case 'team':
      return ['team_leaderboard', {}];
    case 'day':
      if (dayNum === null) throw new BreakerError(400, 'bad_day', 'Bad day.');
      return ['day_leaderboard', { p_day: dayNum }];
    case 'game': {
      const id = q.get('activityId') ?? '';
      if (!GAMES.some((g) => g.id === id)) throw new BreakerError(400, 'bad_game', 'Unknown game.');
      return ['game_leaderboard', { p_activity_id: id }];
    }
    case 'challenge':
      return ['challenge_leaderboard', { p_day: dayNum }];
    default:
      throw new BreakerError(400, 'bad_kind', 'Unknown board.');
  }
}

async function load(fn: string, args: Record<string, unknown>): Promise<unknown> {
  const { data, error } = await serviceClient().rpc(fn, args);
  if (error) throw new Error(`${fn}: ${error.message}`);
  return data;
}

export async function GET(req: Request) {
  try {
    if (!IS_SUPABASE) throw new BreakerError(404, 'mock', 'Mock mode computes boards in the browser.');
    const [fn, args] = rpcFor(new URL(req.url).searchParams);
    const key = `${fn}:${JSON.stringify(args)}`;
    let hit = cache.get(key);
    if (!hit || Date.now() - hit.at > TTL_MS) {
      hit = { at: Date.now(), rows: load(fn, args) };
      cache.set(key, hit);
      hit.rows.catch(() => cache.delete(key));
    }
    const [rows, me] = await Promise.all([hit.rows as Promise<{ participant_id: string }[]>, currentPlayer()]);
    const mine = me ? rows.slice(TOP).find((r) => r.participant_id === me.playerKey) : undefined;
    // participant_id is an email for people: replaced by an opaque id (the client matches it against /api/me's id).
    const out = (mine ? [...rows.slice(0, TOP), mine] : rows.slice(0, TOP)).map((r) => ({ ...r, participant_id: publicId(r.participant_id) }));
    const body = JSON.stringify(out);
    const etag = `"${createHash('sha1').update(body).digest('base64url')}"`;
    const headers = { 'cache-control': 'private, max-age=5', etag };
    if (req.headers.get('if-none-match') === etag) return new NextResponse(null, { status: 304, headers });
    return new NextResponse(body, { headers: { ...headers, 'content-type': 'application/json' } });
  } catch (e) {
    return errorResponse(e);
  }
}
