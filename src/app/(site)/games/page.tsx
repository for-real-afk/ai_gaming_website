'use client';
// §1 Games: every game's state from the windows config, with a link to its leaderboard.
import { GamesGrid } from '@/components/games/GameCards';
import { weekMinutes } from '@/lib/event';
import { useIstNow } from '@/lib/useIstNow';

export default function GamesPage() {
  const now = useIstNow();
  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">Games</h1>
      <p className="mt-2 text-muted">Four games, one a night. Each opens at 21:30 and stays open until 16:00 the next day.</p>
      <div className="mt-6">{now ? <GamesGrid at={weekMinutes(now)} /> : <div aria-hidden className="h-64 animate-pulse rounded-2xl bg-surface" />}</div>
    </div>
  );
}
