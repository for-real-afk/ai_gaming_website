'use client';
import { AnimatePresence, m as motion } from 'framer-motion';
import { useMemo, useRef, useEffect, useState, useSyncExternalStore, type CSSProperties } from 'react';
import type { BoardRow, BoardStatus } from '@/lib/types';
import { Avatar, moodForRank } from './Avatar';
import { BeatGlyph } from './Beat';

type Size = 'md' | 'xl';

export interface LeaderboardProps {
  rows: readonly BoardRow[];
  /** Accessible name for the ranked list. */
  label: string;
  status?: BoardStatus;
  currentId?: string;
  topN?: number;
  /** responsive = podium + list on mobile, ladder from md up, one list styled by CSS. ladder = always ladder (/live). */
  layout?: 'responsive' | 'ladder';
  size?: Size;
  empty?: { title: string; body: string };
  onRetry?: () => void;
}

const SPRING = { type: 'spring', stiffness: 260, damping: 30 } as const;

const DIM: Record<Size, { row: string; avatar: number; rank: string; name: string; value: string; rail: string; valueW: string }> = {
  md: { row: 'h-16', avatar: 44, rank: 'w-8 text-sm', name: 'text-[15px]', value: 'text-[15px]', rail: 'w-20', valueW: 'min-w-20' },
  xl: { row: 'h-[76px]', avatar: 60, rank: 'w-12 text-2xl', name: 'text-2xl', value: 'text-2xl', rail: 'w-28', valueW: 'min-w-32' },
};

/** The API's cap: top 50 plus your own row. */
const TOP_N = 50;
/** Rows past this index skip rendering work until scrolled near (content-visibility). */
const ABOVE_FOLD = 8;

const DEFAULT_EMPTY = { title: 'No scores yet', body: 'Results appear here the moment a game posts them.' };

const display = (row: BoardRow) => row.value ?? `${row.points} pts`;

/** One component for every board: individual or team, game/day/overall. */
export function Leaderboard({
  rows,
  label,
  status = 'ready',
  currentId,
  topN = TOP_N,
  layout = 'responsive',
  size = 'md',
  empty = DEFAULT_EMPTY,
  onRetry,
}: LeaderboardProps) {
  if (status === 'loading') return <BoardSkeleton size={size} />;
  if (status === 'error') return <BoardError onRetry={onRetry} />;
  if (rows.length === 0) return <BoardEmpty {...empty} />;

  const visible = rows.slice(0, topN);
  const pinned = currentId && !visible.some((r) => r.id === currentId) ? rows.find((r) => r.id === currentId) : undefined;
  if (layout === 'ladder') return <Ladder rows={visible} pinned={pinned} currentId={currentId} size={size} label={label} />;
  return <Board rows={visible} pinned={pinned} currentId={currentId} label={label} />;
}

/* ---------------- Ladder (desktop, /live) ---------------- */

interface LadderProps {
  rows: readonly BoardRow[];
  pinned?: BoardRow;
  currentId?: string;
  size: Size;
  label: string;
}

function Ladder({ rows, pinned, currentId, size, label }: LadderProps) {
  return (
    <div>
      <ol aria-label={label}>
        <AnimatePresence initial={false}>
          {rows.map((r) => (
            <Rung key={r.id} row={r} isYou={r.id === currentId} size={size} />
          ))}
        </AnimatePresence>
      </ol>
      {pinned && (
        <>
          <Gap size={size} />
          <ol aria-label="Your position">
            <Rung row={pinned} isYou size={size} />
          </ol>
        </>
      )}
    </div>
  );
}

function Gap({ size }: { size: Size }) {
  const d = DIM[size];
  return (
    <div aria-hidden className="grid grid-cols-[auto_auto_minmax(0,1fr)] items-center gap-4">
      <span className={d.rank} />
      <span className={`relative h-8 ${d.rail}`}>
        <span className="absolute inset-y-0 left-2 border-l-2 border-dashed border-line" />
        <span className="absolute inset-y-0 right-2 border-l-2 border-dashed border-line" />
      </span>
    </div>
  );
}

