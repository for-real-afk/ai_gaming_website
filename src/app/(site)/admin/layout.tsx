import type { Metadata } from 'next';
import { requireAdminPage } from '@/lib/admin/page-guard';

/** §8: never indexed (and the app has no sitemap). */
export const metadata: Metadata = { robots: { index: false, follow: false } };

/** Guards every /admin page on the server (each page checks again; layouts alone don't cover direct RSC requests). */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdminPage();
  return children;
}
