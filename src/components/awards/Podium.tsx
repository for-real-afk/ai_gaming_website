'use client';
// Awards podium: 2nd | 1st | 3rd on flat steps, avatars standing on top with place moods.
// Entrance (~1.4 s): steps rise 3rd → 2nd → 1st, avatars drop in the same order, confetti when 1st lands.
// Live changes: avatars hop between steps (shared layoutId). Final: frozen by the caller, "Winner" ribbon.
// Reveal (closing ceremony): `reveal` = how many places are shown, counted from 3rd.
import { AnimatePresence, LayoutGroup, m as motion, useReducedMotion } from 'framer-motion';
import { useEffect, useId, useState, type CSSProperties } from 'react';
import type { BoardRow } from '@/lib/types';
import { Avatar, moodForPlace } from '../Avatar';

export type PodiumSize = 'hero' | 'compact' | 'live';
type Place = 1 | 2 | 3;

const ORDER: readonly Place[] = [2, 1, 3];
const SPRING = { type: 'spring', stiffness: 260, damping: 30 } as const;
const DROP = { type: 'spring', stiffness: 420, damping: 16 } as const;
/** Seconds from mount. 3rd first, 1st last. */
const STEP_DELAY: Record<Place, number> = { 3: 0, 2: 0.12, 1: 0.24 };
const DROP_DELAY: Record<Place, number> = { 3: 0.5, 2: 0.7, 1: 0.9 };
const FIRST_LANDS_MS = 1150;
export const ENTRANCE_S = 1.4;
const MAX_SHOWN = 3;

const ACCENT: Record<Place, string> = { 1: '#D4A72C', 2: '#A8B2BD', 3: '#B9783F' };

interface Dims {
  /** Avatar box for 1st, for 2nd/3rd, and for a shared (tied) place. */
  first: string;
  other: string;
  tie: string;
  step: Record<Place, string>;
  rank: string;
  name: string;
  meta: string;
}

const DIMS: Record<PodiumSize, Dims> = {
  hero: {
    first: 'size-[72px] sm:size-[104px]',
    other: 'size-14 sm:size-20',
    tie: 'size-11 sm:size-16',
    step: { 1: 'min-h-[168px] sm:min-h-[232px]', 2: 'min-h-[126px] sm:min-h-[174px]', 3: 'min-h-[92px] sm:min-h-[128px]' },
    rank: 'text-3xl sm:text-5xl',
    name: 'text-sm sm:text-base',
    meta: 'text-xs sm:text-sm',
  },
  compact: {
    first: 'size-[72px]',
    other: 'size-14',
    tie: 'size-11',
    step: { 1: 'min-h-[164px]', 2: 'min-h-[123px]', 3: 'min-h-[92px]' },
    rank: 'text-3xl',
    name: 'text-sm',
    meta: 'text-xs',
  },
  live: {
    first: 'size-[184px]',
    other: 'size-[140px]',
    tie: 'size-[108px]',
    step: { 1: 'min-h-[340px]', 2: 'min-h-[255px]', 3: 'min-h-[187px]' },
    rank: 'text-8xl',
    name: 'text-3xl',
    meta: 'text-xl',
  },
};

export const display = (row: BoardRow) => row.value ?? `${row.points} pts`;

/**
 * Final mode: keep the rows from the moment `frozen` turned on, so live changes stop moving the podium.
 * Rows that arrive after load (empty → data) are still taken once.
 */
export function useFrozenRows(rows: readonly BoardRow[], frozen: boolean): readonly BoardRow[] {
  const [kept, setKept] = useState(rows);
  useEffect(() => {
    if (!frozen || kept.length === 0) setKept(rows);
  }, [rows, frozen, kept.length]);
  return frozen && kept.length ? kept : rows;
}

export interface PodiumProps {
  rows: readonly BoardRow[];
  /** Accessible name, e.g. "Top 3 on the leaderboard". */
  label: string;
  size?: PodiumSize;
  currentId?: string;
  /** Winners confirmed: shows the "Winner" ribbon. The caller freezes `rows`. */
  final?: boolean;
  /** Reveal mode: 0–3 places shown, 3rd first. Omit for the normal podium. */
  reveal?: number;
}

