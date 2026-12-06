import 'server-only';
// Disabled accounts lose access within seconds. Admin → Users keeps app_settings.flags.disabled (the list of disabled
// emails) in step with people.disabled; middleware and currentPlayer read it through the 5 s flags cache, so a cache
// hit costs no query. The Auth ban (lib/admin/users.ts) stops token refresh; this stops the token still in hand.
import { NextResponse, type NextRequest } from 'next/server';
import { AUTH_COOKIE_OPTIONS, DISABLED_MESSAGE } from '@/lib/auth';
import { getFlags } from '@/lib/flags';

export async function isDisabled(email: unknown): Promise<boolean> {
  if (typeof email !== 'string' || !email) return false;
  return (await getFlags()).disabled?.includes(email.toLowerCase()) ?? false;
}

/** Signs a disabled user out of this browser (drops the Supabase session cookies) and says why. */
export function refuseDisabled(request: NextRequest): NextResponse {
  const res = request.nextUrl.pathname.startsWith('/api/')
    ? NextResponse.json({ error: { code: 'disabled', message: DISABLED_MESSAGE } }, { status: 403 })
    : NextResponse.redirect(new URL('/?error=disabled', request.url));
  for (const c of request.cookies.getAll()) if (c.name.startsWith('sb-')) res.cookies.set(c.name, '', { ...AUTH_COOKIE_OPTIONS, maxAge: 0 });
  return res;
}
