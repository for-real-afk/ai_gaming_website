// Organisers only (§10): Audit log.
import { requireAdminPage } from '@/lib/admin/page-guard';
import type { Metadata } from 'next';
import { AuditLog } from '@/components/admin/Tools';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Audit log' };

export default async function Page() {
  await requireAdminPage();
  return <AuditLog />;
}
