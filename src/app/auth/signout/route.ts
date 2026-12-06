import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/** POST only, so a link prefetch can't sign anyone out. Revokes the session and clears the auth cookies server-side. */
export async function POST(request: Request) {
  const supabase = await supabaseServer();
  await supabase.auth.signOut();
  const store = await cookies();
  for (const c of store.getAll()) if (c.name.startsWith('sb-')) store.delete(c.name);
  return NextResponse.redirect(new URL('/', request.url), { status: 303 });
}
