'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { LivePulse } from '@/components/Beat';
import { Leaderboard } from '@/components/Leaderboard';
import { VpBoardView } from '@/components/vp/VpBoard';
import { useBoard, useConnection, useMe, type BoardQuery } from '@/lib/data';
import { DAYS, GAMES, dayForDate } from '@/lib/event';
import { useIstNow } from '@/lib/useIstNow';

// §5 tabs: Overall (The Ladder: game + challenge points) · VP · Per game (raw score) · Daily challenge.
type Tab = 'overall' | 'vp' | 'game' | 'challenge';
const TABS: readonly { id: Tab; label: string }[] = [
  { id: 'overall', label: 'Overall' },
  { id: 'vp', label: 'VP' },
  { id: 'game', label: 'Per game' },
  { id: 'challenge', label: 'Daily challenge' },
];
const isTab = (v: string | null): v is Tab => TABS.some((t) => t.id === v);
const CHALLENGE_DAYS = DAYS.filter((d) => d.number <= 4);
const WEEK = 0;

const CAPTION: Record<Tab, string> = {
  overall: 'The Ladder: game points plus daily challenge points, 480 max. The top 3 win the leaderboard award.',
  vp: 'Booth scans, logged solutions and the booth baseline, added up per VP.',
  game: 'Raw game scores. Equal scores: whoever got there first ranks higher. The top scorer is the Game Champion.',
  challenge: 'Daily AI challenge scores. Equal scores: whoever finished first ranks higher.',
};

export default function LeaderboardPage() {
  const now = useIstNow();
  const me = useMe();
  const connection = useConnection();
  const [tab, setTab] = useState<Tab>('overall');
  const [game, setGame] = useState(GAMES[0].id);
  const [pickedDay, setPickedDay] = useState<number | null>(null);
  const today = Math.min((now ? dayForDate(now.date)?.number : undefined) ?? 1, 4);
  const challengeDay = pickedDay ?? today;

  // /leaderboard?tab=vp (Home card) · ?board=challenge (challenge results screen).
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const t = q.get('tab');
    if (isTab(t)) setTab(t);
    const g = q.get('game');
    if (g && GAMES.some((x) => x.id === g)) setGame(g);
    if (q.get('board') === 'challenge') setTab('challenge');
  }, []);

  const query: BoardQuery =
    tab === 'game' ? { kind: 'game', activityId: game } : tab === 'challenge' ? { kind: 'challenge', day: challengeDay === WEEK ? null : challengeDay } : { kind: 'overall' };
  const board = useBoard(query);

  return (
    <div className="mx-auto max-w-3xl">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">Leaderboard</h1>
        {tab !== 'vp' && <LivePulse state={connection} />}
        <Link href="/points" className="ml-auto text-sm text-muted underline underline-offset-4 hover:text-ink">
          How points work
        </Link>
      </div>

      <div role="tablist" aria-label="Board" className="mt-6 flex max-w-full overflow-x-auto rounded-xl bg-surface p-1 sm:inline-flex">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls="board-panel"
            type="button"
            onClick={() => setTab(t.id)}
            className={`shrink-0 rounded-lg px-4 py-1.5 text-sm ${tab === t.id ? 'bg-card font-semibold shadow-sm' : 'text-muted hover:text-ink'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'game' && (
        <Chips label="Game" items={GAMES.map((g) => ({ id: g.id, name: g.name }))} value={game} onChange={setGame} />
      )}
      {tab === 'challenge' && (
        <Chips
          label="Day"
          items={[...CHALLENGE_DAYS.map((d) => ({ id: d.number, name: d.weekday })), { id: WEEK, name: 'Week' }]}
          value={challengeDay}
          onChange={setPickedDay}
        />
      )}

      <div id="board-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className="mt-6">
        <p className="mb-4 text-sm text-muted">{CAPTION[tab]}</p>
        {tab === 'vp' ? (
          <VpBoardView />
        ) : (
          <Leaderboard
            rows={board.rows}
            status={board.status}
            onRetry={board.refetch}
            label={`${TABS.find((t) => t.id === tab)?.label} leaderboard`}
            currentId={me?.id}
            empty={{ title: 'No points yet', body: 'This board fills in as people play the games and the daily challenge.' }}
          />
        )}
      </div>
    </div>
  );
}

function Chips<T extends string | number>({ label, items, value, onChange }: { label: string; items: readonly { id: T; name: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="mt-4 flex flex-wrap gap-2" aria-label={label}>
      {items.map((g) => (
        <button
          key={g.id}
          type="button"
          aria-pressed={g.id === value}
          onClick={() => onChange(g.id)}
          className={`rounded-full border px-3 py-1 text-sm ${g.id === value ? 'border-ink font-semibold' : 'border-line text-muted hover:text-ink'}`}
        >
          {g.name}
        </button>
      ))}
    </div>
  );
}
