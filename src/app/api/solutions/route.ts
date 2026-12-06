import { NextResponse } from 'next/server';
import { z } from 'zod';
import { BreakerError, errorResponse } from '@/lib/breaker/service';
import { currentPlayer } from '@/lib/breaker/team';
import { CREATION_DESCRIPTION_MAX, myCreations, submitCreation } from '@/lib/creations/service';
import { SOLUTION_TOOLS } from '@/lib/points';

export const dynamic = 'force-dynamic';

const Body = z.strictObject({
  name: z.string().max(200).default(''),
  team: z.string().max(200).default(''),
  manager: z.string().max(200).default(''),
  description: z.string().max(CREATION_DESCRIPTION_MAX),
  tool: z.enum(SOLUTION_TOOLS),
  link: z.string().max(1000).default(''),
  key: z.string().min(8).max(64),
});

/** Signed in: HRMS prefill + your logged solutions. */
export async function GET() {
  try {
    return NextResponse.json(await myCreations(await currentPlayer()));
  } catch (e) {
    return errorResponse(e);
  }
}

/** Signed in: log a solution you built with AI. */
export async function POST(req: Request) {
  try {
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new BreakerError(400, 'bad_request', 'Describe what you built and pick the tool.');
    return NextResponse.json({ creation: await submitCreation(await currentPlayer(), parsed.data) });
  } catch (e) {
    return errorResponse(e);
  }
}
