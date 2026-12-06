'use client';
// Client side of the daily challenge: the summary hook and the preview (mock) ladder sync.
import { useCallback, useEffect, useState } from 'react';
import type { ChallengeSummary, DayStatus, DaySummary } from '@/lib/challenge/shared';
import { DATA_SOURCE } from '@/lib/data';
import { DEMO_ME } from '@/lib/demo/seed';
import { recordChallenge } from '@/lib/demo/store';

/** Pass the page's ?date= / ?t= preview overrides through to the API (ignored in production). */
export const previewQuery = () => (typeof window === 'undefined' ? '' : window.location.search);

/** Preview only: the server's mock store holds your attempts; copy finished scores into the demo ladder. */
export function syncMockScore(day: number, score: number | null): void {
  if (DATA_SOURCE === 'mock' && score !== null) recordChallenge(day, DEMO_ME, score);
}

export function useChallengeSummary(): { summary: ChallengeSummary | null; error: boolean; reload: () => void } {
  const [summary, setSummary] = useState<ChallengeSummary | null>(null);
  const [error, setError] = useState(false);
  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/challenge${previewQuery()}`, { cache: 'no-store' });
      if (!res.ok) throw new Error(String(res.status));
      const next = (await res.json()) as ChallengeSummary;
      next.days.forEach((d) => d.status === 'done' && syncMockScore(d.day, d.score));
      setSummary(next);
      setError(false);
    } catch {
      setError(true);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  return { summary, error, reload: () => void load() };
}

/** The status right now: a locked card unlocks (and an open one closes) without a refetch as the clock moves. */
export function liveStatus(d: DaySummary, at: number): DayStatus {
  if (d.status === 'locked' && at >= d.unlockAt) return at < d.closeAt ? 'open' : 'closed';
  if (d.status === 'open' && at >= d.closeAt) return 'closed';
  return d.status;
}

/** Mounted once in the site layout (preview only) so the ladder includes your challenge points on every page. */
export function ChallengeMockSync() {
  useChallengeSummary();
  return null;
}
