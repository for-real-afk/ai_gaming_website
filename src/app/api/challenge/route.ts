import { NextResponse } from 'next/server';
import { actionRoute } from '@/lib/idempotency';
import { limitAction } from '@/lib/rateLimit';
import { z } from 'zod';
import { BreakerError, errorResponse } from '@/lib/breaker/service';
import { currentPlayer } from '@/lib/breaker/team';
import { challengeSummary, serverNow, startChallenge } from '@/lib/challenge/service';

export const dynamic = 'force-dynamic';

async function player() {
  const p = await currentPlayer();
  if (!p) throw new BreakerError(401, 'auth', 'Sign in first.');
  return p;
}

/** Your four daily challenges: status, score, rank change. No question content. */
export async function GET(req: Request) {
  try {
    return NextResponse.json(await challengeSummary(await player(), serverNow(new URL(req.url).searchParams)));
  } catch (e) {
    return errorResponse(e);
  }
}

const Start = z.strictObject({ day: z.number().int().min(1).max(4) });

/** Start (or resume) a day's challenge. Returns the first unanswered question, never an answer. */
async function handlePost(req: Request) {
  try {
    const p = await player();
    limitAction(p.playerKey);
    const parsed = Start.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new BreakerError(400, 'bad_request', 'Send { day }.');
    return NextResponse.json(await startChallenge(p, parsed.data.day, serverNow(new URL(req.url).searchParams)));
  } catch (e) {
    return errorResponse(e);
  }
}

export const POST = actionRoute('challenge', handlePost);
