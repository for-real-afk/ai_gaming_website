'use client';
// Profile streak row: one dot per challenge day (✓ done / missed / upcoming), points per day and the total.
import Link from 'next/link';
import type { DaySummary } from '@/lib/challenge/shared';
import { useChallengeSummary } from './challenge/useChallenge';

function mark(d: DaySummary): { glyph: string; cls: string; label: string } {
  if (d.status === 'done') return { glyph: '✓', cls: 'border-live-ink bg-accent/30 text-ink', label: `${d.score ?? 0} pts` };
  if (d.status === 'closed') return { glyph: '–', cls: 'border-line text-muted', label: 'missed' };
  if (d.status === 'open' || d.status === 'in_progress') return { glyph: '•', cls: 'border-ink text-ink', label: 'open now' };
  return { glyph: '', cls: 'border-dashed border-line text-muted', label: 'upcoming' };
}

export function ChallengeStreak() {
  const { summary } = useChallengeSummary();
  if (!summary) return null;
  return (
    <Link href="/challenge" aria-label="Daily challenge streak" className="inline-flex flex-wrap items-center gap-4 rounded-2xl border border-line px-4 py-3 hover:bg-surface">
      <span className="text-sm font-semibold">Challenge streak</span>
      <ol className="flex gap-3">
        {summary.days.map((d) => {
          const m = mark(d);
          return (
            <li key={d.day} className="flex flex-col items-center gap-1 text-xs">
              <span aria-hidden className={`grid size-7 place-items-center rounded-full border font-bold ${m.cls}`}>
                {m.glyph}
              </span>
              <span className="text-muted">{d.weekday.slice(0, 3)}</span>
              <span className="tabular-nums">{m.label}</span>
            </li>
          );
        })}
      </ol>
      <span className="text-sm">
        Total <span className="font-black tabular-nums">{summary.totalPoints}</span> pts
      </span>
    </Link>
  );
}
