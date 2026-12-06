'use client';
// Venue screen: every player's top screen side by side, refreshed every 2 s. "KO!" pops when a Guardian breaks.
import { useEffect, useRef, useState } from 'react';
import type { BoardEntry } from '@/lib/breaker/types';
import { TopScreen } from './TopScreen';
import { pixelFont, pxBorder } from './ui';

const POLL_MS = 2000;
const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

export function LiveBreakerGrid() {
  const [board, setBoard] = useState<BoardEntry[] | null>(null);
  const [error, setError] = useState(false);
  const seenBroken = useRef(new Set<string>());
  const [fresh, setFresh] = useState<Set<string>>(new Set());

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const r = await fetch('/api/breaker/board', { cache: 'no-store' });
        const j = (await r.json()) as { board?: BoardEntry[] };
        if (!alive || !r.ok || !j.board) return setError(true);
        setError(false);
        const newly = j.board.filter((b) => b.status === 'broken' && !seenBroken.current.has(b.playerKey)).map((b) => b.playerKey);
        if (board !== null && newly.length) setFresh(new Set(newly));
        j.board.filter((b) => b.status === 'broken').forEach((b) => seenBroken.current.add(b.playerKey));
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
    // board is read only to decide whether this is the first load
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (error && !board) return <p className="text-lg text-muted">Agent Breaker scores are unavailable right now.</p>;
  if (!board) return <div className="grid grid-cols-3 gap-6">{Array.from({ length: 6 }, (_, i) => <div key={i} className="aspect-[4/3] animate-pulse rounded-lg bg-surface" />)}</div>;
  if (!board.length) return <p className="text-lg text-muted">No one has entered the vault yet.</p>;

  return (
    <ul className={`grid grid-cols-2 gap-5 xl:grid-cols-3 ${pixelFont.className}`}>
      {board.map((b) => (
        <li key={b.playerKey} className="relative">
          <div className="relative aspect-[4/3] overflow-hidden rounded-md bg-[#0e1430] ring-1 ring-[#2d3033]">
            <TopScreen
              compact
              hp={b.hp}
              teamName={b.playerName}
              members={[]}
              score={b.score ?? Math.max(0, 100 - b.hp)}
              streak={0}
              timer={b.status === 'active' ? (b.secondsLeft !== null ? mmss(b.secondsLeft) : 'LIVE') : b.status === 'broken' ? `#${b.rank ?? '—'}` : 'OUT'}
              victory={b.status === 'broken'}
            />
            {b.status === 'broken' && (
              <span
                key={fresh.has(b.playerKey) ? 'fresh' : 'seen'}
                className="px-pop absolute left-1/2 top-[38%] bg-[#e4572e] px-3 py-1 text-2xl text-white xl:text-3xl"
                style={pxBorder()}
              >
                KO!
              </span>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
