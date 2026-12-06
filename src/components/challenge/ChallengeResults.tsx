'use client';
// Results after the fifth answer (and the answer recap shown once a day has closed).
import { m as motion, useReducedMotion } from 'framer-motion';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Mascot } from '@/components/Mascot';
import { TYPE_LABEL, type Breakdown, type ChallengeResults, type RecapItem } from '@/lib/challenge/shared';
import { rankMove } from './ChallengeCard';
import { previewQuery } from './useChallenge';

const COUNT_UP_MS = 900;

const BREAKDOWN_LABEL: Record<keyof Breakdown, string> = {
  correct: 'Correct answers',
  speed: 'Speed bonus',
  perfect: 'Perfect 5/5',
  finish: 'Finishing',
  streak: 'Streak bonus',
};

function useCountUp(target: number): number {
  const reduce = useReducedMotion();
  const [value, setValue] = useState(reduce ? target : 0);
  useEffect(() => {
    if (reduce) return setValue(target);
    const t0 = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / COUNT_UP_MS);
      setValue(Math.round(target * (1 - (1 - p) ** 3)));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, reduce]);
  return value;
}

export function ChallengeResultsView({ results, title }: { results: ChallengeResults; title: string }) {
  const shown = useCountUp(results.score);
  const perfect = results.correctCount === results.total;
  const share = `I scored ${results.score} on today’s AI Week challenge. Can you beat it?`;
  return (
    <div className="mx-auto max-w-2xl">
      <div className="flex items-end gap-4">
        <Mascot pose={results.correctCount >= 3 ? 'thumbs' : 'wave'} size={84} />
        <div>
          <p className="text-sm text-muted">{title}</p>
          <p className="text-6xl font-black tabular-nums leading-none md:text-7xl">{shown}</p>
          <p className="mt-1 font-semibold">
            points · {results.correctCount}/{results.total} correct{perfect ? ' · perfect!' : ''}
          </p>
        </div>
      </div>

      <dl className="mt-6 divide-y divide-line rounded-2xl border border-line text-sm">
        {(Object.keys(BREAKDOWN_LABEL) as (keyof Breakdown)[]).map((k) => (
          <div key={k} className={`flex justify-between px-4 py-2 ${results.breakdown[k] ? '' : 'text-muted'}`}>
            <dt>{BREAKDOWN_LABEL[k]}</dt>
            <dd className="tabular-nums">+{results.breakdown[k]}</dd>
          </div>
        ))}
        <div className="flex justify-between px-4 py-2 font-semibold">
          <dt>Total</dt>
          <dd className="tabular-nums">{results.score}</dd>
        </div>
      </dl>

      {results.rankAfter !== null && <RankHop before={results.rankBefore} after={results.rankAfter} />}

      <h2 className="mt-10 text-lg font-semibold">Your answers</h2>
      <RecapList items={results.recap} />

      <div className="mt-8 flex flex-wrap gap-3">
        <Link href="/leaderboard?board=challenge" className="rounded-full bg-ink px-5 py-2 text-sm font-semibold text-bg hover:opacity-90">
          See leaderboard
        </Link>
        <Link href={`/${previewQuery()}`} className="rounded-full border border-line px-5 py-2 text-sm font-semibold hover:bg-surface">
          Back to Today
        </Link>
      </div>
      <ShareLine text={share} />
    </div>
  );
}

/** "You're now #12 (▲3)" with a tiny ladder: your dot hops from the old rung to the new one. */
function RankHop({ before, after }: { before: number | null; after: number }) {
  const reduce = useReducedMotion();
  const move = rankMove(before, after);
  const climbed = before !== null && before > after;
  return (
    <div className="mt-6 flex items-center gap-4 rounded-2xl border border-accent-line bg-accent/10 px-4 py-3">
      <div aria-hidden className="relative h-12 w-7 shrink-0">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className="absolute inset-x-0 h-0.5 rounded bg-ink/30" style={{ top: `${i * 33}%` }} />
        ))}
        <motion.span
          className="absolute left-1/2 size-3.5 -translate-x-1/2 rounded-full bg-ink"
          initial={reduce || !climbed ? false : { top: '85%' }}
          animate={reduce || !climbed ? { top: '0%' } : { top: ['85%', '45%', '50%', '0%', '5%', '0%'] }}
          transition={{ duration: 0.9, ease: 'easeOut' }}
        />
      </div>
      <p className="font-semibold">
        You’re now #{after} overall
        {move && <span className={climbed ? ' text-live-ink' : ' text-muted'}> ({move})</span>}
      </p>
    </div>
  );
}

function ShareLine({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className="mt-6 flex flex-wrap items-center gap-3 rounded-xl bg-surface px-4 py-3 text-sm">
      <span className="flex-1">{text}</span>
      <button type="button" onClick={() => void copy()} className="rounded-full border border-line bg-card px-3 py-1 font-semibold" aria-live="polite">
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
}

export function RecapList({ items }: { items: readonly RecapItem[] }) {
  return (
    <ol className="mt-4 space-y-3">
      {items.map((r, i) => (
        <li key={r.id} className="rounded-2xl border border-line p-4 text-sm">
          <p className="flex items-center justify-between gap-2 text-xs text-muted">
            <span>
              {i + 1}. {TYPE_LABEL[r.type]}
            </span>
            {r.correct !== null && (
              <span className={r.correct ? 'font-semibold text-live-ink' : 'font-semibold text-danger'}>
                {r.correct ? '✓ Correct' : r.yourAnswer === null ? '✗ Time ran out' : '✗ Wrong'}
              </span>
            )}
          </p>
          {r.evidence && <p className="mt-2 rounded-lg bg-surface px-3 py-2 text-muted">{r.evidence}</p>}
          <p className="mt-2 font-semibold">{r.prompt}</p>
          {r.correct === false && r.yourAnswer !== null && <p className="mt-1 text-muted">You said: {r.yourAnswer}</p>}
          <p className="mt-1">
            Answer: <span className="font-semibold">{r.correctAnswer}</span>
          </p>
          <p className="mt-1 text-muted">{r.explanation}</p>
        </li>
      ))}
    </ol>
  );
}
