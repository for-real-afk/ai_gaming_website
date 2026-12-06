'use client';
import { withWindow, type WindowEdits } from '@/lib/windowEdits';
// §1 Home "Play now" card and the Games grid. Every state and countdown comes from the windows config (lib/windows.ts
// via event.ts): Locked "Opens Tue 21:30" · Open "Closes Wed 16:00" · Closed "See results".
import Link from 'next/link';
import { createContext, useContext, type ReactNode } from 'react';
import { GAMES, formatCountdown, gameStatus as windowStatus, type GameStatus } from '@/lib/event';
import type { Activity } from '@/lib/types';

const STATE_STYLE: Record<GameStatus['state'], string> = {
  open: 'bg-accent text-accent-ink',
  locked: 'bg-surface text-muted',
  closed: 'bg-surface text-muted',
};
const STATE_LABEL: Record<GameStatus['state'], string> = { open: 'Open', locked: 'Locked', closed: 'Closed' };

/** Server state the window config can't know: dry run (every game open) and §10 admin overrides. */
export interface GameControlState {
  dryRun: boolean;
  override: Record<string, 'open' | 'closed'>;
  /** This organiser is in test mode: every game open for them only. */
  testMode?: boolean;
  /** Admin → Games window edits (IST). */
  windows?: WindowEdits;
}
const GameControlContext = createContext<GameControlState>({ dryRun: false, override: {} });
export function GameControlProvider({ value, children }: { value: GameControlState; children: ReactNode }) {
  return <GameControlContext.Provider value={value}>{children}</GameControlContext.Provider>;
}

/** Window status, then the admin override, then the dry run (same order as the server's assertGameOpen). */
export function useGameStatus(): (a: Activity, at: number) => GameStatus {
  const c = useContext(GameControlContext);
  return (a, at) => {
    if (c.testMode) return { state: 'open', text: 'Test mode', target: null };
    const o = c.override[a.id];
    if (o === 'closed') return { state: 'closed', text: 'Paused', target: null };
    if (o === 'open') return { state: 'open', text: 'Forced open', target: null };
    if (c.dryRun) return { state: 'open', text: 'Dry run', target: null };
    return windowStatus(withWindow(a, c.windows), at);
  };
}

/** The game that is open now, else the next one to unlock, else null (all closed). */
function featuredGame(at: number, gameStatus: (a: Activity, at: number) => GameStatus): { game: Activity; status: GameStatus } | null {
  const all = GAMES.map((game) => ({ game, status: gameStatus(game, at) }));
  return all.find((g) => g.status.state === 'open') ?? all.find((g) => g.status.state === 'locked') ?? null;
}

export function PlayNow({ at }: { at: number }) {
  const f = featuredGame(at, useGameStatus());
  if (!f)
    return (
      <section className="rounded-2xl border border-line bg-card p-5">
        <p className="text-sm font-semibold uppercase tracking-wide text-muted">Play now</p>
        <p className="mt-2 text-2xl font-semibold">All four games have closed.</p>
        <Link href="/leaderboard?tab=game" className="mt-3 inline-block font-medium underline underline-offset-4">
          See the results
        </Link>
      </section>
    );
  const { game, status } = f;
  const open = status.state === 'open';
  return (
    <section className={`rounded-2xl border p-5 ${open ? 'border-accent-line bg-card' : 'border-line bg-card'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold uppercase tracking-wide text-muted">{open ? 'Play now' : 'Next game'}</p>
        <StateChip status={status} />
      </div>
      <h2 className="mt-2 text-2xl font-semibold tracking-tight md:text-3xl">{game.name}</h2>
      <p className="mt-1 text-muted">{game.description}</p>
      <p className="mt-4 text-lg font-semibold tabular-nums" aria-live="polite">
        {open ? 'Closes in ' : 'Unlocks in '}
        {status.target !== null ? formatCountdown(status.target - at) : ''}
      </p>
      <Link
        href={open ? `/games/${game.id}/play` : `/games/${game.id}`}
        className={`mt-4 inline-flex h-12 items-center rounded-xl px-6 font-semibold ${open ? 'bg-accent text-accent-ink' : 'border border-line'}`}
      >
        {open ? 'Play' : 'How it works'}
      </Link>
    </section>
  );
}

export function StateChip({ status }: { status: GameStatus }) {
  return (
    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATE_STYLE[status.state]}`}>
      {STATE_LABEL[status.state]} · {status.text}
    </span>
  );
}

export function GamesGrid({ at }: { at: number }) {
  const gameStatus = useGameStatus();
  return (
    <ul className="grid gap-4 sm:grid-cols-2">
      {GAMES.map((g) => {
        const status = gameStatus(g, at);
        return (
          <li key={g.id} className="flex flex-col rounded-2xl border border-line bg-card p-5">
            <StateChip status={status} />
            <h2 className="mt-3 text-xl font-semibold">{g.name}</h2>
            <p className="mt-1 flex-1 text-sm text-muted">{g.description}</p>
            <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
              {status.state === 'open' ? (
                <Link href={`/games/${g.id}/play`} className="rounded-xl bg-accent px-4 py-2 font-semibold text-accent-ink">
                  Play
                </Link>
              ) : (
                <Link href={`/games/${g.id}`} className="rounded-xl border border-line px-4 py-2 font-medium">
                  {status.text === 'See results' ? 'See results' : 'How it works'}
                </Link>
              )}
              <Link href={`/leaderboard?tab=game&game=${g.id}`} className="text-muted underline underline-offset-4 hover:text-ink">
                Leaderboard
              </Link>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
