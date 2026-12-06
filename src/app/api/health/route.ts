// Liveness: the process is up. Never touches the database, so a Supabase outage can't make Cloud Run restart us.
export const dynamic = 'force-dynamic';

export function GET() {
  return Response.json({ ok: true }, { headers: { 'cache-control': 'no-store' } });
}
