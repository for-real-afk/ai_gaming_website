'use client';
// The Hot Seat: start screen ("How you score") here; the play screen loads as its own chunk after Start
// (or straight away when a refresh finds a run already going). The server owns the run and the clock.
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useState } from 'react';
import { DrToken } from './DrToken';
import { STUDIO } from './Stage';
import { hotSeatCall, ApiError, type HotSeatBody, type HotSeatState } from './api';
import { EVENT_POINTS_ANCHORS_PCT, LADDER, LIFELINES, WALK_AWAY_FROM_LEVEL } from '@/lib/hotseat/config';
import { hostLine } from '@/lib/hotseat/lines';
import { GAME_MAX_POINTS } from '@/lib/points';

const Loading = () => <div aria-hidden className="h-[34rem] animate-pulse rounded-3xl" style={{ background: STUDIO.bg }} />;
const HotSeatPlay = dynamic(() => import('./HotSeatPlay').then((m) => m.HotSeatPlay), { ssr: false, loading: Loading });

const fmt = (n: number) => n.toLocaleString('en-US');

/** What the client got from the server, and the server clock's offset from this browser's. */
export interface Synced {
  state: HotSeatState;
  offset: number;
}

export function HotSeatGame() {
  const [synced, setSynced] = useState<Synced | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const apply = useCallback((state: HotSeatState) => setSynced({ state, offset: state.view ? state.view.serverNow - Date.now() : 0 }), []);
  const run = useCallback(
    async (body?: HotSeatBody) => {
      setError(null);
      try {
        apply(await hotSeatCall(body));
      } catch (e) {
        setError(e instanceof ApiError ? e.message : 'Can’t reach the studio. Check your connection and try again.');
      }
    },
    [apply],
  );

  useEffect(() => {
    void run();
  }, [run]);

  if (synced?.state.view) return <HotSeatPlay synced={synced} apply={apply} />;
  if (!synced) return error ? <Reconnect error={error} onRetry={() => void run()} /> : <Loading />;

  const start = async () => {
    setBusy(true);
    await run({ type: 'start' });
    setBusy(false);
  };

  return (
    <div className="overflow-hidden rounded-3xl p-5 sm:p-8" style={{ background: `radial-gradient(120% 80% at 50% 0%, ${STUDIO.bg2}, ${STUDIO.bg} 70%)`, color: STUDIO.text }}>
      <div className="flex flex-col items-center gap-3 text-center">
        <DrToken state="intro" size={140} talking />
        <p className="max-w-md rounded-2xl px-4 py-2 font-medium" style={{ background: 'rgba(255,255,255,0.08)' }}>
          {hostLine('intro', {}, 0)}
        </p>
      </div>

      <h2 className="mt-6 text-lg font-bold">How you score</h2>
      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        <section className="rounded-2xl border p-4" style={{ borderColor: STUDIO.panelLine, background: STUDIO.panel }}>
          <h3 className="text-sm font-bold">The ladder</h3>
          <p className="mt-1 text-sm" style={{ color: STUDIO.muted }}>
            12 questions, each on a timer. Checkpoints at Q
            {LADDER.filter((r) => r.checkpoint)
              .map((r) => r.level)
              .join(' and Q')}
            : a wrong answer after one drops you back to it, not to zero. From Q{WALK_AWAY_FROM_LEVEL} you can walk away with what you have.
          </p>
          <ol className="mt-3 grid grid-cols-3 gap-1 text-xs tabular-nums sm:grid-cols-4">
            {LADDER.map((r) => (
              <li key={r.level} className="rounded-lg px-2 py-1" style={{ background: r.checkpoint ? 'rgba(245,165,36,0.25)' : 'rgba(255,255,255,0.06)', fontWeight: r.checkpoint ? 800 : 500 }}>
                Q{r.level} · {fmt(r.points)}
              </li>
            ))}
          </ol>
        </section>
        <section className="rounded-2xl border p-4" style={{ borderColor: STUDIO.panelLine, background: STUDIO.panel }}>
          <h3 className="text-sm font-bold">Lifelines, once each</h3>
          <ul className="mt-2 space-y-1.5 text-sm">
            {LIFELINES.map((l) => (
              <li key={l.id}>
                <span aria-hidden>{l.icon}</span> <b>{l.name}</b>
                <span style={{ color: STUDIO.muted }}> · {l.blurb}</span>
              </li>
            ))}
          </ul>
          <h3 className="mt-4 text-sm font-bold">Event points (max {GAME_MAX_POINTS})</h3>
          <p className="mt-1 text-sm" style={{ color: STUDIO.muted }}>
            Crowd Pulse is a simulated crowd, not other players’ answers. Show points to event points: {EVENT_POINTS_ANCHORS_PCT.map(([x, pct]) => `${fmt(x)} = ${pct}%`).join(' · ')}, in straight lines between.
          </p>
        </section>
      </div>

      <div className="mt-6 flex flex-col items-center gap-2 text-center">
        <button
          type="button"
          onClick={() => void start()}
          disabled={busy}
          className="rounded-full px-10 py-3 text-lg font-black shadow-lg disabled:opacity-60"
          style={{ background: STUDIO.amber, color: '#2a1800' }}
        >
          {busy ? 'Starting…' : 'Take the Hot Seat'}
        </button>
        <p className="text-xs" style={{ color: STUDIO.muted }}>
          One attempt per person. A refresh picks up where you left off. Keys: A–D to pick, Enter to lock.
          {synced.state.dryRun && ' Dry run: this is a test run and scores nothing.'}
        </p>
        {error && (
          <p role="alert" className="text-sm font-medium" style={{ color: STUDIO.wrong }}>
            {error}
          </p>
        )}
      </div>
    </div>
  );
}

export function Reconnect({ error, onRetry }: { error: string; onRetry: () => void }) {
  return (
    <div role="alert" className="rounded-3xl p-6 text-center" style={{ background: STUDIO.bg, color: STUDIO.text }}>
      <p>{error}</p>
      <button type="button" onClick={onRetry} className="mt-3 rounded-full px-6 py-2 font-bold" style={{ background: STUDIO.accent, color: '#1b2400' }}>
        Reconnect
      </button>
    </div>
  );
}
