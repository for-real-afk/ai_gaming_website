import { NextResponse } from 'next/server';
import { z } from 'zod';
import { BreakerError, errorResponse } from '@/lib/breaker/service';
import { clientIp } from '@/lib/rateLimit';
import { SCAN_CHOICES, SCAN_COMMENT_MAX } from '@/lib/scans/model';
import { submitScan } from '@/lib/scans/service';

export const dynamic = 'force-dynamic';

const Body = z.strictObject({
  solutionId: z.string().max(40),
  token: z.string().max(100),
  email: z.string().max(254),
  choice: z.enum(SCAN_CHOICES),
  comment: z.string().max(SCAN_COMMENT_MAX).default(''),
  key: z.string().min(8).max(64),
});

/** Public (no login): a lead/manager/director/VP records their adoption choice after a booth presentation. */
export async function POST(req: Request) {
  try {
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new BreakerError(400, 'bad_request', 'Enter your work email and pick an option.');
    return NextResponse.json(await submitScan(parsed.data, clientIp(req)));
  } catch (e) {
    return errorResponse(e);
  }
}
