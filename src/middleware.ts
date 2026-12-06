import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { AUTH_COOKIE_OPTIONS, IS_SUPABASE_MODE, isPublicPath } from '@/lib/auth';
import { contentSecurityPolicy, csrfRejection } from '@/lib/webSecurity';
import { isDisabled, refuseDisabled } from '@/lib/disabled';

/**
 * Supabase mode:
 *  - signed out on "/"                          → landing page is served at "/" (rewrite)
 *  - signed out on a protected page             → redirect to "/?next=<path>"
 *  - signed out on a protected API route        → 401 JSON
 *  - "/login", "/register" and "/landing"       → "/" (one front door; ?mode=register opens the register tab)
 * The JWT is verified locally (getClaims against the project's JWKS), so no Auth server call per request.
 * Mock mode: no-op ("/landing" stays reachable for previews).
 */
export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const refused = csrfRejection(request.method, pathname, request.headers.get('origin'), request.headers.get('content-type'), request.nextUrl.origin);
  if (refused) return NextResponse.json({ error: { code: 'forbidden', message: 'Request refused.' } }, { status: 403 });

  // Per-request CSP nonce: Next reads it from the request's CSP header and stamps it on its own scripts.
  const nonce = btoa(crypto.randomUUID());
  const csp = contentSecurityPolicy(nonce);
  request.headers.set('content-security-policy', csp);
  const res = await route(request);
  res.headers.set('content-security-policy', csp);
  return res;
}

async function route(request: NextRequest): Promise<NextResponse> {
  if (!IS_SUPABASE_MODE) return NextResponse.next({ request });
  const { pathname, search } = request.nextUrl;

  if (pathname === '/login' || pathname === '/register' || pathname === '/landing') {
    const url = request.nextUrl.clone();
    url.pathname = '/';
    if (pathname === '/register') url.searchParams.set('mode', 'register');
    return NextResponse.redirect(url);
  }

  let response = NextResponse.next({ request });
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '', process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '', {
    cookieOptions: AUTH_COOKIE_OPTIONS,
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  // getClaims refreshes an expired session (cookies via setAll) and verifies the JWT locally against the JWKS.
  const { data } = await supabase.auth.getClaims();
  // Only allowlisted people can have an account (registration + DB trigger), so a session is enough.
  const signedIn = !!data?.claims.sub;
  // Admin → Users disabled this person: signed out within the flags cache's 5 s (no query on a cache hit).
  if (signedIn && (await isDisabled(data?.claims.email))) return refuseDisabled(request);

  if (signedIn || isPublicPath(pathname)) {
    if (!signedIn && pathname === '/') {
      const url = request.nextUrl.clone();
      url.pathname = '/landing';
      return NextResponse.rewrite(url);
    }
    return response;
  }
  if (pathname.startsWith('/api/')) {
    return NextResponse.json({ error: { code: 'auth', message: 'Sign in first.' } }, { status: 401 });
  }
  const url = request.nextUrl.clone();
  url.pathname = '/';
  url.search = '';
  url.searchParams.set('next', pathname + search);
  return NextResponse.redirect(url);
}

export const config = {
  // Node runtime: the disabled-account check reads app_settings with the service key (lib/flags.ts, 5 s cache).
  runtime: 'nodejs',
  // Everything except build assets, images and fonts.
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|woff2?|ttf|otf)$).*)'],
};
