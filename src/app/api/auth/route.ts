import { NextResponse } from 'next/server';
import { z } from 'zod';
import { BreakerError, errorResponse } from '@/lib/breaker/service';
import { PASSWORD_MAX, login, register } from '@/lib/people/auth';

export const dynamic = 'force-dynamic';

const Body = z.strictObject({
  action: z.enum(['register', 'login']),
  email: z.string().max(254),
  password: z.string().max(PASSWORD_MAX * 4),
  next: z.string().max(512).nullable().optional(),
});

/** Email + password: register (allowlisted emails only) or sign in. Sets the session cookies; returns where to go next. */
export async function POST(req: Request) {
  try {
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new BreakerError(400, 'bad_request', 'Enter your email and password.');
    const { action, email, password, next } = parsed.data;
    const clientKey = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
    const result = await (action === 'register' ? register : login)({ email, password, next: next ?? null }, clientKey);
    return NextResponse.json(result);
  } catch (e) {
    return errorResponse(e);
  }
}
