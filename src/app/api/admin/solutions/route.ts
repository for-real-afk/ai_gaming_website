import { requireAdmin, requireAdminWrite } from '@/lib/admin/guard';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { audit } from '@/lib/audit';
import { BreakerError, errorResponse } from '@/lib/breaker/service';
import { currentPlayer } from '@/lib/breaker/team';
import { SOLUTIONS_CSV_TEMPLATE, SOLUTION_COLUMNS } from '@/lib/scans/model';
import { qrPng, qrSvg, qrZip, scanUrl } from '@/lib/scans/qr';
import { adminSolutions, baselineStatus, importSolutions, saveSolution, setBaseline, solutionsForQr } from '@/lib/scans/service';

export const dynamic = 'force-dynamic';

/** Where QR codes point. APP_URL pins it (e.g. the production domain while testing on a preview). */
const origin = (req: Request) => (process.env.APP_URL || process.env.NEXT_PUBLIC_SITE_URL || new URL(req.url).origin).replace(/\/$/, '');
const file = (body: BodyInit, type: string, name: string) =>
  new Response(body, { headers: { 'content-type': type, 'content-disposition': `attachment; filename="${name}"`, 'cache-control': 'no-store' } });

/**
 * GET: the list (JSON) · ?qr=<id>&format=png|svg one QR code · ?zip=1 every QR code · ?template=1 the CSV template.
 */
export async function GET(req: Request) {
  try {
    await requireAdmin();
    const p = await currentPlayer();
    const q = new URL(req.url).searchParams;
    if (q.get('template')) {
      if (!p?.isAdmin) throw new BreakerError(403, 'admin', 'Organisers only.');
      return file(SOLUTIONS_CSV_TEMPLATE, 'text/csv; charset=utf-8', 'solutions-template.csv');
    }
    const id = q.get('qr');
    if (id) {
      const [s] = await solutionsForQr(p, id);
      const url = scanUrl(origin(req), s);
      return q.get('format') === 'svg'
        ? file(qrSvg(url, s.name), 'image/svg+xml', `qr-${s.id}.svg`)
        : file(Buffer.from(qrPng(url, s.name)), 'image/png', `qr-${s.id}.png`);
    }
    if (q.get('zip')) return file(Buffer.from(qrZip(origin(req), await solutionsForQr(p))), 'application/zip', 'ai-week-qr-codes.zip');
    return NextResponse.json({ solutions: await adminSolutions(p), baseline: await baselineStatus(p), origin: origin(req) });
  } catch (e) {
    return errorResponse(e);
  }
}

const Solution = z.record(z.enum(SOLUTION_COLUMNS), z.string().max(400));
const Body = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('save'), editing: z.string().max(40).nullable(), solution: Solution }),
  z.strictObject({ action: z.literal('import'), text: z.string().max(1_000_000) }),
  z.strictObject({ action: z.literal('baseline'), on: z.boolean() }),
]);

export async function POST(req: Request) {
  try {
    await requireAdminWrite();
    const p = await currentPlayer();
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new BreakerError(400, 'bad_request', 'Send { action: save | import | baseline, … }.');
    const body = parsed.data;
    const actor = p?.email ?? p?.playerKey ?? '';
    if (body.action === 'import') {
      const out = await importSolutions(p, body.text);
      await audit(actor, 'solutions.import', null);
      return NextResponse.json(out);
    }
    if (body.action === 'baseline') {
      const baseline = await setBaseline(p, body.on);
      await audit(actor, 'solutions.baseline', null, { on: body.on });
      return NextResponse.json({ baseline });
    }
    const solution = await saveSolution(p, body.solution, body.editing);
    await audit(actor, body.editing ? 'solutions.edit' : 'solutions.add', solution.id, { name: solution.name });
    return NextResponse.json({ solution });
  } catch (e) {
    return errorResponse(e);
  }
}
