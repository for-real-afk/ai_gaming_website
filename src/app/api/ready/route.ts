// Readiness: 200 only if Supabase answers a one-row read within 1 s. Used by the deploy smoke test.
import { serviceClient } from '@/lib/breaker/store-supabase';

export const dynamic = 'force-dynamic';
const READY_TIMEOUT_MS = 1_000;

export async function GET() {
  const headers = { 'cache-control': 'no-store' };
  // Which data set this instance serves (scripts/smoke-staging.ts refuses unless it says staging).
  const dataEnv = process.env.DATA_ENV === 'staging' ? 'staging' : 'prod';
  if (process.env.NEXT_PUBLIC_DATA_SOURCE !== 'supabase') return Response.json({ ok: true, db: 'mock', dataEnv }, { headers });
  const started = Date.now();
  try {
    const { error } = await serviceClient().from('app_settings').select('id').limit(1).abortSignal(AbortSignal.timeout(READY_TIMEOUT_MS));
    if (error) throw new Error(error.message);
    return Response.json({ ok: true, db: 'up', dataEnv, ms: Date.now() - started }, { headers });
  } catch (e) {
    console.error(JSON.stringify({ evt: 'ready', ok: false, ms: Date.now() - started, err: (e as Error).message }));
    return Response.json({ ok: false, db: 'down' }, { status: 503, headers });
  }
}
