// Organisers only: Adoption (§6).
import { requireAdminPage } from '@/lib/admin/page-guard';
import type { Metadata } from 'next';
import { Adoption } from '@/components/admin/Adoption';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Adoption' };

export default async function AdoptionPage() {
  await requireAdminPage();
  return <Adoption />;
}
