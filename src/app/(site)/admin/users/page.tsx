// Organisers only (§10): Users.
import { requireAdminPage } from '@/lib/admin/page-guard';
import type { Metadata } from 'next';
import { Users } from '@/components/admin/Users';
import { ROLE_LEVELS } from '@/lib/people/model';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Users' };

export default async function Page() {
  await requireAdminPage();
  return <Users roleLevels={ROLE_LEVELS} />;
}
