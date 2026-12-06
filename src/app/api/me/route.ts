import { NextResponse } from 'next/server';
import { BreakerError, errorResponse } from '@/lib/breaker/service';
import { serviceClient } from '@/lib/breaker/store-supabase';
import { IS_SUPABASE, signedInEmail } from '@/lib/breaker/team';
import { publicId } from '@/lib/publicId';

export const dynamic = 'force-dynamic';

/** The signed-in person's profile for the client (replaces the browser's my_profile RPC, so pages ship no supabase-js). */
export async function GET() {
  try {
    if (!IS_SUPABASE) throw new BreakerError(404, 'mock', 'Mock mode reads the demo person in the browser.');
    const email = await signedInEmail();
    if (!email) throw new BreakerError(401, 'auth', 'Sign in first.');
    const { data, error } = await serviceClient().from('profiles').select('email, display_name, avatar_id, team_id').eq('email', email).maybeSingle();
    if (error) throw new Error(`profiles: ${error.message}`);
    if (!data) throw new BreakerError(404, 'no_profile', 'No profile yet.');
    return NextResponse.json(
      { id: publicId(data.email), email: data.email, name: data.display_name ?? data.email, avatarId: data.avatar_id ?? 0, teamId: data.team_id ?? null },
      { headers: { 'cache-control': 'private, max-age=60' } },
    );
  } catch (e) {
    return errorResponse(e);
  }
}
