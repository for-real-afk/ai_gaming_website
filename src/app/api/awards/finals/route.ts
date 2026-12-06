import { NextResponse } from 'next/server';
import { BreakerError, errorResponse } from '@/lib/breaker/service';
import { serviceClient } from '@/lib/breaker/store-supabase';
import { IS_SUPABASE } from '@/lib/breaker/team';

export const dynamic = 'force-dynamic';

// Organisers flip awards to final once, at the ceremony: one read per instance per minute is plenty.
const TTL_MS = 60_000;
let shared: { at: number; ids: Promise<string[]> } | null = null;

async function load(): Promise<string[]> {
  const { data, error } = await serviceClient().from('awards').select('id').eq('is_final', true);
  if (error) throw new Error(`awards: ${error.message}`);
  return (data ?? []).map((r) => r.id as string);
}

/** Award ids with is_final = true. */
export async function GET() {
  try {
    if (!IS_SUPABASE) throw new BreakerError(404, 'mock', 'Mock mode keeps awards in the browser.');
    if (!shared || Date.now() - shared.at > TTL_MS) {
      const ids = load();
      shared = { at: Date.now(), ids };
      ids.catch(() => (shared = null));
    }
    return NextResponse.json(await shared.ids, { headers: { 'cache-control': 'public, max-age=30' } });
  } catch (e) {
    return errorResponse(e);
  }
}
