import { NextResponse } from 'next/server';
import { actionRoute } from '@/lib/idempotency';
import { limitAction } from '@/lib/rateLimit';
import { BreakerError, createBreakerService, defaultDeps, errorResponse } from '@/lib/breaker/service';
import { currentPlayer } from '@/lib/breaker/team';
import { assertGameOpen } from '@/lib/gameWindow';

export const dynamic = 'force-dynamic';

async function handlePost() {
  try {
    const p = await currentPlayer();
    if (!p) throw new BreakerError(401, 'auth', 'Sign in first.');
    limitAction(p.playerKey);
    await assertGameOpen('agent-breaker');
    const session = await createBreakerService(defaultDeps()).hint(p.playerKey);
    return NextResponse.json({ session });
  } catch (e) {
    return errorResponse(e);
  }
}

export const POST = actionRoute('breaker', handlePost);
