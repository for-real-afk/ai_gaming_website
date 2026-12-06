'use client';
// Everyone below the podium (4th onward): rank, small happy avatar, name, department, points.
// Thin dividers, no cards. Rows fade/slide in with a 20 ms stagger after the podium entrance.
import { AnimatePresence, m as motion, useReducedMotion } from 'framer-motion';
import { useState } from 'react';
import type { BoardRow } from '@/lib/types';
import { Avatar } from '../Avatar';
import { ENTRANCE_S, YouTag, display } from './Podium';

const SPRING = { type: 'spring', stiffness: 260, damping: 30 } as const;
const STAGGER_S = 0.02;

export interface PlaceListProps {
  /** The whole board; rows ranked 1–3 are skipped (they are on the podium). */
  rows: readonly BoardRow[];
  label: string;
  currentId?: string;
  /** Last rank shown before "Show all" (20 on the main podium, 10 for games). */
  through: number;
  /** Offer "Show all" when more rows exist. */
  expandable?: boolean;
}

export function PlaceList({ rows, label, currentId, through, expandable = false }: PlaceListProps) {
  const reduce = useReducedMotion() ?? false;
  const [all, setAll] = useState(false);
  const [mountedAt] = useState(() => Date.now());
  const below = rows.filter((r) => r.rank > 3);
  const visible = all ? below : below.filter((r) => r.rank <= through);
  const hidden = below.length - visible.length;
  const me = currentId ? rows.find((r) => r.id === currentId) : undefined;
  const pinned = me && me.rank > 3 && !visible.includes(me) ? me : undefined;
  if (!visible.length && !pinned) return null;

  // Rows present at load wait for the podium entrance; rows added later (Show all, live moves) come in at once.
  const base = Math.max(0, ENTRANCE_S - (Date.now() - mountedAt) / 1000);

  return (
    <div className="mt-6">
      <ol aria-label={label} className="divide-y divide-line">
        <AnimatePresence initial={!reduce}>
          {visible.map((r, i) => (
            <Row key={r.id} row={r} you={r.id === currentId} delay={base + Math.min(i, 30) * STAGGER_S} />
          ))}
        </AnimatePresence>
      </ol>
      {expandable && hidden > 0 && (
        <button type="button" onClick={() => setAll(true)} className="mt-3 min-h-11 rounded-lg px-3 text-sm font-medium underline underline-offset-4">
          Show all ({hidden} more)
        </button>
      )}
      {pinned && (
        <p className="mt-3 flex min-h-12 items-center gap-3 rounded-xl bg-you px-3 font-semibold text-you-ink tabular-nums">
          <Avatar id={pinned.avatarId} mood="happy" size={28} />
          You · #{pinned.rank} · {display(pinned)}
        </p>
      )}
    </div>
  );
}

function Row({ row, you, delay }: { row: BoardRow; you: boolean; delay: number }) {
  return (
    <motion.li
      layout="position"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.25, delay, layout: SPRING }}
      className={`grid min-h-12 grid-cols-[2rem_auto_minmax(0,1fr)_auto] items-center gap-3 px-2 ${you ? 'rounded-lg bg-you text-you-ink' : ''}`}
    >
      <span className="text-right text-sm font-semibold tabular-nums">{row.rank}</span>
      <Avatar id={row.avatarId} mood="happy" size={28} />
      <span className="min-w-0">
        <span className="flex items-center gap-2 text-[15px] font-semibold">
          <span className="truncate">{row.name}</span>
          {you && <YouTag />}
        </span>
        {row.meta && <span className={`block truncate text-xs ${you ? 'opacity-80' : 'text-muted'}`}>{row.meta}</span>}
      </span>
      <span className="text-[15px] tabular-nums">{display(row)}</span>
    </motion.li>
  );
}
