import { requireAdmin, requireAdminWrite } from '@/lib/admin/guard';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { exportCsv, listRuns, playerDetail, recompute, reconcile, voidRun } from '@/lib/admin/scores';
import { resetRun } from '@/lib/admin/tools';
import { BreakerError, errorResponse } from '@/lib/breaker/service';

export const dynamic = 'force-dynamic';

const Email = z.string().trim().min(3).max(254);
const Game = z.string().trim().min(1).max(64);
const Reason = z.string().trim().min(3, 'Give a reason.').max(300);

/** Admin → Scores reads: ?view=runs&activityId=&player=&test=1 | view=player&email= | view=reconcile | export=runs|ledger */
export async function GET(req: Request) {
  try {
    const p = await requireAdmin();
    const q = new URL(req.url).searchParams;
    const what = q.get('export');
    if (what === 'runs' || what === 'ledger') {
      const csv = await exportCsv(p, what);
      return new NextResponse(csv, {
        headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="aiweek-${what}.csv"`, 'cache-control': 'no-store' },
      });
    }
    switch (q.get('view')) {
      case 'runs':
        return NextResponse.json({
          rows: await listRuns(p, { activityId: (q.get('activityId') ?? '').slice(0, 64) || null, player: (q.get('player') ?? '').slice(0, 254) || null, includeTest: q.get('test') === '1' }),
        });
      case 'player': {
        const email = Email.safeParse(q.get('email'));
        if (!email.success) throw new BreakerError(400, 'bad_request', 'Which player?');
        return NextResponse.json(await playerDetail(p, email.data));
      }
      case 'reconcile':
        return NextResponse.json({ rows: await reconcile(p) });
      default:
        throw new BreakerError(400, 'view', 'Unknown view.');
    }
  } catch (e) {
    return errorResponse(e);
  }
}

const Body = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('void'), activityId: Game, player: Email, void: z.boolean(), reason: Reason }),
  z.strictObject({ action: z.literal('replay'), activityId: Game, player: Email, reason: Reason }),
  z.strictObject({ action: z.literal('recompute') }),
]);

/** void / un-void a run · allow a replay (tools.ts resetRun) · recompute. Adjustments: /api/admin/tools action adjust. */
export async function POST(req: Request) {
  try {
    const p = await requireAdminWrite();
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new BreakerError(400, 'bad_request', 'Bad request.');
    const b = parsed.data;
    if (b.action === 'void') return NextResponse.json(await voidRun(p, b.activityId, b.player, b.void, b.reason));
    if (b.action === 'replay') {
      await resetRun(p, b.activityId, b.player, b.reason);
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ rows: await recompute(p) });
  } catch (e) {
    return errorResponse(e);
  }
}
