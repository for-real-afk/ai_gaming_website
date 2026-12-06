'use client';
// One chunk per game: the play page downloads only the game it renders. (next/dynamic splits only from a client
// component; called from the Server Component page it bundled all three games into the page chunk.)
import dynamic from 'next/dynamic';

const Loading = () => <div aria-hidden className="h-96 animate-pulse rounded-2xl bg-surface" />;

export const BattleScreen = dynamic(() => import('@/components/breaker/BattleScreen').then((m) => m.BattleScreen), { loading: Loading });
export const EscapeGame = dynamic(() => import('@/components/escape/EscapeGame').then((m) => m.EscapeGame), { loading: Loading });
export const HeistGame = dynamic(() => import('@/components/heist/HeistGame').then((m) => m.HeistGame), { loading: Loading });
export const HotSeatGame = dynamic(() => import('@/components/hotseat/HotSeatGame').then((m) => m.HotSeatGame), { loading: Loading });
