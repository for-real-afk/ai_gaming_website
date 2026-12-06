'use client';
import { AnimatePresence, m as motion } from 'framer-motion';
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { BeatGlyph, LivePulse } from '@/components/Beat';
import { LiveBreakerGrid } from '@/components/breaker/LiveBreakerGrid';
import { LiveEscapeGrid } from '@/components/escape/LiveEscapeGrid';
import { LiveHeistGrid } from '@/components/heist/LiveHeistGrid';
import { Podium, useFrozenRows } from '@/components/awards/Podium';
import { Leaderboard } from '@/components/Leaderboard';
import { useBoard, useConnection, useFinalAwards, type BoardQuery } from '@/lib/data';
import { formatMinutes } from '@/lib/event';
import { useIstNow } from '@/lib/useIstNow';

const ROTATE_MS = 20_000;
const TOP_N = 10;

interface View {
  key: string;
  title: string;
  subtitle: string;
  query: BoardQuery;
  /** Agent Breaker grid instead of a ladder. */
  breaker?: boolean;
  /** Heist map-piece grid instead of a ladder. */
  heist?: boolean;
  /** Escape-room tiles instead of a ladder. */
  escape?: boolean;
  /** Awards podium (top 3, no list). */
  podium?: boolean;
}

const PODIUM_KEY = 'podium';

