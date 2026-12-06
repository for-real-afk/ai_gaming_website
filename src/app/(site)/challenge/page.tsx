'use client';
import { ChallengeDayCard } from '@/components/challenge/ChallengeCard';
import { useChallengeSummary } from '@/components/challenge/useChallenge';
import { ChallengeStreak } from '@/components/ChallengeStreak';
import { weekMinutes } from '@/lib/event';
import { useIstNow } from '@/lib/useIstNow';

export default function ChallengePage() {
  const now = useIstNow();
  const { summary, error, reload } = useChallengeSummary();
  const at = now ? weekMinutes(now) : null;
  return (
    <div className="mx-auto max-w-4xl">
      <p className="text-sm text-muted">Play · Mon–Thu</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight md:text-5xl">Daily AI challenge</h1>
      <p className="mt-3 max-w-xl text-muted">Five quick questions a day, 30 seconds each. One try. Right answers, speed and your streak all earn points.</p>
      <div className="mt-6">
        <ChallengeStreak />
      </div>
      {error && (
        <button type="button" onClick={reload} className="mt-6 text-sm underline underline-offset-4">
          Couldn’t load the challenges. Try again
        </button>
      )}
      <ul className="mt-6 grid gap-4 md:grid-cols-2">
        {summary?.days.map((d) => (
          <li key={d.day}>
            <ChallengeDayCard d={d} at={at} compact />
          </li>
        ))}
      </ul>
    </div>
  );
}
