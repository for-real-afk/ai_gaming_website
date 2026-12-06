'use client';
import Link from 'next/link';
import { LivePulse } from '@/components/Beat';
import { Leaderboard } from '@/components/Leaderboard';
import { useBoard, useConnection, useMe } from '@/lib/data';
import { useGameStatus } from '@/components/games/GameCards';
import { KIND_LABEL, formatWindow, getActivity, getDay, weekMinutes } from '@/lib/event';
import { useIstNow } from '@/lib/useIstNow';
import { RulesCard } from '@/components/PreGame';
import { rulesFor } from '@/lib/rules';
import { HOTSEAT_ACTIVITY_ID } from '@/lib/hotseat/config';

/** Activities with a built-in play screen → button label. */
const PLAYABLE: Record<string, string> = { 'agent-breaker': 'Play Agent Breaker', 'honeyhollow-heist': 'Play the Heist', 'escape-room': 'Enter the Lab', [HOTSEAT_ACTIVITY_ID]: 'Take the Hot Seat' };

export function GameView({ activityId }: { activityId: string }) {
  const activity = getActivity(activityId);
  const board = useBoard({ kind: 'game', activityId });
  const connection = useConnection();
  const me = useMe();
  const now = useIstNow();
  const gameStatus = useGameStatus();
  if (!activity) return null;
  const day = getDay(activity.dayNumber);
  const rule =
    activity.scoringType === 'lower_is_better'
      ? 'Fastest time wins'
      : activity.unit === 'votes'
        ? 'Most votes wins'
        : 'Highest score wins the board';

  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/games" className="text-sm text-muted hover:text-ink">
        ← All games
      </Link>
      <h1 className="mt-6 text-3xl font-semibold tracking-tight md:text-5xl">{activity.name}</h1>
      <p className="mt-3 max-w-xl text-muted">{activity.description}</p>
      {PLAYABLE[activity.id] && (
        <Link
          href={`/games/${activity.id}/play`}
          className="mt-6 inline-flex h-12 items-center rounded-xl bg-accent px-6 font-semibold text-accent-ink transition-opacity hover:opacity-90"
        >
          {PLAYABLE[activity.id]} →
        </Link>
      )}

      <dl className="mt-6 flex flex-wrap gap-x-8 gap-y-3 text-sm">
        <Fact term="When" detail={`${day ? `${day.weekday} · ` : ''}${formatWindow(activity)} IST`} />
        {now && activity.kind === 'game' && <Fact term="Status" detail={gameStatus(activity, weekMinutes(now)).text} />}
        <Fact term="Format" detail={`${KIND_LABEL[activity.kind]} · ${activity.participantType === 'team' ? 'Teams' : 'Solo'}`} />
        <Fact term="Leaderboard" detail={`${rule}; on a tie, whoever got there first. Top scorer is the Game Champion.`} />
      </dl>
      {rulesFor(activity.id) && (
        <section className="mt-8 rounded-2xl border border-line bg-card p-5" aria-label="Rules">
          <RulesCard rules={rulesFor(activity.id)!} window={now && activity.kind === 'game' ? gameStatus(activity, weekMinutes(now)).text : undefined} />
        </section>
      )}

      <div className="mb-4 mt-12 flex items-center gap-3">
        <h2 className="text-lg font-semibold">Standings</h2>
        <LivePulse state={connection} />
      </div>
      <Leaderboard
        rows={board.rows}
        status={board.status}
        onRetry={board.refetch}
        label={`${activity.name} leaderboard`}
        currentId={activity.participantType === 'individual' ? me?.id : undefined}
        empty={{ title: 'No scores yet', body: 'Standings appear here the moment the game posts its first result.' }}
      />
    </div>
  );
}

function Fact({ term, detail }: { term: string; detail: string }) {
  return (
    <div>
      <dt className="text-muted">{term}</dt>
      <dd className="mt-0.5 font-medium">{detail}</dd>
    </div>
  );
}
