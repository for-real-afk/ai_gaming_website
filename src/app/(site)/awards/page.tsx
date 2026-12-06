'use client';
import Link from 'next/link';
import { Avatar } from '@/components/Avatar';
import { PlaceList } from '@/components/awards/PlaceList';
import { Podium, useFrozenRows, type PodiumSize } from '@/components/awards/Podium';
import { useBoard, useFinalAwards, useMe, type BoardQuery } from '@/lib/data';
import { DAYS, GAMES, getActivity, getDay, weekMinutes, windowState } from '@/lib/event';
import { HOTSEAT_ACTIVITY_ID } from '@/lib/hotseat/config';
import { DAILY_CHAMPION } from '@/lib/points';
import type { EventDay } from '@/lib/types';
import { useIstNow } from '@/lib/useIstNow';

// Standings are live until an award's is_final flag is set (Friday 11 December); then that podium freezes.

export default function AwardsPage() {
  const finals = useFinalAwards();
  const me = useMe();
  const final = finals.has('top-3');
  // Awards are calculated only after the last game (the Hot Seat, Friday night) closes.
  const now = useIstNow();
  const hotSeat = getActivity(HOTSEAT_ACTIVITY_ID);
  const hotSeatOpen = !now || !hotSeat || windowState(hotSeat, weekMinutes(now)) !== 'closed';
  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">Awards</h1>
        <span className="rounded-full border border-line px-2.5 py-0.5 text-xs font-medium text-muted">
          {final ? 'Final' : hotSeatOpen ? 'Final after Hot Seat closes' : 'Live standings: these can still change'}
        </span>
      </div>
      <p className="mt-2 text-muted">
        Winners announced Friday 11 December.{' '}
        <Link href="/points" className="font-medium text-ink underline underline-offset-4">
          How points work
        </Link>
      </p>

      <section className="mt-10" aria-labelledby="top3">
        <h2 id="top3" className="text-2xl font-semibold md:text-3xl">
          Top 3 on the leaderboard
        </h2>
        <p className="mt-1 text-sm text-muted">The three people with the most points across the week.</p>
        <div className="mx-auto mt-8 max-w-3xl">
          <BoardPodium query={{ kind: 'overall' }} label="Top 3 on the leaderboard" size="hero" final={final} currentId={me?.id} through={20} expandable />
        </div>
      </section>

      <section className="mt-16" aria-labelledby="games">
        <h2 id="games" className="text-lg font-semibold">
          Game Champions
        </h2>
        <p className="mt-1 text-sm text-muted">The top scorers of each game night.</p>
        <ul className="mt-6 grid gap-12 md:grid-cols-2 md:gap-8 xl:grid-cols-4">
          {GAMES.map((g) => (
            <li key={g.id}>
              <Link href={`/games/${g.id}`} className="font-semibold underline-offset-4 hover:underline">
                {g.name}
              </Link>
              <p className="mb-6 text-xs text-muted">{getDay(g.dayNumber)?.weekday ?? ''} night</p>
              <BoardPodium
                query={{ kind: 'game', activityId: g.id }}
                label={`${g.name} champions`}
                size="compact"
                final={finals.has('game-champions')}
                currentId={me?.id}
                through={10}
              />
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-16" aria-labelledby="daily">
        <h2 id="daily" className="text-lg font-semibold">
          Daily Champions
        </h2>
        <p className="mt-1 text-sm text-muted">One winner per day, Mon–Thu: the day’s top points earner.</p>
        <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {DAYS.filter((d) => d.number <= 4).map((d) => (
            <DailyCard key={d.number} day={d} final={finals.has('daily-champion')} currentId={me?.id} />
          ))}
        </ul>
      </section>

      <section className="mt-12">
        <div className="rounded-2xl border border-dashed border-line p-6 text-muted">
          <p className="text-xs font-semibold uppercase tracking-wide">Coming in January</p>
          <h2 className="mt-1 text-lg font-semibold">Best Team Commitment</h2>
          <p className="mt-1 max-w-xl text-sm">
            Awarded at the 30-day check to the team that moved the most adopted solutions into use.
          </p>
        </div>
      </section>
    </div>
  );
}

interface BoardPodiumProps {
  query: BoardQuery;
  label: string;
  size: PodiumSize;
  final: boolean;
  currentId?: string;
  through: number;
  expandable?: boolean;
}

function BoardPodium({ query, label, size, final, currentId, through, expandable }: BoardPodiumProps) {
  const board = useBoard(query);
  const rows = useFrozenRows(board.rows, final);
  if (board.status === 'loading') return <div aria-hidden className={`animate-pulse rounded-xl bg-surface ${size === 'hero' ? 'h-72' : 'h-56'}`} />;
  if (board.status === 'error')
    return (
      <p role="alert" className="text-sm text-muted">
        Couldn’t load these standings.{' '}
        <button type="button" onClick={board.refetch} className="font-medium text-ink underline underline-offset-4">
          Try again
        </button>
      </p>
    );
  return (
    <>
      <Podium rows={rows} label={label} size={size} final={final} currentId={currentId} />
      <PlaceList rows={rows} label={`${label}: 4th onward`} currentId={currentId} through={through} expandable={expandable} />
    </>
  );
}

function DailyCard({ day, final, currentId }: { day: EventDay; final: boolean; currentId?: string }) {
  const now = useIstNow();
  // DAILY_CHAMPION (points.ts): the challenge board already breaks ties by earliest finish.
  const board = useBoard({ kind: DAILY_CHAMPION.board, day: day.number });
  const settled = final || (now !== null && now.date > day.date);
  const champions = board.rows.filter((r) => r.rank === 1);
  const leader = board.rows[0];
  return (
    <li className="rounded-2xl border border-line p-5">
      <p className="font-semibold">
        {day.weekday} {Number(day.date.slice(8))} Dec
      </p>
      <div className="mt-3 flex min-h-14 items-center gap-3">
        {!settled || board.status !== 'ready' ? (
          leader && now !== null && now.date === day.date ? (
            <p className="text-sm">
              <span className="text-xs font-medium uppercase tracking-wide text-muted">Today’s leader</span>
              <br />
              <span className="font-semibold">{leader.name}</span> <span className="tabular-nums text-muted">· {leader.points} pts</span>
            </p>
          ) : (
            <p className="text-sm text-muted">Decided on {day.weekday}</p>
          )
        ) : champions.length ? (
          <>
            <span className="flex -space-x-3">
              {champions.slice(0, 3).map((r) => (
                <Avatar key={r.id} id={r.avatarId} mood="smug" size={44} />
              ))}
            </span>
            <div className="min-w-0">
              <p className="text-xs font-medium uppercase tracking-wide text-muted">Champion{champions.length > 1 ? 's' : ''}</p>
              {champions.map((r) => (
                <p key={r.id} className={`truncate font-semibold ${r.id === currentId ? 'rounded bg-you px-1 text-you-ink' : ''}`}>
                  {r.name}
                  {r.id === currentId ? ' · You' : ''}
                </p>
              ))}
              <p className="text-sm tabular-nums text-muted">{champions[0].points} pts</p>
            </div>
          </>
        ) : (
          <p className="text-sm text-muted">No points that day</p>
        )}
      </div>
    </li>
  );
}
