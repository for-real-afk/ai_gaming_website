import { NextResponse } from 'next/server';
import { actionRoute } from '@/lib/idempotency';
import { limitAction } from '@/lib/rateLimit';
import { z } from 'zod';
import { BREAKER } from '@/lib/breaker/config';
import { BreakerError, createBreakerService, defaultDeps, errorResponse } from '@/lib/breaker/service';
import { currentPlayer } from '@/lib/breaker/team';
import { assertGameOpen } from '@/lib/gameWindow';

export const dynamic = 'force-dynamic';

const Body = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('answer'), pick: z.number().int().min(0).max(3) }),
  z.strictObject({ type: z.literal('break'), input: z.string().max(BREAKER.maxInputChars * 2) }),
  z.strictObject({ type: z.literal('flee') }),
]);

async function handlePost(req: Request) {
  try {
    const p = await currentPlayer();
    if (!p) throw new BreakerError(401, 'auth', 'Sign in first.');
    limitAction(p.playerKey);
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new BreakerError(400, 'bad_request', 'Send { type: "answer", pick } | { type: "break", input } | { type: "flee" }.');
    await assertGameOpen(BREAKER.activityId);
    const session = await createBreakerService(defaultDeps()).turn(p.playerKey, parsed.data);
    return NextResponse.json({ session });
  } catch (e) {
    return errorResponse(e);
  }
}

export const POST = actionRoute('breaker', handlePost);
