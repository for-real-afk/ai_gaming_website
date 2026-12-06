import { NextResponse } from 'next/server';
import { actionRoute } from '@/lib/idempotency';
import { limitAction } from '@/lib/rateLimit';
import { z } from 'zod';
import { BreakerError, errorResponse } from '@/lib/breaker/service';
import { currentPlayer } from '@/lib/breaker/team';
import { hotSeatAct, hotSeatState } from '@/lib/hotseat/service';

export const dynamic = 'force-dynamic';

async function player() {
  const p = await currentPlayer();
  if (!p) throw new BreakerError(401, 'auth', 'Sign in first.');
  return p;
}

/** Your run in tonight's window (or null), after the server clock has been applied. Never an answer before the lock. */
export async function GET() {
  try {
    return NextResponse.json(await hotSeatState(await player()));
  } catch (e) {
    return errorResponse(e);
  }
}

const Action = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('start') }),
  z.strictObject({ type: z.literal('next') }),
  z.strictObject({ type: z.literal('lock'), optionId: z.string().regex(/^o[1-4]$/) }),
  z.strictObject({ type: z.literal('lifeline'), id: z.enum(['split', 'crowd', 'ask_ai', 'swap']) }),
  z.strictObject({ type: z.literal('walk') }),
  z.strictObject({ type: z.literal('reset') }),
]);

/** start · next · lock {optionId} · lifeline {id} · walk · reset (dry run only). */
async function handlePost(req: Request) {
  try {
    const p = await player();
    limitAction(p.playerKey);
    const parsed = Action.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new BreakerError(400, 'bad_request', 'Unknown action.');
    return NextResponse.json(await hotSeatAct(p, parsed.data));
  } catch (e) {
    return errorResponse(e);
  }
}

export const POST = actionRoute('hotseat', handlePost);
