import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ChallengePlay } from '@/components/challenge/ChallengePlay';
import { isChallengeDay } from '@/lib/challenge/shared';

export const metadata: Metadata = { title: 'Daily AI challenge' };

export default async function ChallengeDayPage({ params }: { params: Promise<{ day: string }> }) {
  const day = Number((await params).day);
  if (!isChallengeDay(day)) notFound();
  return (
    <div className="mx-auto max-w-3xl">
      <ChallengePlay day={day} />
    </div>
  );
}
