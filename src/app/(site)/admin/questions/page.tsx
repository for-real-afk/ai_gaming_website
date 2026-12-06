// Organisers only (§5): Questions editor.
import { requireAdminPage } from '@/lib/admin/page-guard';
import type { Metadata } from 'next';
import { Questions } from '@/components/admin/Questions';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Questions' };

export default async function Page() {
  await requireAdminPage();
  return <Questions />;
}
