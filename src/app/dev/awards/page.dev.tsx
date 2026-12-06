'use client';
// DEV ONLY: awards podium states for sign-off. /dev/awards?s=<scenario>
import { notFound } from 'next/navigation';
import { useEffect, useState } from 'react';
import { PlaceList } from '@/components/awards/PlaceList';
import { Podium } from '@/components/awards/Podium';
import { competitionRank } from '@/lib/ranking';
import type { BoardRow } from '@/lib/types';

const NAMES = ['Aarav Mehta', 'Priya Nair', 'Rohan Kulkarni', 'Sneha Iyer', 'Vikram Rao', 'Ananya Desai', 'Kabir Shah', 'Meera Pillai', 'Arjun Bhat', 'Isha Kapoor'];
const DEPTS = ['Engineering', 'Delivery', 'Sales', 'Finance', 'HR', 'Ops'];

/** `points[i]` for person i, ranked with the same competition rule as the leaderboard. */
function board(points: readonly number[]): BoardRow[] {
  const people = points.map((p, i) => ({
    id: `p${String(i + 1).padStart(2, '0')}`,
    kind: 'user' as const,
    name: i < NAMES.length ? NAMES[i] : `${NAMES[i % NAMES.length].split(' ')[0]} ${String.fromCharCode(65 + (i % 26))}.`,
    avatarId: (i * 5) % 48,
    meta: DEPTS[i % DEPTS.length],
    points: p,
  }));
  return competitionRank(people, (x) => x.points, 'higher_is_better', (x) => x.name).map(({ item, rank }) => ({ ...item, rank }));
}

const descending = (n: number, top: number) => Array.from({ length: n }, (_, i) => top - i * 2);

const SCENARIOS: Record<string, { title: string; points: number[]; final?: boolean; me?: string }> = {
  normal: { title: 'Normal', points: descending(25, 96) },
  'tie-2nd': { title: 'Tie for 2nd', points: [96, 88, 88, 80, ...descending(10, 70)] },
  'only-2': { title: 'Only 2 players', points: [42, 30] },
  'me-3rd': { title: 'Logged-in user in 3rd', points: descending(12, 90), me: 'p03' },
  'me-37': { title: 'Logged-in user at #37', points: descending(45, 110), me: 'p37' },
  final: { title: 'Final mode', points: descending(12, 90), final: true, me: 'p03' },
  reveal: { title: 'Reveal mode (→ next place, ← back)', points: descending(12, 90), final: true },
};

export default function AwardsDev() {
  if (process.env.NODE_ENV !== 'development') notFound();
  return <Scenario />;
}

function Scenario() {
  const [key, setKey] = useState<string | null>(null);
  const [reveal, setReveal] = useState(0);
  const [shuffle, setShuffle] = useState(0);
  useEffect(() => setKey(new URLSearchParams(window.location.search).get('s') ?? 'normal'), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') setReveal((r) => Math.min(3, r + 1));
      if (e.key === 'ArrowLeft') setReveal((r) => Math.max(0, r - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const s = key ? SCENARIOS[key] : undefined;
  if (!s) return null;

  // "Reshuffle" rotates the top 4's points so places swap: avatars hop between steps, moods follow.
  const top = s.points.slice(0, 4);
  const rows = board([...top.map((_, i) => top[(i + shuffle) % top.length]), ...s.points.slice(4)]);

  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <nav className="mb-6 flex flex-wrap gap-2 text-sm">
        {Object.keys(SCENARIOS).map((k) => (
          <a key={k} href={`?s=${k}`} className={`rounded-full border border-line px-3 py-1 ${k === key ? 'bg-ink text-bg' : ''}`}>
            {k}
          </a>
        ))}
        <button type="button" onClick={() => setShuffle((n) => n + 1)} className="rounded-full border border-line px-3 py-1">
          Reshuffle top 4
        </button>
      </nav>
      <h1 className="mb-10 text-2xl font-semibold">{s.title}</h1>
      <Podium rows={rows} label={s.title} size="hero" final={s.final} currentId={s.me} reveal={key === 'reveal' ? reveal : undefined} />
      {key !== 'reveal' && <PlaceList rows={rows} label="4th onward" currentId={s.me} through={20} expandable />}
    </main>
  );
}
