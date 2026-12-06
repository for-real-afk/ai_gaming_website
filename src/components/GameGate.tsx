'use client';
// Shows the game only inside its window (21:30 → 16:00 next day). The server enforces the same rule.
import Link from 'next/link';
import type { ReactNode } from 'react';
import { getActivity, weekMinutes, windowState } from '@/lib/event';
import { useIstNow } from '@/lib/useIstNow';
import { withWindow, type WindowEdits } from '@/lib/windowEdits';
import { windowLabel } from './day/DayGames';

export function GameGate({ activityId, enforced, override = null, windows, children }: { activityId: string; enforced: boolean; override?: 'open' | 'closed' | null; windows?: WindowEdits; children: ReactNode }) {
  const now = useIstNow(15_000);
  const base = getActivity(activityId);
  const a = base && withWindow(base, windows);
  if (!a || override === 'open') return <>{children}</>;
  if (override === 'closed')
    return (
      <div className="rounded-2xl border border-line px-6 py-10 text-center">
        <p className="text-2xl font-semibold">Closed for now</p>
        <p className="mt-2 text-muted">The organisers have paused {a.name}. Check back soon.</p>
      </div>
    );
  if (!enforced) {
    return (
      <>
        <p className="mb-4 rounded-lg border border-dashed border-line px-3 py-2 text-xs text-muted">Testing mode: game windows are off, so you can play any time.</p>
        {children}
      </>
    );
  }
  if (!now) return <p className="p-6 text-muted">Checking the game window…</p>;
  const at = weekMinutes(now);
  const w = windowState(a, at);
  if (w === 'open') return <>{children}</>;
  return (
    <div className="rounded-2xl border border-line px-6 py-10 text-center">
      <p className="text-2xl font-semibold">{windowLabel(a, at).text}</p>
      <p className="mt-2 text-muted">{w === 'before' ? 'Game nights open at 9:30 pm and stay open until 4:00 pm the next day. Play solo, from your desk.' : 'This game night is over.'}</p>
      <Link href={`/games/${a.id}`} className="mt-4 inline-flex font-medium underline underline-offset-4">
        {w === 'closed' ? 'See results' : 'See the standings'}
      </Link>
    </div>
  );
}
