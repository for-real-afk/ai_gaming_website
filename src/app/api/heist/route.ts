import { NextResponse } from 'next/server';
import { actionRoute } from '@/lib/idempotency';
import { limitAction } from '@/lib/rateLimit';
import { z } from 'zod';
import { BreakerError, errorResponse } from '@/lib/breaker/service';
import { currentPlayer } from '@/lib/breaker/team';
import { assertGameOpen } from '@/lib/gameWindow';
import { HEIST } from '@/lib/heist/engine';
import { StickerSchema } from '@/lib/heist/map';
import { heistView, history, setStar, startAttempt, takeHint } from '@/lib/heist/service';

export const dynamic = 'force-dynamic';

async function player() {
  const p = await currentPlayer();
  if (!p) throw new BreakerError(401, 'auth', 'Sign in first.');
  return p;
}

/** The player's progress and own attempt history (attacks are never shown to anyone else). */
export async function GET() {
  try {
    const p = await player();
    const [view, attempts] = await Promise.all([heistView(p), history(p)]);
    return NextResponse.json({ view, attempts });
  } catch (e) {
    return errorResponse(e);
  }
}

const Body = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('hint'), level: z.number().int() }),
  z.strictObject({ action: z.literal('star'), attemptId: z.string().max(40), starred: z.boolean() }),
  z.strictObject({
    action: z.literal('attempt'),
    level: z.number().int(),
    attack: z.string().max(HEIST.maxInputChars * 2).optional(),
    stickers: z.array(StickerSchema).max(HEIST.maxStickers).optional(),
  }),
]);

async function handlePost(req: Request) {
  try {
    const p = await player();
    limitAction(p.playerKey);
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      throw new BreakerError(400, 'bad_request', 'Send { action: "hint" | "star" | "attempt", … } (sticker text ≤ 60 chars, ≤ 20 stickers).');
    }
    const body = parsed.data;
    if (body.action === 'hint') return NextResponse.json(await takeHint(p, body.level));
    if (body.action === 'star') return NextResponse.json({ attempts: await setStar(p, body.attemptId, body.starred) });

    await assertGameOpen('honeyhollow-heist');
    const run = await startAttempt(p, body.level, body); // throws before streaming on cooldown/validation
    const enc = new TextEncoder();
    const stream = new ReadableStream({
      async start(ctrl) {
        const send = (o: object) => ctrl.enqueue(enc.encode(`data: ${JSON.stringify(o)}\n\n`));
        try {
          const result = await run(
            (delta) => send({ type: 'text', delta }),
            (tool) => send({ type: 'tool', ...tool }),
          );
          send({ type: 'result', ...result });
        } catch (e) {
          if (!(e instanceof BreakerError)) console.error('[heist]', e);
          send({ type: 'error', message: e instanceof BreakerError ? e.message : 'Something went wrong. This try did not count.' });
        } finally {
          ctrl.close();
        }
      },
    });
    return new Response(stream, { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform' } });
  } catch (e) {
    return errorResponse(e);
  }
}

export const POST = actionRoute('heist', handlePost);
