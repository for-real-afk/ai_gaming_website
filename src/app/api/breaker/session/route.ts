import { requireAdminWrite } from '@/lib/admin/guard';
import { audit } from '@/lib/audit';
import { actionRoute } from '@/lib/idempotency';
import { limitAction } from '@/lib/rateLimit';
import { NextResponse } from 'next/server';
import { BreakerError, createBreakerService, defaultDeps, errorResponse } from '@/lib/breaker/service';
import { currentPlayer } from '@/lib/breaker/team';
import { assertGameOpen } from '@/lib/gameWindow';

export const dynamic = 'force-dynamic';

async function player() {
  const p = await currentPlayer();
  if (!p) throw new BreakerError(401, 'auth', 'Sign in first.');
  return p;
}

/** The player's own session (null if not started). */
export async function GET() {
  try {
    const p = await player();
    const session = await createBreakerService(defaultDeps()).getView(p.playerKey);
    return NextResponse.json({ player: { key: p.playerKey, name: p.displayName }, session, isAdmin: p.isAdmin });
  } catch (e) {
    return errorResponse(e);
  }
}

/** Start (or resume) the player's single session. */
async function handlePost() {
  try {
    const p = await player();
    limitAction(p.playerKey);
    await assertGameOpen('agent-breaker');
    const session = await createBreakerService(defaultDeps()).start(p.playerKey);
    return NextResponse.json({ player: { key: p.playerKey, name: p.displayName }, session, isAdmin: p.isAdmin });
  } catch (e) {
    return errorResponse(e);
  }
}

/** Admin reset: ?player=<key> (lowercase email; defaults to self). */
export async function DELETE(req: Request) {
  try {
    const p = await requireAdminWrite();
    const key = new URL(req.url).searchParams.get('player')?.trim().toLowerCase() || p.playerKey;
    await createBreakerService(defaultDeps()).reset(key);
    await audit(p.email ?? p.playerKey, 'game.reset_run', key, { game: 'agent-breaker', via: 'DELETE /api/breaker/session' });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}

export const POST = actionRoute('breaker', handlePost);
