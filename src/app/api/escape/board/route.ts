import { NextResponse } from 'next/server';
import { errorResponse } from '@/lib/breaker/service';
import { IS_SUPABASE, signedInEmail } from '@/lib/breaker/team';
import { escapeBoard } from '@/lib/escape/service';

export const dynamic = 'force-dynamic';

/** Every player's room progress for the venue screen. No questions or answers. */
export async function GET() {
  try {
    if (IS_SUPABASE && !(await signedInEmail())) {
      return NextResponse.json({ error: { code: 'auth', message: 'Sign in first.' } }, { status: 401 });
    }
    return NextResponse.json({ board: await escapeBoard() });
  } catch (e) {
    return errorResponse(e);
  }
}
