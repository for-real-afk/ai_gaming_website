'use client';
import Link from 'next/link';
import { Avatar } from '@/components/Avatar';
import { ChallengeStreak } from '@/components/ChallengeStreak';
import { MySolutions } from '@/components/solutions/SolutionCreation';
import { useMe } from '@/lib/data';

export default function ProfilePage() {
  const me = useMe();
  if (!me) return <p className="text-muted">Loading your profile…</p>;
  return (
    <div className="mx-auto max-w-2xl">
      <div className="flex items-center gap-4">
        <span className="grid size-16 place-items-center overflow-hidden rounded-full border border-line bg-surface">
          <Avatar id={me.avatarId} size={60} />
        </span>
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">{me.name}</h1>
          {me.email && <p className="text-sm text-muted">{me.email}</p>}
        </div>
      </div>
      <div className="mt-8 flex flex-wrap gap-2 text-sm">
        <ChallengeStreak />
      </div>
      <ul className="mt-8 space-y-2 text-sm">
        <li><Link className="underline" href="/leaderboard">Your place on the leaderboard</Link></li>
        <li><Link className="underline" href="/points">How points work</Link></li>
        <li><Link className="underline" href="/solutions">Log a solution you built with AI</Link></li>
      </ul>
      <MySolutions />
    </div>
  );
}
