'use client';
// §5 VP board (Leaderboard → VP tab) and the compact Home card. Data: /api/boards/vp, computed on the server and
// shared for 15s; the client refreshes every 30s while the tab is visible (no per-user realtime).
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { SOLUTION_TOOL_LABEL, VP_POINTS } from '@/lib/points';
import type { VpBoard as Board, VpRow, VpSource } from '@/lib/vpBoard';

const REFRESH_MS = 30_000;
const SOURCES: readonly { id: VpSource; label: string; bar: string }[] = [
  { id: 'scans', label: 'Booth scans', bar: 'bg-accent' },
  { id: 'solutions', label: 'Solutions', bar: 'bg-ink' },
  { id: 'baseline', label: 'Booth baseline', bar: 'bg-muted' },
];

export function useVpBoard(): { board: Board | null; error: boolean; reload: () => void } {
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState(false);
  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/boards/vp');
      if (!res.ok) throw new Error(String(res.status));
      setBoard(await res.json());
      setError(false);
    } catch {
      setError(true);
    }
  }, []);
  useEffect(() => {
    void load();
    const t = setInterval(() => document.visibilityState === 'visible' && void load(), REFRESH_MS);
    return () => clearInterval(t);
  }, [load]);
  return { board, error, reload: () => void load() };
}

function Breakdown({ row }: { row: VpRow }) {
  const sum = SOURCES.reduce((n, s) => n + row.parts[s.id].points, 0); // adjustments are not drawn
  return (
    <div className="mt-2 flex h-2 w-full overflow-hidden rounded-full bg-surface" aria-hidden>
      {sum > 0 && SOURCES.map((s) => <span key={s.id} className={s.bar} style={{ width: `${(100 * row.parts[s.id].points) / sum}%` }} />)}
    </div>
  );
}

export function VpBoardView() {
  const { board, error, reload } = useVpBoard();
  if (error && !board)
    return (
      <p className="text-danger">
        Couldn’t load the VP board.{' '}
        <button className="underline" onClick={reload}>
          Try again
        </button>
      </p>
    );
  if (!board) return <p className="text-muted">Loading…</p>;
  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-3 text-xs text-muted">
        {SOURCES.map((s) => (
          <span key={s.id} className="flex items-center gap-1.5">
            <span className={`h-2.5 w-2.5 rounded-sm ${s.bar}`} /> {s.label}
          </span>
        ))}
      </div>
      <ol className="divide-y divide-line rounded-2xl border border-line" aria-label="VP leaderboard">
        {board.rows.map((r) => (
          <li key={r.vpEmail} className="p-4">
            <div className="flex items-baseline gap-3">
              <span className="w-7 shrink-0 text-sm font-semibold tabular-nums text-muted">{r.rank}</span>
              <span className="min-w-0 flex-1 truncate text-lg font-semibold">{r.name}</span>
              <span className="text-lg font-semibold tabular-nums">{r.total} pts</span>
            </div>
            <div className="pl-10">
              <Breakdown row={r} />
              <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
                {SOURCES.map((s) => (
                  <span key={s.id}>
                    {s.label} <span className="font-medium text-ink tabular-nums">{r.parts[s.id].points}</span>
                    <span className="tabular-nums"> ({r.parts[s.id].count})</span>
                  </span>
                ))}
                {r.adjustment !== 0 && (
                  <span>
                    Adjustments <span className="font-medium text-ink tabular-nums">{r.adjustment > 0 ? `+${r.adjustment}` : r.adjustment}</span>
                  </span>
                )}
              </p>
              <p className="mt-1 text-sm text-muted">
                {r.contributors} {r.contributors === 1 ? 'person' : 'people'} contributed
                {r.contributors > 0 && <> · {r.perContributor} pts per contributor</>}
              </p>
            </div>
          </li>
        ))}
      </ol>
      {board.unmapped.points > 0 && (
        <p className="mt-4 text-sm text-muted">
          {board.unmapped.points} points from {board.unmapped.people} {board.unmapped.people === 1 ? 'person' : 'people'} not yet linked to a VP. They
          count as soon as HR records are fixed.
        </p>
      )}
      <p className="mt-6 text-sm text-muted">
        VP points: {VP_POINTS.scan} per new booth scan by a lead, manager or director under the VP · solutions logged by the VP’s people (
        {Object.entries(VP_POINTS.solution)
          .map(([t, n]) => `${SOLUTION_TOOL_LABEL[t as keyof typeof VP_POINTS.solution]} ${n}`)
          .join(', ')}
        ) · {VP_POINTS.baseline} per solution built before AI Week. Game and challenge points stay individual. Equal totals: whoever got there first
        ranks higher.
      </p>
    </div>
  );
}

/** Home: compact VP standings. */
export function VpStandingsCard({ top = 3 }: { top?: number }) {
  const { board } = useVpBoard();
  return (
    <section className="rounded-2xl border border-line bg-card p-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-semibold">VP standings</h2>
        <Link href="/leaderboard?tab=vp" className="text-sm text-muted underline underline-offset-4 hover:text-ink">
          Full board
        </Link>
      </div>
      {!board ? (
        <p className="mt-3 text-sm text-muted">Loading…</p>
      ) : (
        <ol className="mt-3 space-y-2">
          {board.rows.slice(0, top).map((r) => (
            <li key={r.vpEmail} className="flex items-center gap-3 text-sm">
              <span className="w-5 font-semibold tabular-nums text-muted">{r.rank}</span>
              <span className="min-w-0 flex-1 truncate">{r.name}</span>
              <span className="font-semibold tabular-nums">{r.total}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
