'use client';
// The play screen for one day's challenge. The server owns the clock and the answers: this screen only shows
// the current question, counts down to the deadline the server gave it, and posts what you picked.
import { writeHeaders } from '@/lib/writeHeaders';
import { AnimatePresence, m as motion, useReducedMotion } from 'framer-motion';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Mascot, type MascotPose } from '@/components/Mascot';
import { RulesCard, ScoreChip, reportScore } from '@/components/PreGame';
import { CHALLENGE_RULES } from '@/lib/rules';
import { CHALLENGE_CLOSES_AT } from '@/lib/windows';
import {
  durationLabel,
  FEEDBACK_MS,
  TYPE_LABEL,
  type AnswerResult,
  type DayState,
  type PublicQuestion,
} from '@/lib/challenge/shared';
import { getDay, weekMinutes } from '@/lib/event';
import { useIstNow } from '@/lib/useIstNow';
import { ChallengeResultsView, RecapList } from './ChallengeResults';
import { previewQuery, syncMockScore } from './useChallenge';

const TICK_MS = 100;
const AMBER_MS = 10_000;
const RED_MS = 5_000;

class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

async function call<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${path}${previewQuery()}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? undefined : writeHeaders(),
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: 'no-store',
  });
  const json: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const err = (json as { error?: { code?: string; message?: string } } | null)?.error;
    throw new ApiError(res.status, err?.code ?? 'server', err?.message ?? 'Something went wrong. Try again.');
  }
  return json as T;
}

interface Live {
  q: PublicQuestion;
  /** performance.now() at which the server's timer for this question runs out. */
  deadline: number;
}

interface Feedback {
  result: AnswerResult;
  chosen: string | null;
}

