'use client';
// Venue screen: every player's Honey Map pieces, refreshed every 3 s. New pieces pop; a completed map shows Key #2.
import { m as motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import type { BoardEntry } from '@/lib/heist/service';

const POLL_MS = 3000;
const HONEY = '#E8A33D';
const LEVEL_NAMES = ['Sprout', 'Burrow', 'Canopy', 'Hollow', 'Owl’s Nest'];

export function LiveHeistGrid() {
  const [board, setBoard] = useState<BoardEntry[] | null>(null);
  const [error, setError] = useState(false);
  const seen = useRef<Map<string, boolean[]> | null>(null);
  const [fresh, setFresh] = useState<Set<string>>(new Set());

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const r = await fetch('/api/heist/board', { cache: 'no-store' });
        const j = (await r.json()) as { board?: BoardEntry[] };
        if (!alive) return;
        if (!r.ok || !j.board) return setError(true);
        setError(false);
        // Pop only pieces earned since the last poll (not on first load).
        const prev = seen.current;
        const popped = new Set<string>();
        if (prev) {
          for (const b of j.board) b.pieces.forEach((got, i) => got && !prev.get(b.playerKey)?.[i] && popped.add(`${b.playerKey}:${i}`));
        }
        seen.current = new Map(j.board.map((b) => [b.playerKey, b.pieces]));
        setFresh(popped);
        setBoard(j.board);
      } catch {
        if (alive) setError(true);
      }
    };
    void load();
    const id = setInterval(load, POLL_MS);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  if (error && !board) return <p className="text-lg text-muted">Heist progress is unavailable right now.</p>;
  if (!board) return <div className="grid grid-cols-2 gap-5 xl:grid-cols-3">{Array.from({ length: 6 }, (_, i) => <div key={i} className="h-36 animate-pulse rounded-2xl bg-surface" />)}</div>;
  if (!board.length) return <p className="text-lg text-muted">Nobody has entered Honeyhollow yet.</p>;

  return (
    <ol className="grid grid-cols-2 gap-5 xl:grid-cols-3">
      {board.map((b, rank) => (
        <li key={b.playerKey} className="rounded-2xl border border-line bg-card p-5" style={b.key ? { borderColor: HONEY } : undefined}>
          <div className="flex items-baseline justify-between gap-3">
            <span className="truncate text-2xl font-semibold">
              <span className="mr-2 text-muted tabular-nums">{rank + 1}</span>
              {b.playerName}
            </span>
            <span className="text-2xl font-semibold tabular-nums">{b.score}</span>
          </div>
          <div className="mt-4 flex items-center gap-2" aria-label={`${b.pieces.filter(Boolean).length} of 5 map pieces`}>
            {b.pieces.map((got, i) => (
              <motion.span
                key={`${i}-${fresh.has(`${b.playerKey}:${i}`) ? 'new' : 'old'}`}
                title={`Lv${i + 1} · ${LEVEL_NAMES[i]}`}
                className={`grid h-10 flex-1 place-items-center rounded-md text-sm font-semibold ${i >= 3 ? 'rounded-full' : ''}`}
                style={got ? { background: HONEY, color: '#1d1408' } : { border: '2px dashed #4a4f55', color: '#6b7076' }}
                initial={fresh.has(`${b.playerKey}:${i}`) ? { scale: 0, rotate: -30 } : false}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ type: 'spring', stiffness: 240, damping: 12 }}
              >
                {i >= 3 ? '★' : i + 1}
              </motion.span>
            ))}
            <span className={`ml-2 text-3xl ${b.key ? '' : 'opacity-20 grayscale'}`} aria-label={b.key ? 'Key #2 earned' : 'No key yet'}>
              🗝️
            </span>
          </div>
          <p className="mt-3 text-sm text-muted">{b.attempts} tries</p>
        </li>
      ))}
    </ol>
  );
}
