'use client';
// Venue screen: every player's room progress, time left and Byte's mood; a big ESCAPED! banner when a player gets out.
import { AnimatePresence, m as motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import type { EscapeBoardEntry } from '@/lib/escape/service';
import { Byte, NIGHT } from './characters';
import { Doors, mmss, spooky } from './parts';

const POLL_MS = 2000;
const BANNER_MS = 5000;

export function LiveEscapeGrid() {
  const [board, setBoard] = useState<EscapeBoardEntry[] | null>(null);
  const [error, setError] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const seen = useRef<Set<string> | null>(null);

  useEffect(() => {
    let alive = true;
    let hide = 0;
    const load = async () => {
      try {
        const r = await fetch('/api/escape/board', { cache: 'no-store' });
        const j = (await r.json()) as { board?: EscapeBoardEntry[] };
        if (!alive) return;
        if (!r.ok || !j.board) return setError(true);
        setError(false);
        const escaped = j.board.filter((b) => b.status === 'escaped').map((b) => b.playerKey);
        // Banner only for escapes that happen while the screen is up (not on first load).
        if (seen.current) {
          const fresh = j.board.find((b) => b.status === 'escaped' && !seen.current!.has(b.playerKey));
          if (fresh) {
            setBanner(fresh.playerName);
            clearTimeout(hide);
            hide = window.setTimeout(() => setBanner(null), BANNER_MS);
          }
        }
        seen.current = new Set(escaped);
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
      clearTimeout(hide);
    };
  }, []);

  if (error && !board) return <p className="text-lg text-muted">Lab progress is unavailable right now.</p>;
  if (!board) return <div className="grid grid-cols-2 gap-5 xl:grid-cols-3">{Array.from({ length: 6 }, (_, i) => <div key={i} className="h-36 animate-pulse rounded-2xl bg-surface" />)}</div>;
  if (!board.length) return <p className="text-lg text-muted">Nobody has entered the lab yet.</p>;

  return (
    <div className="relative">
      <ol className="grid grid-cols-1 gap-5 md:grid-cols-2 2xl:grid-cols-3">
        {board.map((b, i) => (
          <motion.li
            layout
            key={b.playerKey}
            className="flex items-center gap-4 rounded-2xl border-4 p-4"
            style={{ background: b.status === 'escaped' ? '#1d2a10' : NIGHT.purple, borderColor: b.status === 'escaped' ? NIGHT.lime : NIGHT.ink, color: NIGHT.cream }}
          >
            <span className="w-20 shrink-0 [&>svg]:h-auto [&>svg]:w-full">
              <Byte mood={b.mood} size={80} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-2">
                <span className="truncate text-2xl font-semibold">
                  <span className="mr-2 opacity-60 tabular-nums">{i + 1}</span>
                  {b.playerName}
                </span>
                <span className="text-2xl font-bold tabular-nums" style={{ color: b.secondsLeft <= 60 && b.status === 'active' ? '#ff5a4a' : NIGHT.cream }}>
                  {b.status === 'escaped' ? b.score : mmss(b.secondsLeft)}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <Doors room={b.room} cleared={b.roomsCleared} />
                <span className={`${spooky.className} whitespace-nowrap text-lg`} style={{ color: b.status === 'escaped' ? NIGHT.lime : b.status === 'trapped' ? '#ff5a4a' : NIGHT.cream }}>
                  {b.status === 'escaped' ? 'Escaped!' : b.status === 'trapped' ? 'Trapped' : `Room ${b.room}`}
                </span>
              </div>
            </div>
          </motion.li>
        ))}
      </ol>
      <AnimatePresence>
        {banner && (
          <motion.div
            className="pointer-events-none absolute inset-x-0 top-1/3 grid place-items-center"
            initial={{ opacity: 0, scale: 0.6 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 1.1 }}
            transition={{ type: 'spring', stiffness: 160, damping: 12 }}
          >
            <div className="rounded-3xl border-8 px-12 py-6 text-center" style={{ background: NIGHT.ink, borderColor: NIGHT.lime }}>
              <p className={`${spooky.className} text-7xl`} style={{ color: NIGHT.lime }}>
                ESCAPED!
              </p>
              <p className="mt-2 text-3xl font-semibold" style={{ color: NIGHT.cream }}>
                {banner} unmasked PHANTOM
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
