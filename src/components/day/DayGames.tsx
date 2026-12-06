'use client';
import Link from 'next/link';
import { Avatar, moodForRank } from '@/components/Avatar';
import { PartChip } from '@/components/Chips';
import { ChallengeDayCard } from '@/components/challenge/ChallengeCard';
import { useChallengeSummary } from '@/components/challenge/useChallenge';
import { useBoard } from '@/lib/data';
import { formatTime, formatWindow, getDay, windowState } from '@/lib/event';
import type { Activity } from '@/lib/types';

interface DayGamesProps {
  /** That night's game(s) and the daily challenge. */
  activities: readonly Activity[];
  /** Absolute minutes now (null before mount). */
  nowAt: number | null;
}

export function DayGames({ activities, nowAt }: DayGamesProps) {
  if (!activities.length) {
    return (
      <div className="rounded-2xl border border-dashed border-line px-6 py-10">
        <p className="font-semibold">Nothing to play today</p>
        <p className="mt-1 text-sm text-muted">See the Games page for what opens next.</p>
      </div>
    );
  }
  return (
    <ul className="grid gap-4 md:grid-cols-2">
      {activities.map((a) => (
        <li key={a.id}>{a.kind === 'game' ? <GameCard activity={a} nowAt={nowAt} /> : <ChallengeCard activity={a} nowAt={nowAt} />}</li>
      ))}
    </ul>
  );
}

/** "Open now · closes 4:00 pm" / "Opens Tue at 9:30 pm" / "Closed · see results". */
export function windowLabel(a: Activity, nowAt: number | null): { text: string; live: boolean } {
  const day = getDay(a.dayNumber);
  if (nowAt === null || !a.start) return { text: formatWindow(a), live: false };
  const w = windowState(a, nowAt);
  if (w === 'open') {
    const closesTomorrow = a.endDayOffset === 1 && Math.floor(nowAt / 1440) === (a.dayNumber ?? 0) - 1;
    return { text: `Open now · closes ${a.end ? formatTime(a.end) : ''}${closesTomorrow ? ' tomorrow' : ''}`, live: true };
  }
  if (w === 'before') return { text: `Opens ${day?.weekday ?? ''} at ${formatTime(a.start)}`, live: false };
  return { text: 'Closed · see results', live: false };
}

function GameCard({ activity, nowAt }: { activity: Activity; nowAt: number | null }) {
  const board = useBoard({ kind: 'game', activityId: activity.id });
  const top = board.rows.slice(0, 3);
  const label = windowLabel(activity, nowAt);
  return (
    <Link href={`/games/${activity.id}`} className="group flex h-full flex-col rounded-2xl border border-line bg-card p-5 transition-colors hover:border-ink/30">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className={label.live ? 'font-semibold text-live-ink' : 'text-muted'}>{label.text}</span>
        <PartChip part={activity.part} />
      </div>
      <h3 className="mt-2 text-lg font-semibold group-hover:underline group-hover:underline-offset-4">{activity.name}</h3>
      <p className="mt-0.5 text-sm text-muted">Game night · solo · highest score wins · {formatWindow(activity)}</p>

      <div className="mt-5 border-t border-line pt-4">
        {board.status === 'loading' ? (
          <div aria-hidden className="space-y-2">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-7 animate-pulse rounded-md bg-surface" />
            ))}
          </div>
        ) : top.length ? (
          <ol aria-label={`${activity.name} top three`} className="space-y-2">
            {top.map((r) => (
              <li key={r.id} className="flex h-7 items-center gap-2.5 text-sm">
                <span className="w-4 text-right font-semibold tabular-nums">{r.rank}</span>
                <Avatar id={r.avatarId} mood={moodForRank(r.rank)} size={26} />
                <span className="min-w-0 flex-1 truncate">{r.name}</span>
                <span className="tabular-nums text-muted">{r.value ?? `${r.points} pts`}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-muted">No scores yet.</p>
        )}
      </div>
    </Link>
  );
}

/** The day's challenge, with your status for it (locked / open / done / closed). */
function ChallengeCard({ activity, nowAt }: { activity: Activity; nowAt: number | null }) {
  const { summary } = useChallengeSummary();
  const d = summary?.days.find((x) => x.day === activity.dayNumber);
  if (!d) return <div aria-hidden className="h-full min-h-44 animate-pulse rounded-2xl bg-surface" />;
  return <ChallengeDayCard d={d} at={nowAt} compact />;
}