export function Podium({ rows, label, size = 'hero', currentId, final = false, reveal }: PodiumProps) {
  const reduce = useReducedMotion() ?? false;
  const group = useId();
  const d = DIMS[size];
  const [entered, setEntered] = useState(reduce);
  const [burst, setBurst] = useState(0);

  const shown = (p: Place) => reveal === undefined || p > 3 - reveal;
  const firstShown = shown(1) && rows.some((r) => r.rank === 1);

  // Confetti + rank pop when 1st lands: on load, or when 1st is revealed.
  useEffect(() => {
    if (reduce || !firstShown) return;
    const t = setTimeout(() => setBurst((b) => b + 1), reveal === undefined ? FIRST_LANDS_MS : 450);
    return () => clearTimeout(t);
  }, [reduce, firstShown, reveal]);

  useEffect(() => {
    if (entered) return;
    const t = setTimeout(() => setEntered(true), ENTRANCE_S * 1000);
    return () => clearTimeout(t);
  }, [entered]);

  return (
    <LayoutGroup id={group}>
      <ol aria-label={label} className="relative grid grid-cols-3 items-end gap-2 sm:gap-4">
        {ORDER.map((place) => (
          <Step
            key={place}
            place={place}
            rows={rows}
            dims={d}
            size={size}
            currentId={currentId}
            final={final}
            shown={shown(place)}
            reveal={reveal !== undefined}
            entered={entered}
            reduce={reduce}
            burst={place === 1 ? burst : 0}
          />
        ))}
      </ol>
    </LayoutGroup>
  );
}

interface StepProps {
  place: Place;
  rows: readonly BoardRow[];
  dims: Dims;
  size: PodiumSize;
  currentId?: string;
  final: boolean;
  shown: boolean;
  reveal: boolean;
  entered: boolean;
  reduce: boolean;
  burst: number;
}

function Step({ place, rows, dims, size, currentId, final, shown, reveal, entered, reduce, burst }: StepProps) {
  const here = rows.filter((r) => r.rank === place);
  // Competition ranking: a tie above can use this place up ("1, 1, 3": nobody is 2nd).
  const sharedAbove = here.length === 0 && rows.filter((r) => r.rank < place).length >= place;
  const tied = here.length > 1;
  const visible = here.slice(0, MAX_SHOWN);
  const more = here.length - visible.length;
  const solo = here.length === 1 ? here[0] : undefined;
  const youAlone = !!solo && solo.id === currentId && shown;
  const avatarBox = tied ? dims.tie : place === 1 ? dims.first : dims.other;

  return (
    <li className={`relative flex min-w-0 flex-col items-center ${place === 1 ? 'order-2' : place === 2 ? 'order-1' : 'order-3'}`}>
      <span className="sr-only">
        {placeName(place)}: {shown && here.length ? here.map((r) => `${r.name}, ${display(r)}`).join('; ') : shown ? 'nobody yet' : 'not revealed yet'}
      </span>

      {/* Avatars standing on the step */}
      <div aria-hidden className="relative flex min-h-6 items-end justify-center gap-1">
        {burst > 0 && <Confetti key={burst} />}
        <AnimatePresence>
          {shown &&
            visible.map((r) => (
              <Occupant key={r.id} row={r} box={avatarBox} place={place} entered={entered} reveal={reveal} reduce={reduce} />
            ))}
        </AnimatePresence>
        {shown && more > 0 && <span className="self-center text-sm font-semibold text-muted">+{more}</span>}
        {(!shown || (!here.length && !sharedAbove)) && <OpenSpot box={avatarBox} hidden={!shown} />}
      </div>

      <motion.div
        initial={reduce ? false : { y: '100%', opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.45, ease: [0.2, 0.8, 0.3, 1], delay: STEP_DELAY[place] }}
        className={`relative w-full overflow-hidden rounded-t-xl border-t-4 px-2 pb-2 pt-2 text-center sm:px-3 ${dims.step[place]} ${youAlone ? 'bg-you text-you-ink' : 'bg-surface'}`}
        style={{ borderTopColor: ACCENT[place] }}
      >
        {final && place === 1 && shown && here.length > 0 && <WinnerRibbon size={size} />}
        <motion.span
          key={burst}
          initial={burst ? { scale: 1.45 } : false}
          animate={{ scale: 1 }}
          transition={{ type: 'spring', stiffness: 500, damping: 14 }}
          className={`block font-black leading-none tabular-nums ${dims.rank}`}
        >
          {place}
        </motion.span>
        {!shown ? null : here.length ? (
          <StepText rows={here} dims={dims} currentId={currentId} youAlone={youAlone} />
        ) : (
          <p className={`mt-1 text-muted ${dims.meta}`}>{sharedAbove ? 'Shared above' : 'Up for grabs'}</p>
        )}
      </motion.div>
    </li>
  );
}

