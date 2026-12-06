// Organisers only: Games (state, windows in IST, dry run, reset a run).
import { requireAdminPage } from '@/lib/admin/page-guard';
import type { Metadata } from 'next';
import { GameControl } from '@/components/admin/GameControl';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Games' };

export default async function Page() {
  await requireAdminPage();
  return <GameControl />;
}
