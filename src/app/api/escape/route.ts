import { NextResponse } from 'next/server';
import { actionRoute } from '@/lib/idempotency';
import { limitAction } from '@/lib/rateLimit';
import { z } from 'zod';
import { BreakerError, errorResponse } from '@/lib/breaker/service';
import { currentPlayer } from '@/lib/breaker/team';
import { graderLog } from '@/lib/escape/grader';
import { assertGameOpen } from '@/lib/gameWindow';
import { answer, getView, hint, playerName, resetSession, start } from '@/lib/escape/service';

export const dynamic = 'force-dynamic';

async function player() {
  const p = await currentPlayer();
  if (!p) throw new BreakerError(401, 'auth', 'Sign in first.');
  return p;
}

/** The player's state (polled). `?log=grader` (dev only) returns every model verdict for review. */
export async function GET(req: Request) {
  try {
    if (new URL(req.url).searchParams.get('log') === 'grader') {
      if (process.env.NODE_ENV === 'production') throw new BreakerError(403, 'forbidden', 'Grader log is dev-only for now.');
      return NextResponse.json({ log: graderLog() });
    }
    const p = await player();
    const [view, me] = await Promise.all([getView(p), playerName(p)]);
    return NextResponse.json({ view, playerName: p.displayName, me });
  } catch (e) {
    return errorResponse(e);
  }
}

const Body = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('start'), total: z.number().int().optional(), room: z.number().int().optional() }),
  z.strictObject({ action: z.literal('answer'), answer: z.string().max(300) }),
  z.strictObject({ action: z.literal('hint') }),
  z.strictObject({ action: z.literal('reset') }),
]);

async function handlePost(req: Request) {
  try {
    const p = await player();
    limitAction(p.playerKey);
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new BreakerError(400, 'bad_request', 'Send { action: "start" | "answer" | "hint" }.');
    const b = parsed.data;
    if (b.action !== 'reset') await assertGameOpen('escape-room');
    switch (b.action) {
      case 'start':
        return NextResponse.json({ view: await start(p, b) });
      case 'answer':
        return NextResponse.json(await answer(p, b.answer));
      case 'hint':
        return NextResponse.json(await hint(p));
      case 'reset':
        await resetSession(p);
        return NextResponse.json({ ok: true });
    }
  } catch (e) {
    return errorResponse(e);
  }
}

export const POST = actionRoute('escape', handlePost);
