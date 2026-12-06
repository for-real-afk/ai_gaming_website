// Organisers only: Solutions log (§7): filter, reject with a reason, change the tool, CSV export.
import { requireAdminPage } from '@/lib/admin/page-guard';
import type { Metadata } from 'next';
import { SolutionsLog } from '@/components/admin/SolutionsLog';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Solutions log' };

export default async function SolutionsLogPage() {
  await requireAdminPage();
  return <SolutionsLog />;
}
