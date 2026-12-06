// Organisers only (§10): Unmapped.
import { requireAdminPage } from '@/lib/admin/page-guard';
import type { Metadata } from 'next';
import { Unmapped } from '@/components/admin/Tools';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Unmapped' };

export default async function Page() {
  await requireAdminPage();
  return <Unmapped />;
}
