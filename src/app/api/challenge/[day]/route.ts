import { NextResponse } from 'next/server';
import { actionRoute } from '@/lib/idempotency';
import { limitAction } from '@/lib/rateLimit';
import { z } from 'zod';
import { BreakerError, errorResponse } from '@/lib/breaker/service';
import { currentPlayer } from '@/lib/breaker/team';
import { answerQuestion, dayState, serverNow } from '@/lib/challenge/service';

export const dynamic = 'force-dynamic';

async function player() {
  const p = await currentPlayer();
  if (!p) throw new BreakerError(401, 'auth', 'Sign in first.');
  return p;
}

const dayOf = (raw: string) => {
  const day = Number(raw);
  if (!Number.isInteger(day)) throw new BreakerError(400, 'bad_day', 'There is no challenge that day.');
  return day;
};

/** locked | ready | playing (current question, no answer) | results | closed (answers, once the window has closed). */
export async function GET(req: Request, { params }: { params: Promise<{ day: string }> }) {
  try {
    const { day } = await params;
    return NextResponse.json(await dayState(await player(), dayOf(day), serverNow(new URL(req.url).searchParams)));
  } catch (e) {
    return errorResponse(e);
  }
}

const Answer = z.strictObject({ questionId: z.string().min(1).max(20), answer: z.string().max(40).nullable() });

/** Answer the current question (null = time ran out). Timing and scoring are decided here, on the server clock. */
async function handlePost(req: Request, { params }: { params: Promise<{ day: string }> }) {
  try {
    const p = await player();
    limitAction(p.playerKey);
    const { day } = await params;
    const parsed = Answer.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new BreakerError(400, 'bad_request', 'Send { questionId, answer }.');
    return NextResponse.json(await answerQuestion(p, dayOf(day), parsed.data.questionId, parsed.data.answer));
  } catch (e) {
    return errorResponse(e);
  }
}

export const POST = actionRoute('challenge', handlePost);