export function ChallengePlay({ day }: { day: number }) {
  const [state, setState] = useState<DayState | null>(null);
  const [live, setLive] = useState<Live | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [error, setError] = useState<string | null>(null);
  const sending = useRef(false);
  // Running total: seeded from the server's scoreSoFar on every load (a reload mid-run shows the right number).
  const [total, setTotal] = useState(0);
  useEffect(() => reportScore(total), [total]);

  const show = useCallback((s: DayState) => {
    setState(s);
    setFeedback(null);
    setLive(s.kind === 'playing' ? { q: s.question, deadline: performance.now() + s.question.remainingMs } : null);
    if (s.kind === 'playing') setTotal(s.scoreSoFar);
    if (s.kind === 'results') syncMockScore(s.results.day, s.results.score);
  }, []);

  const load = useCallback(async () => {
    try {
      setError(null);
      show(await call<DayState>(`/api/challenge/${day}`));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the challenge.');
    }
  }, [day, show]);

  useEffect(() => {
    void load();
  }, [load]);

  const start = async () => {
    try {
      setError(null);
      show(await call<DayState>('/api/challenge', { day }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start.');
    }
  };

  const submit = useCallback(
    async (answer: string | null) => {
      if (!live || feedback || sending.current) return;
      sending.current = true;
      try {
        const result = await call<AnswerResult>(`/api/challenge/${day}`, { questionId: live.q.id, answer });
        const receivedAt = performance.now();
        setFeedback({ result, chosen: answer });
        setTotal((t) => t + result.points);
        setTimeout(() => {
          if (result.next) {
            setLive({ q: result.next, deadline: receivedAt + result.next.remainingMs });
            setFeedback(null);
          } else void load();
        }, FEEDBACK_MS);
      } catch (e) {
        if (e instanceof ApiError && e.status === 409) void load(); // answered elsewhere / already finished
        else setError(e instanceof Error ? e.message : 'That answer did not send. Try again.');
      } finally {
        sending.current = false;
      }
    },
    [day, feedback, live, load],
  );

  if (!state) {
    return error ? <ErrorBox message={error} onRetry={load} /> : <div aria-hidden className="h-96 animate-pulse rounded-2xl bg-surface" />;
  }
  const { summary } = state;
  const title = `${summary.weekday} · ${summary.theme}`;
  const window = `Closes ${getDay(Math.floor(summary.closeAt / 1440) + 1)?.weekday ?? ''} ${CHALLENGE_CLOSES_AT}`;

  if (state.kind === 'results') return <ChallengeResultsView results={state.results} title={title} />;
  if (state.kind === 'closed') {
    return (
      <div>
        <Header title={title} sub="Closed · see answers" />
        <RecapList items={state.recap} />
        <BackLinks />
      </div>
    );
  }
  if (state.kind === 'locked') return <Locked unlockAt={summary.unlockAt} label={`${summary.weekday} ${summary.unlockLabel}`} title={title} onUnlock={load} />;
  if (state.kind === 'ready' || !live) {
    return (
      <div className="mx-auto max-w-xl">
        <Mascot pose="wave" size={110} className="mx-auto" />
        <Header title={title} sub={CHALLENGE_RULES.title} center />
        <div className="mt-6 rounded-2xl border border-line bg-card p-5">
          <RulesCard rules={CHALLENGE_RULES} window={window} />
        </div>
        {error && <p className="mt-4 text-sm text-danger">{error}</p>}
        <div className="text-center">
          <button type="button" onClick={() => void start()} className="mt-8 rounded-full bg-ink px-8 py-3 font-semibold text-bg hover:opacity-90">
            Start
          </button>
        </div>
      </div>
    );
  }
  // key: a fresh countdown per question (a stale 0 from a timed-out question would instantly time out the next one)
  return (
    <>
      <QuestionScreen key={live.q.id} live={live} feedback={feedback} error={error} title={title} onAnswer={submit} />
      <ScoreChip rules={CHALLENGE_RULES} window={window} />
    </>
  );
}

/* ---------- question ---------- */

function QuestionScreen({
  live,
  feedback,
  error,
  title,
  onAnswer,
}: {
  live: Live;
  feedback: Feedback | null;
  error: string | null;
  title: string;
  onAnswer: (answer: string | null) => void;
}) {
  const { q } = live;
  const left = useCountdown(live.deadline, q.limitMs, feedback !== null);
  const timedOut = useRef<string | null>(null);

  // Time's up counts as a wrong answer; the server decides on its own clock either way.
  useEffect(() => {
    if (left <= 0 && !feedback && timedOut.current !== q.id) {
      timedOut.current = q.id;
      onAnswer(null);
    }
  }, [left, feedback, q.id, onAnswer]);

  // Keys 1–4 pick an option.
  useEffect(() => {
    if (!q.options || feedback) return;
    const opts = q.options;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const i = Number(e.key) - 1;
      if (Number.isInteger(i) && i >= 0 && i < opts.length) onAnswer(opts[i].id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [q.options, feedback, onAnswer]);

  const pose: MascotPose = feedback ? (feedback.result.correct ? 'thumbs' : 'nope') : left <= RED_MS ? 'point' : 'idle';
  const flash = feedback ? (feedback.result.correct ? 'bg-accent/25' : 'bg-danger/15') : '';

  return (
    <div className={`-m-3 rounded-3xl p-3 transition-colors duration-200 ${flash}`}>
      <div className="flex items-center gap-3">
        <Mascot pose={pose} size={44} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between text-sm">
            <span className="font-semibold">
              Question {q.index + 1} of {q.total}
            </span>
            <span className="truncate pl-3 text-muted">{title}</span>
          </div>
          <ol aria-label="Progress" className="mt-2 flex gap-1.5">
            {Array.from({ length: q.total }, (_, i) => (
              <li
                key={i}
                aria-current={i === q.index ? 'step' : undefined}
                className={`h-1.5 flex-1 rounded-full ${i < q.index ? 'bg-ink' : i === q.index ? 'bg-ink/50' : 'bg-line'}`}
              />
            ))}
          </ol>
        </div>
        <TimerRing left={left} limit={q.limitMs} />
      </div>

      <p className="mt-6 text-xs font-semibold uppercase tracking-wider text-muted">{TYPE_LABEL[q.type]}</p>
      {q.evidence && <blockquote className="mt-2 rounded-xl border border-line bg-card p-4 text-[15px] leading-relaxed">{q.evidence}</blockquote>}
      <h2 className="mt-4 text-xl font-semibold leading-snug md:text-2xl">{q.prompt}</h2>

      {q.options ? (
        <ul className="mt-5 grid gap-2.5 md:grid-cols-2">
          {q.options.map((o, i) => (
            <li key={o.id}>
              <OptionButton
                n={i + 1}
                text={o.text}
                disabled={feedback !== null}
                tone={toneOf(o.id, feedback)}
                points={feedback?.chosen === o.id && feedback.result.correct ? feedback.result.points : null}
                onClick={() => onAnswer(o.id)}
              />
            </li>
          ))}
        </ul>
      ) : (
        <NumberAnswer key={q.id} feedback={feedback} onSubmit={onAnswer} />
      )}

      <div className="mt-4 min-h-6 text-sm" aria-live="polite">
        {feedback?.result.timedOut && <span className="font-semibold text-danger">Time’s up · answer: {feedback.result.correctText}</span>}
        {feedback && !feedback.result.timedOut && !feedback.result.correct && <span className="font-semibold">Answer: {feedback.result.correctText}</span>}
        {feedback?.result.correct && <span className="font-semibold text-live-ink">Correct · +{feedback.result.points}</span>}
        {error && <span className="text-danger">{error}</span>}
      </div>
    </div>
  );
}

type Tone = 'idle' | 'right' | 'wrong' | 'reveal' | 'dim';

function toneOf(id: string, f: Feedback | null): Tone {
  if (!f) return 'idle';
  if (id === f.chosen) return f.result.correct ? 'right' : 'wrong';
  if (id === f.result.correctOptionId) return 'reveal';
  return 'dim';
}

const TONE: Record<Tone, string> = {
  idle: 'border-line bg-card hover:border-ink/40 active:scale-[0.99]',
  right: 'border-live-ink bg-accent/30 font-semibold',
  wrong: 'border-danger bg-danger/15',
  reveal: 'border-live-ink bg-accent/15 font-semibold',
  dim: 'border-line bg-card opacity-50',
};

function OptionButton({ n, text, disabled, tone, points, onClick }: { n: number; text: string; disabled: boolean; tone: Tone; points: number | null; onClick: () => void }) {
  const reduce = useReducedMotion();
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`relative flex min-h-14 w-full items-center gap-3 rounded-xl border px-4 py-3 text-left transition ${TONE[tone]}`}
    >
      <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-md border border-line text-xs font-semibold tabular-nums text-muted">
        {n}
      </span>
      <span className="flex-1">{text}</span>
      <AnimatePresence>
        {points !== null && (
          <motion.span
            initial={reduce ? false : { opacity: 0, y: 6, scale: 0.8 }}
            animate={{ opacity: 1, y: reduce ? 0 : -14, scale: 1 }}
            className="absolute right-3 top-1 text-sm font-black text-live-ink"
          >
            +{points}
          </motion.span>
        )}
      </AnimatePresence>
    </button>
  );
}

function NumberAnswer({ feedback, onSubmit }: { feedback: Feedback | null; onSubmit: (answer: string) => void }) {
  const [value, setValue] = useState('');
  const send = (e: FormEvent) => {
    e.preventDefault();
    if (value.trim()) onSubmit(value.trim());
  };
  const tone = feedback ? (feedback.result.correct ? 'border-live-ink bg-accent/30' : 'border-danger bg-danger/15') : 'border-line bg-card';
  return (
    <form onSubmit={send} className="mt-5 flex gap-2">
      <input
        autoFocus
        inputMode="decimal"
        maxLength={40}
        aria-label="Your answer"
        placeholder="Type a number"
        value={value}
        disabled={feedback !== null}
        onChange={(e) => setValue(e.target.value)}
        className={`min-h-14 min-w-0 flex-1 rounded-xl border px-4 text-lg tabular-nums outline-none focus:border-ink ${tone}`}
      />
      <button type="submit" disabled={feedback !== null || !value.trim()} className="rounded-xl bg-ink px-5 font-semibold text-bg disabled:opacity-40">
        Enter
      </button>
    </form>
  );
}

/* ---------- timer ---------- */

/** ms left until `deadline`, capped at `limit` (the server adds the feedback pause on top). Frozen while `paused`. */
function useCountdown(deadline: number, limit: number, paused: boolean): number {
  const [left, setLeft] = useState(() => Math.min(limit, deadline - performance.now()));
  useEffect(() => {
    if (paused) return;
    const tick = () => setLeft(Math.max(0, Math.min(limit, deadline - performance.now())));
    tick();
    const id = setInterval(tick, TICK_MS);
    return () => clearInterval(id);
  }, [deadline, limit, paused]);
  return left;
}

function TimerRing({ left, limit }: { left: number; limit: number }) {
  const r = 20;
  const c = 2 * Math.PI * r;
  const frac = Math.max(0, Math.min(1, left / limit));
  const color = left <= RED_MS ? 'var(--danger)' : left <= AMBER_MS ? '#f59e0b' : 'var(--ink)';
  const secs = Math.ceil(left / 1000);
  return (
    <div className="relative size-12 shrink-0" role="timer" aria-label={`${secs} seconds left`}>
      <svg viewBox="0 0 48 48" className="size-12 -rotate-90">
        <circle cx="24" cy="24" r={r} fill="none" stroke="var(--line)" strokeWidth="4" />
        <circle cx="24" cy="24" r={r} fill="none" stroke={color} strokeWidth="4" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - frac)} />
      </svg>
      <span className="absolute inset-0 grid place-items-center text-sm font-bold tabular-nums" style={{ color }}>
        {secs}
      </span>
    </div>
  );
}

