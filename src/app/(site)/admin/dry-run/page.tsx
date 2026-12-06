// Organisers only (§11): Dry run and reset for go-live.
import { requireAdminPage } from '@/lib/admin/page-guard';
import type { Metadata } from 'next';
import { DryRun } from '@/components/admin/Tools';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Dry run' };

export default async function Page() {
  await requireAdminPage();
  return <DryRun />;
}
