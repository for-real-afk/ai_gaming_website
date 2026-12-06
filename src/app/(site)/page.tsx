import { Home } from '@/components/views/Home';
import { istNowWith } from '@/lib/event';

// Rendered per request so the server's IST time (and ?t= / ?date= previews) is in the HTML.
export const dynamic = 'force-dynamic';

export default async function HomePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = await searchParams;
  return <Home initialNow={istNowWith({ get: (k) => (typeof q[k] === 'string' ? q[k] : null) })} />;
}