function Rung({ row, isYou, size }: { row: BoardRow; isYou: boolean; size: Size }) {
  const d = DIM[size];
  return (
    <motion.li
      layout="position"
      transition={SPRING}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className={`grid grid-cols-[auto_auto_minmax(0,1fr)_auto] items-center gap-4 rounded-xl pr-4 ${d.row} ${isYou ? 'bg-you text-you-ink' : ''}`}
    >
      <span className={`${d.rank} text-right font-semibold tabular-nums`}>{row.rank}</span>
      <span aria-hidden className={`relative h-full ${d.rail}`}>
        <span className="absolute inset-y-0 left-2 w-0.5 bg-line" />
        <span className="absolute inset-y-0 right-2 w-0.5 bg-line" />
        <span className={`absolute bottom-1.5 left-2 right-2 h-[3px] rounded-full ${row.rank === 1 ? 'bg-accent-line' : 'bg-line'}`} />
        <span className="absolute bottom-2 left-1/2 -translate-x-1/2">
          <Avatar id={row.avatarId} mood={moodForRank(row.rank)} size={d.avatar} />
        </span>
      </span>
      <span className="min-w-0">
        <span className={`flex items-center gap-2 font-semibold ${d.name}`}>
          <span className="truncate">{row.name}</span>
          {isYou && <YouTag />}
        </span>
        <span className={`block truncate ${size === 'xl' ? 'text-base' : 'text-sm'} ${isYou ? 'opacity-80' : 'text-muted'}`}>{row.meta}</span>
      </span>
      <span className={`${d.valueW} text-right tabular-nums`}>
        <motion.span key={display(row)} initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className={`block font-semibold ${d.value}`}>
          {display(row)}
        </motion.span>
        {row.value && <span className={`block text-xs ${isYou ? 'opacity-80' : 'text-muted'}`}>+{row.points} pts</span>}
      </span>
    </motion.li>
  );
}

function YouTag() {
  return <span className="shrink-0 rounded-full border border-current px-1.5 text-[11px] font-medium leading-4">You</span>;
}

/* ---------------- Board (responsive: one list, CSS does the layout) ---------------- */

/** Ranks that changed since the last rows; only those rows animate. +1 = went down, -1 = went up. */
function useMoves(rows: readonly BoardRow[]): Map<string, number> {
  const prev = useRef<Map<string, number> | null>(null);
  const moves = useMemo(() => {
    const out = new Map<string, number>();
    for (const r of rows) {
      const was = prev.current?.get(r.id);
      if (was !== undefined && was !== r.rank) out.set(r.id, Math.sign(r.rank - was));
    }
    return out;
  }, [rows]);
  useEffect(() => {
    prev.current = new Map(rows.map((r) => [r.id, r.rank]));
  }, [rows]);
  return moves;
}

interface BoardProps {
  rows: readonly BoardRow[];
  pinned?: BoardRow;
  currentId?: string;
  label: string;
}

/** Mobile renders this many rows until "Show more"; md+ renders them all. */
const MOBILE_ROWS = 25;
const WIDE = '(min-width: 48rem)'; // Tailwind md
const subscribeWide = (cb: () => void) => {
  const mq = window.matchMedia(WIDE);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
};
/** false on the server and on phones: the first paint is always the short mobile list. */
const useWide = () => useSyncExternalStore(subscribeWide, () => window.matchMedia(WIDE).matches, () => false);

/** Mobile: the top 3 as a podium (grid columns), the rest as rows. md+: every row a ladder rung. One copy of each row. */
function Board({ rows, pinned, currentId, label }: BoardProps) {
  const moves = useMoves(rows);
  const wide = useWide();
  const [more, setMore] = useState(false);
  const all = wide || more;
  const shown = all ? rows : rows.slice(0, MOBILE_ROWS);
  // Your row stays visible: pinned below when it is past 50, or past 25 while the mobile list is short.
  const mine = pinned ?? (all ? undefined : rows.slice(MOBILE_ROWS).find((r) => r.id === currentId));
  return (
    <div>
      <ol aria-label={label} className="grid grid-cols-3 items-end gap-2 md:block">
        {shown.map((r, i) => (
          <BoardItem key={`${r.id}:${r.rank}`} row={r} index={i} isYou={r.id === currentId} move={moves.get(r.id)} />
        ))}
      </ol>
      {!all && rows.length > MOBILE_ROWS && (
        <button type="button" onClick={() => setMore(true)} className="mt-3 w-full rounded-xl border border-line py-2.5 text-sm font-semibold md:hidden">
          Show more (ranks {MOBILE_ROWS + 1}–{rows.length})
        </button>
      )}
      {mine && (
        <>
          <Gap size="md" />
          <ol aria-label="Your position" className="grid grid-cols-3 md:block">
            <BoardItem row={mine} index={ABOVE_FOLD} isYou />
          </ol>
        </>
      )}
    </div>
  );
}

const PODIUM_ORDER = ['order-2', 'order-1', 'order-3'] as const;

interface BoardItemProps {
  row: BoardRow;
  index: number;
  isYou: boolean;
  move?: number;
}

