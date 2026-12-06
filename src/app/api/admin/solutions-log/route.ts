import { requireAdmin, requireAdminWrite } from '@/lib/admin/guard';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { audit } from '@/lib/audit';
import { BreakerError, errorResponse } from '@/lib/breaker/service';
import { currentPlayer } from '@/lib/breaker/team';
import { adminCreations, creationsCsv, rejectCreation, restoreCreation, setCreationTool } from '@/lib/creations/service';
import { SOLUTION_TOOLS } from '@/lib/points';

export const dynamic = 'force-dynamic';

/** Organisers: the Solutions log. Filters ?vp=<email|unmapped>&tool=&from=YYYY-MM-DD&to=YYYY-MM-DD · &format=csv. */
export async function GET(req: Request) {
  try {
    await requireAdmin();
    const q = new URL(req.url).searchParams;
    const f = { vp: q.get('vp') || undefined, tool: q.get('tool') || undefined, from: q.get('from') || undefined, to: q.get('to') || undefined };
    const out = await adminCreations(await currentPlayer(), f);
    if (q.get('format') !== 'csv') return NextResponse.json(out);
    return new Response(creationsCsv(out.rows), {
      headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="solutions-log.csv"', 'cache-control': 'no-store' },
    });
  } catch (e) {
    return errorResponse(e);
  }
}

const Body = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('reject'), id: z.string().max(64), reason: z.string().max(400) }),
  z.strictObject({ action: z.literal('restore'), id: z.string().max(64) }),
  z.strictObject({ action: z.literal('tool'), id: z.string().max(64), tool: z.enum(SOLUTION_TOOLS) }),
]);

export async function POST(req: Request) {
  try {
    await requireAdminWrite();
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new BreakerError(400, 'bad_request', 'Bad request.');
    const p = await currentPlayer();
    const b = parsed.data;
    if (b.action === 'reject') await rejectCreation(p, b.id, b.reason);
    else if (b.action === 'restore') await restoreCreation(p, b.id);
    else await setCreationTool(p, b.id, b.tool);
    await audit(p?.email ?? p?.playerKey ?? '', `solution_log.${b.action}`, b.id, b.action === 'reject' ? { reason: b.reason } : b.action === 'tool' ? { tool: b.tool } : {});
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
