// Organisers only: Solutions and QR codes (§6).
import { requireAdminPage } from '@/lib/admin/page-guard';
import type { Metadata } from 'next';
import { Solutions } from '@/components/admin/Solutions';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Solutions and QR codes' };

export default async function SolutionsPage() {
  await requireAdminPage();
  return <Solutions />;
}
