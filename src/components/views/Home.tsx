'use client';
// §1 Home, in order: hero · Play now · today's AI challenge · The Ladder + VP standings · How points work ·
// a quiet line to the booking platform (schedule and booths live there, not here).
import Link from 'next/link';
import { LivePulse } from '@/components/Beat';
import { Leaderboard } from '@/components/Leaderboard';
import { TodayChallenge } from '@/components/challenge/ChallengeCard';
import { PlayNow } from '@/components/games/GameCards';
import { VpStandingsCard } from '@/components/vp/VpBoard';
import { useBoard, useConnection, useMe } from '@/lib/data';
import { DAYS, SITE, dayForDate, weekMinutes, type IstNow } from '@/lib/event';
import { useIstNow } from '@/lib/useIstNow';
import { BOOKING_URL } from '@/lib/windows';

const LAST_CHALLENGE_DAY = 4;

/** initialNow comes from the server so Play now / today's challenge are in the HTML (LCP) instead of after hydration. */
export function Home({ initialNow }: { initialNow: IstNow }) {
  const now = useIstNow(30_000, initialNow); // refreshes every 30 s and on tab focus; honours ?t=HH:MM&date=YYYY-MM-DD
  const overall = useBoard({ kind: 'overall' });
  const connection = useConnection();
  const me = useMe();
  const at = now ? weekMinutes(now) : null;
  const day = now ? dayForDate(now.date) : undefined;
  // Before the week: Monday's card; after Thursday: Thursday's (results).
  const challengeDay = day ? Math.min(day.number, LAST_CHALLENGE_DAY) : now && now.date > DAYS[DAYS.length - 1].date ? LAST_CHALLENGE_DAY : 1;

  return (
    <div className="mx-auto max-w-5xl">
      <header>
        <h1 className="text-5xl font-black leading-[0.95] tracking-[-0.03em] md:text-[88px]">{SITE.name}</h1>
        <p className="mt-3 text-sm font-medium text-muted">{SITE.subtitle}</p>
      </header>

      <div className="mt-8 grid gap-8 md:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] md:gap-10">
        <div>
          {at === null ? <div aria-hidden className="h-56 animate-pulse rounded-2xl bg-surface" /> : <PlayNow at={at} />}
          {at !== null && <TodayChallenge dayNumber={challengeDay} at={at} />}
        </div>

        <section aria-labelledby="ladder-heading">
          <div className="mb-2 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <h2 id="ladder-heading" className="text-lg font-semibold">
                The Ladder
              </h2>
              <LivePulse state={connection} />
            </div>
            <Link href="/leaderboard" className="text-sm text-muted hover:text-ink">
              All boards
            </Link>
          </div>
          <p className="mb-4 text-sm text-muted">Game and challenge points, whole week.</p>
          <Leaderboard
            rows={overall.rows}
            status={overall.status}
            onRetry={overall.refetch}
            label="The Ladder"
            currentId={me?.id}
            topN={5}
            layout="ladder"
          />
          <div className="mt-6">
            <VpStandingsCard />
          </div>
        </section>
      </div>

      <p className="mt-10">
        <Link href="/points" className="font-medium underline decoration-line underline-offset-4 hover:decoration-ink">
          How points work
        </Link>
      </p>
      {/* Hidden until NEXT_PUBLIC_BOOKING_URL is set: no placeholder on Home. */}
      {BOOKING_URL && (
        <p className="mt-6 text-sm text-muted">
          Schedule and booth bookings →{' '}
          <a href={BOOKING_URL} target="_blank" rel="noreferrer noopener" className="underline underline-offset-4 hover:text-ink">
            {BOOKING_URL.replace(/^https?:\/\//, '')}
          </a>
        </p>
      )}
    </div>
  );
}
