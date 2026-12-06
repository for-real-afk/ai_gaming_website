// Organisers only (§4): Scores.
import { requireAdminPage } from '@/lib/admin/page-guard';
import type { Metadata } from 'next';
import { Scores } from '@/components/admin/Scores';
import { GAMES, getActivity } from '@/lib/event';
import { CHALLENGE_KEYS } from '@/lib/windowEdits';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Scores' };

export default async function Page() {
  await requireAdminPage();
  const games = [...GAMES, ...CHALLENGE_KEYS.map((id) => getActivity(id)!)].map((a) => ({ id: a.id, name: a.name }));
  return <Scores games={games} />;
}