function StepText({ rows, dims, currentId, youAlone }: { rows: readonly BoardRow[]; dims: Dims; currentId?: string; youAlone: boolean }) {
  const solo = rows.length === 1 ? rows[0] : undefined;
  return (
    <div className="mt-1 min-w-0">
      {rows.slice(0, MAX_SHOWN).map((r) => {
        const you = r.id === currentId;
        return (
          <p key={r.id} className={`flex min-w-0 items-center justify-center gap-1 font-semibold leading-tight ${dims.name}`}>
            <span className={`truncate ${you && !youAlone ? 'rounded bg-you px-1 text-you-ink' : ''}`}>{r.name}</span>
            {you && <YouTag />}
          </p>
        );
      })}
      {solo?.meta && <p className={`truncate leading-tight ${youAlone ? 'opacity-80' : 'text-muted'} ${dims.meta}`}>{solo.meta}</p>}
      <p className={`mt-0.5 font-medium leading-tight tabular-nums ${dims.meta}`}>{display(rows[0])}</p>
    </div>
  );
}

interface OccupantProps {
  row: BoardRow;
  box: string;
  place: Place;
  entered: boolean;
  reveal: boolean;
  reduce: boolean;
}

/** One avatar on a step. Hover or tap plays its mood's signature move once. */
function Occupant({ row, box, place, entered, reveal, reduce }: OccupantProps) {
  const [act, setAct] = useState(false);
  // Reveal: 1st gets a longer smug moment (signature move + a held scale-up).
  const [moment, setMoment] = useState(reveal && place === 1 && !reduce);

  useEffect(() => {
    if (!act) return;
    const t = setTimeout(() => setAct(false), 1000);
    return () => clearTimeout(t);
  }, [act]);

  useEffect(() => {
    if (!moment) return;
    const t = setTimeout(() => setMoment(false), 2600);
    return () => clearTimeout(t);
  }, [moment]);

  const drop = !reduce && (reveal || !entered);
  return (
    <motion.span
      layoutId={row.id}
      layout
      initial={drop ? { y: -80, opacity: 0 } : false}
      animate={{ y: 0, opacity: 1, scale: moment ? 1.15 : 1 }}
      exit={{ opacity: 0 }}
      transition={{ ...DROP, delay: drop && !reveal ? DROP_DELAY[place] : 0, layout: SPRING, scale: { duration: 0.4 } }}
      className={`block shrink-0 origin-bottom cursor-pointer ${box}`}
      onPointerEnter={() => setAct(true)}
      onClick={() => setAct(true)}
    >
      <Avatar id={row.avatarId} mood={moodForPlace(place)} className={`size-full ${act || moment ? 'av-act' : ''}`} />
    </motion.span>
  );
}

function OpenSpot({ box, hidden }: { box: string; hidden: boolean }) {
  return (
    <span className={`grid shrink-0 place-items-center rounded-full border-2 border-dashed border-line text-muted ${box}`}>
      {hidden && <span className="text-2xl font-black">?</span>}
    </span>
  );
}

function WinnerRibbon({ size }: { size: PodiumSize }) {
  return (
    <span
      className={`absolute right-0 top-0 rounded-bl-lg bg-ink font-semibold uppercase tracking-wide text-bg ${size === 'live' ? 'px-4 py-1.5 text-xl' : 'px-2 py-0.5 text-[11px]'}`}
    >
      Winner
    </span>
  );
}

export function YouTag() {
  return <span className="shrink-0 rounded-full border border-current px-1.5 text-[11px] font-medium leading-4">You</span>;
}

const placeName = (p: Place) => (p === 1 ? '1st place' : p === 2 ? '2nd place' : '3rd place');

/* ---------- Confetti: ~40 pieces, 1.2 s, then gone ---------- */

const CONFETTI_COLORS = ['#D4A72C', '#9BC53D', '#E8798F', '#7CC4F2', '#C7F064'];
const PIECES = 40;

function Confetti() {
  const [pieces] = useState(() =>
    Array.from({ length: PIECES }, (_, i) => {
      const angle = Math.PI * (1.05 + Math.random() * 0.9); // upward fan
      const dist = 60 + Math.random() * 110;
      return {
        i,
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        style: {
          '--x': `${Math.cos(angle) * dist}px`,
          '--y': `${Math.sin(angle) * dist + 60}px`,
          '--r': `${(Math.random() - 0.5) * 720}deg`,
        } as CSSProperties,
      };
    }),
  );
  const [done, setDone] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setDone(true), 1300);
    return () => clearTimeout(t);
  }, []);
  if (done) return null;
  return (
    <span aria-hidden className="pointer-events-none absolute left-1/2 top-1/3 z-10">
      {pieces.map((p) => (
        <span key={p.i} className="pod-confetti absolute block h-2.5 w-1.5 rounded-[1px]" style={{ ...p.style, background: p.color }} />
      ))}
    </span>
  );
}