/* ---------- other states ---------- */

function Header({ title, sub, center = false }: { title: string; sub: string; center?: boolean }) {
  return (
    <div className={center ? 'mt-4 text-center' : ''}>
      <p className="text-sm text-muted">Daily AI challenge</p>
      <h1 className="mt-1 text-3xl font-semibold tracking-tight md:text-4xl">{title}</h1>
      <p className="mt-2 font-medium">{sub}</p>
    </div>
  );
}

function Locked({ unlockAt, label, title, onUnlock }: { unlockAt: number; label: string; title: string; onUnlock: () => void }) {
  const now = useIstNow();
  const at = now ? weekMinutes(now) : null;
  const open = at !== null && at >= unlockAt;
  useEffect(() => {
    if (open) onUnlock();
  }, [open, onUnlock]);
  return (
    <div className="mx-auto max-w-xl text-center">
      <Mascot pose="lean" size={110} className="mx-auto" />
      <Header title={title} sub={`Unlocks ${label}${at !== null ? ` · in ${durationLabel(unlockAt - at)}` : ''}`} center />
      <BackLinks center />
    </div>
  );
}

export function BackLinks({ center = false }: { center?: boolean }) {
  return (
    <div className={`mt-8 flex flex-wrap gap-3 ${center ? 'justify-center' : ''}`}>
      <Link href="/leaderboard" className="rounded-full border border-line px-5 py-2 text-sm font-semibold hover:bg-surface">
        See leaderboard
      </Link>
      <Link href={`/${previewQuery()}`} className="rounded-full border border-line px-5 py-2 text-sm font-semibold hover:bg-surface">
        Back to Today
      </Link>
    </div>
  );
}

function ErrorBox({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="rounded-2xl border border-line p-6">
      <p className="font-semibold">{message}</p>
      <button type="button" onClick={onRetry} className="mt-3 text-sm underline underline-offset-4">
        Try again
      </button>
    </div>
  );
}
