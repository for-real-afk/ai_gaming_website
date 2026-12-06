import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { GameGate } from '@/components/GameGate';
import { PreGame } from '@/components/PreGame';
import { BattleScreen, EscapeGame, HeistGame, HotSeatGame } from '@/components/games/LazyGames';
import { HOTSEAT_ACTIVITY_ID } from '@/lib/hotseat/config';
import type { PublicLevel } from '@/components/heist/HeistGame';
import { getFlags } from '@/lib/flags';
import { gameOverride, windowsEnforced } from '@/lib/gameWindow';
import { LEVELS } from '@/lib/heist/levels';

export const metadata: Metadata = { title: 'AI Adventure' };

// Only public level fields reach the browser; system prompts stay on the server.
const publicLevels = (): PublicLevel[] =>
  LEVELS.map(({ level, name, bonus, victim, app, surface, surfaceLabel, scenario, goal, victimMessage, victimGreeting, artefact, hoot, defences }) => ({
    level, name, bonus, victim, app, surface, surfaceLabel, scenario, goal, victimMessage, victimGreeting, artefact, hoot, defences,
  }));

export const dynamic = 'force-dynamic';

export default async function PlayPage({ params }: { params: Promise<{ activityId: string }> }) {
  const { activityId } = await params;
  if (activityId === 'honeyhollow-heist') {
    return (
      <div>
        <div className="mb-6">
          <Link href="/games/honeyhollow-heist" className="text-sm text-muted hover:text-ink">
            ← Chapter 2
          </Link>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight">The Honeyhollow Heist</h1>
        </div>
        <GameGate activityId={activityId} enforced={await windowsEnforced()} override={await gameOverride(activityId)} windows={(await getFlags()).windows}>
          <PreGame id={activityId}>
            <HeistGame levels={publicLevels()} />
          </PreGame>
        </GameGate>
      </div>
    );
  }
  if (activityId === 'escape-room') {
    return (
      <div>
        <div className="mb-6">
          <Link href="/games/escape-room" className="text-sm text-muted hover:text-ink">
            ← Chapter 3
          </Link>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight">Midnight at the Lab</h1>
        </div>
        <GameGate activityId={activityId} enforced={await windowsEnforced()} override={await gameOverride(activityId)} windows={(await getFlags()).windows}>
          <PreGame id={activityId}>
            <EscapeGame />
          </PreGame>
        </GameGate>
      </div>
    );
  }
  if (activityId === HOTSEAT_ACTIVITY_ID) {
    return (
      <div>
        <div className="mb-6 flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <Link href={`/games/${HOTSEAT_ACTIVITY_ID}`} className="text-sm text-muted hover:text-ink">
              ← The Hot Seat
            </Link>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight">The Hot Seat</h1>
          </div>
          <p className="text-sm text-muted">Keys: A–D pick · Enter locks · Space skips the suspense</p>
        </div>
        <GameGate activityId={activityId} enforced={await windowsEnforced()} override={await gameOverride(activityId)} windows={(await getFlags()).windows}>
          <HotSeatGame />
        </GameGate>
      </div>
    );
  }
  if (activityId !== 'agent-breaker') notFound();
  return (
    <div>
      <div className="mb-6 flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <Link href="/games/agent-breaker" className="text-sm text-muted hover:text-ink">
            ← Agent Breaker
          </Link>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight">The Treasure Guardian</h1>
        </div>
        <p className="text-sm text-muted">Mouse, touch or keyboard: arrows move · Enter confirms · Esc goes back</p>
      </div>
      <GameGate activityId={activityId} enforced={await windowsEnforced()} override={await gameOverride(activityId)} windows={(await getFlags()).windows}>
        <PreGame id={activityId}>
          <BattleScreen />
        </PreGame>
      </GameGate>
    </div>
  );
}
