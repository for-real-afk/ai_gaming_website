import type { Metadata } from 'next';
import { safeNext } from '@/lib/auth';
import { Landing } from './Landing';

export const metadata: Metadata = { title: { absolute: 'AI Week · 7–11 December 2026' } };

/** Signed-out home. Middleware serves this at "/" for visitors without a session . */
export default async function LandingPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const error = typeof sp.error === 'string' ? sp.error : null;
  const next = safeNext(typeof sp.next === 'string' ? sp.next : null);
  return <Landing error={error} next={next} initialMode={sp.mode === 'register' ? 'register' : 'login'} />;
}