/** Venue screen: full-screen, no nav, rotates Overall → the podium → the game boards. Space pauses, arrows step. */
export default function LivePage() {
  const now = useIstNow(15_000);
  const connection = useConnection();
  const views = useMemo<View[]>(
    () => [
      { key: 'overall', title: 'Overall', subtitle: 'Top 3 at the end of the week win', query: { kind: 'overall' } },
      { key: PODIUM_KEY, title: 'Top 3 on the leaderboard', subtitle: 'Awards · winners announced Friday 11 December', query: { kind: 'overall' }, podium: true },
      { key: 'breaker', title: 'Agent Breaker', subtitle: 'Every player vs the Guardian, live', query: { kind: 'game', activityId: 'agent-breaker' }, breaker: true },
      { key: 'heist', title: 'The Honeyhollow Heist', subtitle: 'Honey Map pieces, live · three pieces win Key #2', query: { kind: 'game', activityId: 'honeyhollow-heist' }, heist: true },
      { key: 'escape', title: 'Midnight at the Lab', subtitle: 'Eight rooms, one PHANTOM · escape for Key #3', query: { kind: 'game', activityId: 'escape-room' }, escape: true },
      { key: 'hot-seat', title: 'The Hot Seat: AI Edition', subtitle: 'Twelve questions, one seat', query: { kind: 'game', activityId: 'hot-seat' } },
    ],
    [],
  );

  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  /** Closing-ceremony reveal on the podium view: places shown so far (0–3), null = off. */
  const [reveal, setReveal] = useState<number | null>(null);
  const podiumIndex = views.findIndex((v) => v.key === PODIUM_KEY);
  // ?view=<key> starts on a given board (handy for the venue operator and for checks). ?reveal starts the ceremony reveal.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const want = q.has('reveal') ? PODIUM_KEY : q.get('view');
    const i = want ? views.findIndex((v) => v.key === want) : -1;
    if (i >= 0) setIndex(i);
    if (q.has('reveal')) setReveal(0);
    // only on first load
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (paused || reveal !== null) return;
    const id = setInterval(() => setIndex((i) => i + 1), ROTATE_MS);
    return () => clearInterval(id);
  }, [paused, index, reveal]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (reveal !== null) {
        // Reveal mode: → shows the next place (3rd, 2nd, 1st), ← takes one back, Esc leaves.
        if (e.key === 'ArrowRight') setReveal((r) => Math.min(3, (r ?? 0) + 1));
        else if (e.key === 'ArrowLeft') setReveal((r) => Math.max(0, (r ?? 0) - 1));
        else if (e.key === 'Escape') setReveal(null);
        return;
      }
      if (e.key === ' ') {
        e.preventDefault();
        setPaused((p) => !p);
      } else if (e.key === 'ArrowRight') setIndex((i) => i + 1);
      else if (e.key === 'ArrowLeft') setIndex((i) => i - 1 + views.length);
      else if ((e.key === 'r' || e.key === 'R') && podiumIndex >= 0) {
        setIndex(podiumIndex);
        setReveal(0);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [views.length, reveal, podiumIndex]);

  const position = ((index % views.length) + views.length) % views.length;
  const view = views[position];

  return (
    <div data-theme="dark" className="flex min-h-dvh flex-col bg-bg px-6 py-6 text-ink lg:px-14 lg:py-10">
      <header className="flex items-center justify-between gap-6">
        <div className="flex items-center gap-3 text-2xl font-semibold tracking-tight">
          <BeatGlyph className="h-5 w-7 text-accent" />
          AI Week
          <span className="hidden font-normal text-muted md:inline">· 7–11 December</span>
        </div>
        <div className="flex items-center gap-6">
          {/* Fixed widths: the pulse label and the clock fill in after load without moving anything (CLS). */}
          <LivePulse state={connection} className="min-w-32 justify-center text-sm" />
          <span className="inline-block min-w-[8ch] text-right text-3xl font-medium tabular-nums">{now ? formatMinutes(now.minutes) : '—'}</span>
        </div>
      </header>

      <div className="mt-10 grid flex-1 gap-14">
        <main>
          <div className="mb-6 flex items-end justify-between gap-6">
            <div>
              <p className="text-lg text-muted">{view.subtitle}</p>
              <h1 className="text-5xl font-semibold tracking-tight lg:text-6xl">{view.title}</h1>
            </div>
            <ol aria-label="Boards in rotation" className="flex gap-2 pb-3">
              {views.map((v, i) => (
                <li key={v.key} className={`h-1.5 rounded-full transition-all ${i === position ? 'w-8 bg-accent' : 'w-3 bg-line'}`}>
                  <span className="sr-only">{v.title}</span>
                </li>
              ))}
            </ol>
          </div>
          <AnimatePresence mode="wait">
            <motion.div key={view.key} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.35 }}>
              <LiveBoard view={view} reveal={view.podium ? reveal : null} />
            </motion.div>
          </AnimatePresence>
        </main>

      </div>

      <footer className="mt-8 flex items-center gap-4 text-sm text-muted">
        <div className="h-0.5 flex-1 overflow-hidden rounded-full bg-line">
          {!paused && reveal === null && (
            <div key={`${position}-${index}`} className="rotate-progress h-full bg-accent" style={{ '--rotate-ms': `${ROTATE_MS}ms` } as CSSProperties} />
          )}
        </div>
        <span>
          {reveal !== null
            ? `Reveal · ${reveal}/3 · → next place · ← back · Esc to leave`
            : paused
              ? 'Paused · Space to resume'
              : 'Space to pause · ← → to switch · R to reveal the podium'}
        </span>
      </footer>
    </div>
  );
}

/** Only the board on screen is fetched and subscribed. */
function LiveBoard({ view, reveal }: { view: View; reveal: number | null }) {
  if (view.breaker) return <LiveBreakerGrid />;
  if (view.heist) return <LiveHeistGrid />;
  if (view.escape) return <LiveEscapeGrid />;
  if (view.podium) return <LivePodium view={view} reveal={reveal} />;
  return <LadderBoard view={view} />;
}

/** Large, centred, no list. Reveal mode remounts the podium so each place plays its entrance. */
function LivePodium({ view, reveal }: { view: View; reveal: number | null }) {
  const board = useBoard(view.query);
  const final = useFinalAwards().has('top-3');
  const rows = useFrozenRows(board.rows, final);
  return (
    <div className="mx-auto max-w-5xl pt-16">
      <Podium key={reveal === null ? 'live' : 'reveal'} rows={rows} label={view.title} size="live" final={final} reveal={reveal ?? undefined} />
    </div>
  );
}

function LadderBoard({ view }: { view: View }) {
  const board = useBoard(view.query);
  return (
    <Leaderboard
      rows={board.rows}
      status={board.status}
      onRetry={board.refetch}
      label={`${view.title} leaderboard`}
      topN={TOP_N}
      layout="ladder"
      size="xl"
    />
  );
}
