'use client';
// One daily challenge as a card: locked (countdown, Beat peeking over the edge) / open / in progress / done / closed.
import Link from 'next/link';
import { Mascot } from '@/components/Mascot';
import { durationLabel, featuredDay, QUESTIONS_PER_ATTEMPT, QUESTION_MS, type DaySummary } from '@/lib/challenge/shared';
import { useBoard } from '@/lib/data';
import { CHALLENGE_CLOSES_AT, formatTime } from '@/lib/event';
import { liveStatus, previewQuery, useChallengeSummary } from './useChallenge';

const SECONDS = QUESTION_MS / 1000;

/** "▲3" / "▼1" / "" for a rank move (lower rank number = better). */
export function rankMove(before: number | null, after: number | null): string {
  if (before === null || after === null || before === after) return '';
  return before > after ? `▲${before - after}` : `▼${after - before}`;
}

function TodayLeader({ day }: { day: number }) {
  const top = useBoard({ kind: 'challenge', day }).rows[0];
  if (!top) return null;
  return (
    <p className="mt-3 text-sm text-muted">
      Today’s leader: <span className="font-semibold text-ink">{top.name}</span> · {top.points} pts
    </p>
  );
}

export function ChallengeDayCard({ d, at, compact = false }: { d: DaySummary; at: number | null; compact?: boolean }) {
  const status = at === null ? d.status : liveStatus(d, at);
  const href = `/challenge/${d.day}${previewQuery()}`;
  const closes = `closes ${formatTime(CHALLENGE_CLOSES_AT)} tomorrow`;
  const head: Record<typeof status, string> = {
    locked: `Unlocks ${d.weekday} ${d.unlockLabel}${at !== null ? ` · in ${durationLabel(d.unlockAt - at)}` : ''}`,
    open: `Open now · ${closes}`,
    in_progress: `In progress · ${closes}`,
    done: 'Done',
    closed: 'Closed · see answers',
  };
  const cta: Record<typeof status, string> = {
    locked: 'Locked',
    open: 'Start →',
    in_progress: 'Resume →',
    done: 'See results →',
    closed: 'See answers →',
  };
  const live = status === 'open' || status === 'in_progress';
  const locked = status === 'locked';
  const move = rankMove(d.rankBefore, d.rankAfter);

  const body = (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className={live ? 'font-semibold text-live-ink' : 'text-muted'}>{head[status]}</span>
        <span className="text-muted">{d.weekday}</span>
      </div>
      <h3 className={`mt-2 font-semibold ${compact ? 'text-lg' : 'text-xl'}`}>Daily AI challenge · {d.theme}</h3>
      <p className="mt-0.5 text-sm text-muted">
        {QUESTIONS_PER_ATTEMPT} questions · {SECONDS}s each · one try
      </p>
      {status === 'done' && d.score !== null && (
        <p className="mt-3 text-sm">
          <span className="text-2xl font-black tabular-nums">{d.score}</span> pts · {d.correctCount}/{QUESTIONS_PER_ATTEMPT} correct
          {d.rankAfter !== null && (
            <span className="text-muted">
              {' '}
              · #{d.rankAfter}
              {move && <span className={move.startsWith('▲') ? 'font-semibold text-live-ink' : ''}> ({move})</span>}
            </span>
          )}
        </p>
      )}
      {!compact && (status === 'done' || live) && <TodayLeader day={d.day} />}
      <span
        className={`mt-4 inline-flex self-start rounded-full px-4 py-1.5 text-sm font-semibold ${
          live ? 'bg-ink text-bg' : locked ? 'border border-line text-muted' : 'border border-line'
        }`}
      >
        {cta[status]}
      </span>
    </>
  );

  const shell = `relative flex h-full flex-col rounded-2xl border p-5 ${live ? 'border-accent-line bg-accent/10' : 'border-line bg-card'}`;
  if (locked) {
    return (
      <div className={`${shell} mt-8`} aria-label={`Daily challenge ${d.weekday}, locked`}>
        {/* Beat peeks over the top edge of a locked card */}
        <div aria-hidden className="pointer-events-none absolute -top-[46px] right-6 h-[46px] overflow-hidden">
          <Mascot pose="idle" size={56} />
        </div>
        {body}
      </div>
    );
  }
  return (
    <Link href={href} className={`${shell} transition-colors hover:border-ink/30`}>
      {body}
    </Link>
  );
}

/** Home: the challenge to play right now (or today's, locked/done/closed). */
export function TodayChallenge({ dayNumber, at }: { dayNumber: number; at: number }) {
  const { summary } = useChallengeSummary();
  if (!summary) return <div aria-hidden className="mt-8 h-40 animate-pulse rounded-2xl bg-surface" />;
  const d = featuredDay(summary.days, dayNumber);
  return d ? (
    <div className="mt-8">
      <ChallengeDayCard d={d} at={at} />
    </div>
  ) : null;
}
