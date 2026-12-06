import { requireAdmin } from '@/lib/admin/guard';
import { NextResponse } from 'next/server';
import { errorResponse } from '@/lib/breaker/service';
import { currentPlayer } from '@/lib/breaker/team';
import { adoption, adoptionCsv, adoptionDetail, detailCsv } from '@/lib/scans/service';

export const dynamic = 'force-dynamic';

const csv = (body: string, name: string) =>
  new Response(body, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${name}"`, 'cache-control': 'no-store' } });

/** Organisers: per-solution adoption counts · ?solution=<id> every scanner of one solution · &format=csv for either. */
export async function GET(req: Request) {
  try {
    await requireAdmin();
    const p = await currentPlayer();
    const q = new URL(req.url).searchParams;
    const id = q.get('solution');
    const asCsv = q.get('format') === 'csv';
    if (id) {
      const rows = await adoptionDetail(p, id);
      return asCsv ? csv(detailCsv(id, rows), `adoption-${id}.csv`) : NextResponse.json({ rows });
    }
    const rows = await adoption(p);
    return asCsv ? csv(adoptionCsv(rows), 'adoption.csv') : NextResponse.json({ rows });
  } catch (e) {
    return errorResponse(e);
  }
}
