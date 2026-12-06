// Dr. Token's lines: one per state, picked at random from a small pool. Original lines only.
// {n} = question number, {points} = points at stake, {keep} = points kept.
import type { HostState } from '@/components/hotseat/DrToken';

export const HOST_LINES: Record<HostState, readonly string[]> = {
  intro: [
    'Namaste, namaste! Aaj ka hot seat aapka hai. Shall we begin?',
    'Welcome to the Hot Seat! Chai ready? Brain ready? Let’s go.',
    'Arre, a new challenger! Twelve questions stand between you and glory.',
  ],
  asking: [
    'Question {n}, for {points} points. Read it carefully…',
    'Here comes question {n}. {points} points on the line.',
    'Question {n}. Take a breath, then read every word.',
  ],
  waiting: ['Take your time… but not too much.', 'The clock is ticking, my friend.', 'Hmm. Interesting choice of silence.'],
  suspense: ['Locked in. Let’s see…', 'Final answer, locked. Drumroll, please…', 'Locked. My antenna is tingling…'],
  correct: ['Shabaash! Absolutely right!', 'Correct! You make it look easy.', 'Bang on! Up the ladder you go.'],
  wrong: ['Oh no… so close. Here’s the right one.', 'Ouch. That one fooled a lot of people.', 'Not this time. Let’s look at why.'],
  lifeline: ['A lifeline! Smart thinking.', 'Calling for backup? Wise.', 'Ooh, the lifeline. Let’s see what it says.'],
  checkpoint: ['Safe! Those {points} points are yours, no matter what.', 'Checkpoint! {points} points locked away.', 'You’ve reached the safe zone: {points} points banked.'],
  final_win: ['All twelve! Take a bow, champion!', 'Top of the ladder! I’m throwing my cards in the air!', 'Perfect run. Kya baat hai!'],
  walk_away: ['Smart move. You keep {keep} points.', 'Knowing when to stop is a skill. {keep} points are yours.', 'A graceful exit with {keep} points. Respect.'],
};

export function hostLine(state: HostState, vars: { n?: number; points?: number; keep?: number } = {}, seed = Math.random()): string {
  const pool = HOST_LINES[state];
  const fmt = (x?: number) => (x === undefined ? '' : x.toLocaleString('en-US'));
  return pool[Math.floor(seed * pool.length) % pool.length]
    .replace('{n}', String(vars.n ?? ''))
    .replace('{points}', fmt(vars.points))
    .replace('{keep}', fmt(vars.keep));
}