function BoardItem({ row, index, isYou, move }: BoardItemProps) {
  const podium = index < 3;
  const first = index === 0;
  const style = move ? ({ '--rank-from': `${move * -12}px` } as CSSProperties) : undefined;
  const cls = [
    podium ? `${PODIUM_ORDER[index]} flex min-w-0 flex-col items-center pt-8 text-center ${first ? 'pb-8' : 'pb-3'}` : 'order-4 col-span-3 flex h-12 items-center gap-3 px-3',
    'rounded-xl md:order-none md:grid md:h-16 md:grid-cols-[auto_auto_minmax(0,1fr)_auto] md:gap-4 md:p-0 md:pr-4 md:text-left',
    isYou ? 'bg-you text-you-ink' : podium ? '' : 'bg-card md:bg-transparent',
    move ? 'rank-moved' : '',
    index >= ABOVE_FOLD ? 'cv-auto' : '',
  ].join(' ');
  return (
    <li className={cls} style={style}>
      <span
        className={`text-right font-semibold tabular-nums md:order-none md:w-8 md:bg-transparent md:text-sm md:text-inherit ${
          podium ? 'order-2 z-10 -mt-3 grid size-6 place-items-center rounded-full bg-accent text-xs text-accent-ink md:block md:size-auto md:rounded-none' : 'w-6 text-[15px]'
        }`}
      >
        {row.rank}
      </span>
      <span aria-hidden className={`relative shrink-0 md:order-none md:h-full md:w-20 ${podium ? 'order-1' : ''}`}>
        <span className="absolute inset-y-0 left-2 hidden w-0.5 bg-line md:block" />
        <span className="absolute inset-y-0 right-2 hidden w-0.5 bg-line md:block" />
        <span className={`absolute bottom-1.5 left-2 right-2 hidden h-[3px] rounded-full md:block ${row.rank === 1 ? 'bg-accent-line' : 'bg-line'}`} />
        {row.rank === 1 && podium && <Crown />}
        <span
          className={`block overflow-hidden [&>svg]:size-full md:absolute md:bottom-2 md:left-1/2 md:size-11 md:-translate-x-1/2 md:overflow-visible md:rounded-none md:border-0 md:bg-transparent md:p-0 ${
            podium ? `rounded-full border-2 border-accent-line bg-surface pt-1 ${first ? 'size-[88px]' : 'size-[72px]'}` : 'size-8'
          }`}
        >
          <Avatar id={row.avatarId} mood={moodForRank(row.rank)} size={44} />
        </span>
      </span>
      <span className={`min-w-0 md:order-none ${podium ? 'order-3 mt-2 w-full md:mt-0' : 'flex-1'}`}>
        <span className={`flex items-center gap-1 text-[15px] font-semibold md:justify-start md:gap-2 ${podium ? 'justify-center' : ''}`}>
          <span className="truncate">{row.name}</span>
          {isYou && <YouTag />}
        </span>
        <span className={`hidden truncate text-sm md:block ${isYou ? 'opacity-80' : 'text-muted'}`}>{row.meta}</span>
      </span>
      <span
        className={`text-[15px] tabular-nums md:order-none md:block md:min-w-20 md:text-right md:text-[15px] ${podium ? 'order-4 flex items-center gap-1 text-[13px] text-muted md:text-inherit' : ''}`}
      >
        {podium && <BeatGlyph className="text-accent-line md:hidden" />}
        <span className="font-semibold">{display(row)}</span>
        {row.value && <span className={`hidden text-xs md:block ${isYou ? 'opacity-80' : 'text-muted'}`}>+{row.points} pts</span>}
      </span>
    </li>
  );
}

function Crown() {
  return (
    <svg viewBox="0 0 32 22" width="32" height="22" aria-hidden className="absolute -top-6 left-1/2 z-10 -translate-x-1/2 text-accent md:hidden">
      <path d="M2 6l7 6 7-10 7 10 7-6-2 15H4z" fill="currentColor" stroke="var(--accent-line)" strokeWidth="1.2" strokeLinejoin="round" />
    </svg>
  );
}

/* ---------------- States ---------------- */

function BoardSkeleton({ size }: { size: Size }) {
  return (
    <div role="status" aria-label="Loading leaderboard" className="space-y-2">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className={`${DIM[size].row} animate-pulse rounded-xl bg-surface`} />
      ))}
    </div>
  );
}

function BoardEmpty({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-line px-6 py-10">
      <svg viewBox="0 0 120 16" className="mb-4 h-4 w-28 text-line" aria-hidden>
        <path d="M0 8h120" stroke="currentColor" strokeWidth="1.5" />
      </svg>
      <p className="font-semibold">{title}</p>
      <p className="mt-1 max-w-sm text-sm text-muted">{body}</p>
    </div>
  );
}

function BoardError({ onRetry }: { onRetry?: () => void }) {
  return (
    <div role="alert" className="rounded-2xl border border-line px-6 py-8">
      <p className="font-semibold">Couldn’t load this board.</p>
      <p className="mt-1 text-sm text-muted">Check your connection. Scores are safe; this is only the view.</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="mt-4 rounded-lg bg-ink px-3 py-1.5 text-sm font-medium text-bg">
          Try again
        </button>
      )}
    </div>
  );
}
