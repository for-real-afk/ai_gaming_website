import { NextResponse } from 'next/server';
import { createBreakerService, defaultDeps, errorResponse } from '@/lib/breaker/service';
import { IS_SUPABASE, signedInEmail } from '@/lib/breaker/team';

export const dynamic = 'force-dynamic';

/** Every player's guardian HP for the live board and results screen. No inputs, no secrets. */
export async function GET() {
  try {
    if (IS_SUPABASE && !(await signedInEmail())) {
      return NextResponse.json({ error: { code: 'auth', message: 'Sign in first.' } }, { status: 401 });
    }
    const board = await createBreakerService(defaultDeps()).board();
    return NextResponse.json({ board });
  } catch (e) {
    return errorResponse(e);
  }
}
