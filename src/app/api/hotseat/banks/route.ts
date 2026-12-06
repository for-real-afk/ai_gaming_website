import { requireAdmin, requireAdminWrite } from '@/lib/admin/guard';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { audit } from '@/lib/audit';
import { BreakerError, errorResponse } from '@/lib/breaker/service';
import { importBank } from '@/lib/hotseat/bank';
import { hotSeatStore } from '@/lib/hotseat/store';

export const dynamic = 'force-dynamic';

/** 1 MB is ~3,000 questions; anything bigger is a mistake. */
const MAX_UPLOAD_CHARS = 1_000_000;

const organiser = requireAdmin;

/** Every bank version + which one is active. */
export async function GET() {
  try {
    await organiser();
    const store = hotSeatStore();
    const [banks, activeId] = await Promise.all([store.listBanks(), store.activeBankId()]);
    return NextResponse.json({ banks, activeId });
  } catch (e) {
    return errorResponse(e);
  }
}

const Body = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('preview'), format: z.enum(['csv', 'json']), text: z.string().max(MAX_UPLOAD_CHARS) }),
  z.strictObject({ action: z.literal('import'), format: z.enum(['csv', 'json']), text: z.string().max(MAX_UPLOAD_CHARS), name: z.string().trim().min(1).max(80) }),
  z.strictObject({ action: z.literal('activate'), id: z.string().min(1).max(80) }),
]);

/** preview (validation report, nothing saved) · import (new bank version; not active until you switch) · activate. */
export async function POST(req: Request) {
  try {
    const p = await requireAdminWrite();
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new BreakerError(400, 'bad_request', 'Send { action: preview | import | activate, … }.');
    const body = parsed.data;
    const store = hotSeatStore();

    if (body.action === 'activate') {
      if (!(await store.getBank(body.id))) throw new BreakerError(404, 'no_bank', 'No bank with that id.');
      await store.setActiveBank(body.id, p.email ?? p.playerKey);
      await audit(p.email ?? p.playerKey, 'bank.activate', body.id);
      return NextResponse.json({ activeId: body.id });
    }

    const report = importBank(body.text, body.format);
    if (body.action === 'preview') return NextResponse.json({ report });
    if (report.errors.length) throw new BreakerError(422, 'invalid', `Fix ${report.errors.length} error${report.errors.length > 1 ? 's' : ''} first.`);
    const bank = await store.createBank(body.name, report.questions, p.email ?? p.playerKey);
    await audit(p.email ?? p.playerKey, 'bank.import', bank.id, { name: body.name, questions: report.questions.length });
    return NextResponse.json({ bank, report });
  } catch (e) {
    return errorResponse(e);
  }
}
