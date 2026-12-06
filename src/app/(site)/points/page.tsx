import type { Metadata } from 'next';
import Link from 'next/link';
import { CHALLENGE_DAYS } from '@/lib/challenge/shared';
import { GAMES, getDay } from '@/lib/event';
import { CHALLENGE_DAY_MAX, DAILY_CHAMPION, GAME_MAX_POINTS, SOLUTION_TOOLS, SOLUTION_TOOL_LABEL, VP_POINTS } from '@/lib/points';
import { CHALLENGE_RULES, GAME_RULES } from '@/lib/rules';

export const metadata: Metadata = { title: 'How points work' };

// §9: every number here comes from points.ts (via lib/rules.ts); nothing is typed in.
const GAME_TOTAL = GAMES.length * GAME_MAX_POINTS;
const CHALLENGE_TOTAL = CHALLENGE_DAYS.length * CHALLENGE_DAY_MAX;
const WEEK_MAX = GAME_TOTAL + CHALLENGE_TOTAL;

const ROWS: readonly { what: string; when: string; points: number; lines: readonly string[] }[] = [
  ...GAMES.map((g) => ({ what: g.name, when: `${getDay(g.dayNumber)?.weekday ?? ''} game night`, points: GAME_MAX_POINTS, lines: GAME_RULES[g.id]?.howYouScore ?? [] })),
  { what: CHALLENGE_RULES.title, when: `Each day, Mon–Thu (×${CHALLENGE_DAYS.length})`, points: CHALLENGE_DAY_MAX, lines: CHALLENGE_RULES.howYouScore },
];

export default function PointsPage() {
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-3xl font-semibold tracking-tight md:text-5xl">How points work</h1>
      <p className="mt-3 max-w-xl text-muted">There are two kinds of points: your own (games and the daily challenge) and your VP’s (booth scans and solutions). They never mix.</p>

      <section className="mt-10" aria-labelledby="mine">
        <h2 id="mine" className="text-xl font-semibold">
          Your points: up to {WEEK_MAX}
        </h2>
        <p className="mt-1 text-sm text-muted">
          {GAMES.length} games × {GAME_MAX_POINTS} = {GAME_TOTAL}, plus {CHALLENGE_DAYS.length} daily challenges × {CHALLENGE_DAY_MAX} = {CHALLENGE_TOTAL}. Points come from how well you do, not your rank. They add up on The Ladder (overall leaderboard).
        </p>
        <ul className="mt-5 divide-y divide-line overflow-hidden rounded-2xl border border-line">
          {ROWS.map((r) => (
            <li key={r.what} className="p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-semibold">
                  {r.what} <span className="text-sm font-normal text-muted">· {r.when}</span>
                </p>
                <p className="text-sm tabular-nums">up to {r.points}</p>
              </div>
              <ul className="mt-2 list-disc space-y-0.5 pl-5 text-sm text-muted">
                {r.lines.map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-10" aria-labelledby="vp">
        <h2 id="vp" className="text-xl font-semibold">
          VP points
        </h2>
        <p className="mt-1 text-sm text-muted">Added up per VP on the VP board. They go to the VP at the top of your reporting line.</p>
        <ul className="mt-4 list-disc space-y-1 pl-5 text-sm">
          <li>
            <span className="font-semibold">Booth scan: +{VP_POINTS.scan}</span> each, when a lead, manager, director or VP scans a booth QR. Repeat scans earn nothing.
          </li>
          <li>
            <span className="font-semibold">Solution logged</span>, by tool: {SOLUTION_TOOLS.map((t) => `${SOLUTION_TOOL_LABEL[t]} +${VP_POINTS.solution[t]}`).join(' · ')}. A rejected solution earns nothing.
          </li>
          <li>
            <span className="font-semibold">Booth baseline: +{VP_POINTS.baseline}</span> per solution already built before the week, to its owner VP.
          </li>
        </ul>
      </section>

      <section className="mt-10" aria-labelledby="awards">
        <h2 id="awards" className="text-xl font-semibold">
          What the points win
        </h2>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">
          <li>
            <span className="font-semibold">Top 3 on the leaderboard</span>: the most points across the week.
          </li>
          <li>
            <span className="font-semibold">Daily Champion</span>, Mon–Thu: {DAILY_CHAMPION.rule}
          </li>
          <li>
            <span className="font-semibold">Game Champions</span>: the top raw score on each game; on a tie, whoever got there first.
          </li>
          <li>
            <span className="font-semibold">Best Team Commitment</span>: in January, for the team that moves the most adopted solutions into use.
          </li>
        </ul>
        <p className="mt-6 text-sm text-muted">
          Winners are announced Friday 11 December.{' '}
          <Link href="/awards" className="font-medium text-ink underline underline-offset-4">
            See the front-runners
          </Link>
        </p>
      </section>
    </div>
  );
}
