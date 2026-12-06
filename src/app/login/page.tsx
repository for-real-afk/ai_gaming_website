import { redirect } from 'next/navigation';
import { IS_SUPABASE_MODE } from '@/lib/auth';

/** One front door: the landing page at "/". (Middleware already redirects in Supabase mode.) */
export default async function LoginRedirect({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const qs = new URLSearchParams(Object.entries(sp).flatMap(([k, v]) => (typeof v === 'string' ? [[k, v]] : []))).toString();
  redirect(`${IS_SUPABASE_MODE ? '/' : '/landing'}${qs ? `?${qs}` : ''}`);
}
