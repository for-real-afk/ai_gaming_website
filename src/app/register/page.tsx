import { redirect } from 'next/navigation';
import { IS_SUPABASE_MODE } from '@/lib/auth';

/** Register lives on the landing page's second tab. (Middleware already redirects in Supabase mode.) */
export default function RegisterRedirect() {
  redirect(IS_SUPABASE_MODE ? '/?mode=register' : '/landing?mode=register');
}
