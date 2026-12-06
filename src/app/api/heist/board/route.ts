import { NextResponse } from 'next/server';
import { errorResponse } from '@/lib/breaker/service';
import { IS_SUPABASE, signedInEmail } from '@/lib/breaker/team';
import { heistBoard } from '@/lib/heist/service';

export const dynamic = 'force-dynamic';

/** Every player's Honey Map pieces for the venue screen. No attacks, no replies. */
export async function GET() {
  try {
    if (IS_SUPABASE && !(await signedInEmail())) {
      return NextResponse.json({ error: { code: 'auth', message: 'Sign in first.' } }, { status: 401 });
    }
    return NextResponse.json({ board: await heistBoard() });
  } catch (e) {
    return errorResponse(e);
  }
}
