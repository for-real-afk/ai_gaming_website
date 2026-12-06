// Organisers only (§10): Score adjustments.
import { requireAdminPage } from '@/lib/admin/page-guard';
import type { Metadata } from 'next';
import { Adjustments } from '@/components/admin/Tools';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Score adjustments' };

export default async function Page() {
  await requireAdminPage();
  return <Adjustments />;
}
