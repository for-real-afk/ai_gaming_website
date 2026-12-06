'use client';
// §9 pre-game screen (how to play · how you score · max points + boards · window · Start) and the in-game
// "Score: N ⓘ" chip that reopens the same rules. Rules text comes from lib/rules.ts.
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useGameStatus } from '@/components/games/GameCards';
import { getActivity, weekMinutes } from '@/lib/event';
import { rulesFor, type Rules } from '@/lib/rules';
import { useIstNow } from '@/lib/useIstNow';

/* ---------- live score: games call reportScore, the chip reads it ---------- */

let liveScore = 0;
const listeners = new Set<() => void>();
export function reportScore(n: number): void {
  if (n === liveScore) return;
  liveScore = n;
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const useLiveScore = () => useSyncExternalStore(subscribe, () => liveScore, () => 0);

/* ---------- rules card ---------- */

export function RulesCard({ rules, window }: { rules: Rules; window?: string }) {
  return (
    <div className="text-left">
      <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">How to play</h3>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        {rules.howToPlay.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
      <h3 className="mt-5 text-sm font-semibold uppercase tracking-wide text-muted">How you score</h3>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        {rules.howYouScore.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
      <dl className="mt-5 grid gap-3 rounded-xl bg-surface p-4 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-muted">Max points</dt>
          <dd className="text-lg font-semibold tabular-nums">{rules.maxPoints}</dd>
        </div>
        <div>
          <dt className="text-muted">Counts on</dt>
          <dd className="font-medium">{rules.boards.join(' · ')}</dd>
        </div>
        {window && (
          <div>
            <dt className="text-muted">Window</dt>
            <dd className="font-medium">{window}</dd>
          </div>
        )}
      </dl>
      <p className="mt-2 text-xs text-muted">Game and challenge points are yours alone; they never count towards the VP board.</p>
    </div>
  );
}

/* ---------- pre-game gate ---------- */

/** Wraps a game: shows the rules + Start once per browser session, then the game with the score chip. */
export function PreGame({ id, children }: { id: string; children: ReactNode }) {
  const rules = rulesFor(id);
  const now = useIstNow(15_000);
  const key = `pregame:${id}`;
  const [started, setStarted] = useState<boolean | null>(null);
  const gameStatus = useGameStatus();
  useEffect(() => {
    reportScore(0);
    setStarted(sessionStorage.getItem(key) === '1');
  }, [key]);
  const a = getActivity(id);
  const window = a && now ? gameStatus(a, weekMinutes(now)).text : undefined;

  if (!rules) return <>{children}</>;
  if (started === null) return <div aria-hidden className="h-96 animate-pulse rounded-2xl bg-surface" />;
  if (!started)
    return (
      <section className="mx-auto max-w-2xl rounded-2xl border border-line bg-card p-5 md:p-8">
        <h2 className="text-2xl font-semibold tracking-tight">{rules.title}</h2>
        <div className="mt-5">
          <RulesCard rules={rules} window={window} />
        </div>
        <button
          type="button"
          onClick={() => {
            sessionStorage.setItem(key, '1');
            setStarted(true);
          }}
          className="mt-6 h-12 w-full rounded-xl bg-accent px-8 font-semibold text-accent-ink sm:w-auto"
        >
          Start
        </button>
      </section>
    );
  return (
    <>
      {children}
      <ScoreChip rules={rules} window={window} />
    </>
  );
}

/* ---------- in-game chip ---------- */

export function ScoreChip({ rules, window }: { rules: Rules; window?: string }) {
  const score = useLiveScore();
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <div className="fixed bottom-20 right-4 z-30 flex items-center gap-1 rounded-full border border-line bg-card py-1 pl-4 pr-1 text-sm shadow-lg shadow-black/5 sm:bottom-4">
        <span className="font-semibold tabular-nums" aria-live="polite">
          Score: {score}
        </span>
        <button
          type="button"
          onClick={() => ref.current?.showModal()}
          aria-label="How you score"
          className="grid size-8 place-items-center rounded-full text-muted hover:bg-surface hover:text-ink"
        >
          ⓘ
        </button>
      </div>
      <dialog ref={ref} className="m-auto w-[min(92vw,40rem)] rounded-2xl border border-line bg-card p-5 text-ink backdrop:bg-black/40 md:p-6" onClick={(e) => e.target === ref.current && ref.current?.close()}>
        <div className="flex items-start justify-between gap-4">
          <h2 className="text-xl font-semibold">{rules.title}</h2>
          <button type="button" onClick={() => ref.current?.close()} className="rounded-lg px-2 py-1 text-sm text-muted hover:bg-surface">
            Close
          </button>
        </div>
        <div className="mt-4">
          <RulesCard rules={rules} window={window} />
        </div>
      </dialog>
    </>
  );
}
