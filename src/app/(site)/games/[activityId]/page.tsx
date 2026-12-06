import { notFound } from 'next/navigation';
import { GameView } from '@/components/views/GameView';
import { getActivity } from '@/lib/event';

// Rendered per request (no generateStaticParams): static HTML can't carry the per-request CSP nonce, so its scripts would be blocked.

export default async function GamePage({ params }: { params: Promise<{ activityId: string }> }) {
  const activity = getActivity((await params).activityId);
  if (!activity?.isScored) notFound();
  return <GameView activityId={activity.id} />;
}
