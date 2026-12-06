'use client';
// The Hot Seat play screen. The server owns the run: every move is one POST, the answer arrives only with the
// lock, and timers are server timestamps (corrected by the offset measured on each response). This file only
// paces the show: typewriter, staggered options, the suspense beat, the reveal, the end screen.
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { DrToken, type HostState } from './DrToken';
import { AiCall, CrowdPulse, Ladder, Stage, STUDIO, type OptionState } from './Stage';
import { ApiError, hotSeatCall, type HotSeatBody, type HotSeatState } from './api';
import type { Synced } from './HotSeatGame';
import { loadSoundPref, playSfx, setSound } from './sfx';
import { AUTO_ADVANCE_MS, GRACE_MS, LADDER, OPTION_STAGGER_MS, RED_UNDER_SEC, TYPE_MAX_MS, TYPE_MS_PER_CHAR, type LifelineId } from '@/lib/hotseat/config';
import type { HotSeatView } from '@/lib/hotseat/engine';
import { hostLine } from '@/lib/hotseat/lines';
import { GAME_MAX_POINTS } from '@/lib/points';

const TICK_MS = 100;
const LETTER_KEYS = ['a', 'b', 'c', 'd'];
const fmt = (n: number) => n.toLocaleString('en-US');
/** Stable 0..1 from a string, so a host line doesn't change on every render. */
const seedOf = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) / 2 ** 32;

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);
    const on = () => setReduced(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return reduced;
}

interface Props {
  synced: Synced;
  apply: (s: HotSeatState) => void;
}

export function HotSeatPlay({ synced, apply }: Props) {
  const { state, offset } = synced;
  const v = state.view!;
  const reduced = useReducedMotion();
  const [now, setNow] = useState(() => Date.now() + offset);
  const [selected, setSelected] = useState<number | null>(null);
  const [skipped, setSkipped] = useState(false);
  const [walkAsk, setWalkAsk] = useState(false);
  const [showEnd, setShowEnd] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sound, setSoundOn] = useState(false);
  const busy = useRef(false);
  const once = useRef(new Set<string>());

  useEffect(() => setSoundOn(loadSoundPref()), []);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now() + offset), TICK_MS);
    return () => clearInterval(id);
  }, [offset]);

  const q = v.question;
  const lock = v.lock;
  const qKey = `${q?.id}:${v.level}`;
  const lockKey = lock ? `${qKey}:${lock.revealAt}` : '';
  // New question: clear the pick. New lock: the suspense plays again.
  useEffect(() => setSelected(null), [qKey]);
  useEffect(() => setSkipped(false), [lockKey]);

  /** One server call at a time; any refusal re-reads the run so the screen matches the server. */
  const act = useCallback(
    async (body?: HotSeatBody) => {
      if (busy.current) return;
      busy.current = true;
      setError(null);
      try {
        apply(await hotSeatCall(body));
      } catch (e) {
        setError(e instanceof ApiError ? e.message : 'Lost the studio connection. Your last move may not have counted.');
        if (body) await hotSeatCall().then(apply, () => undefined);
      } finally {
        busy.current = false;
      }
    },
    [apply],
  );

  // ---- derived show state ----
  const text = q?.text ?? '';
  const perChar = Math.min(TYPE_MS_PER_CHAR, TYPE_MAX_MS / Math.max(1, text.length));
  const elapsed = q ? now - q.shownAt : 0;
  const typed = reduced ? text.length : Math.max(0, Math.min(text.length, Math.floor(elapsed / perChar)));
  const typedDone = typed >= text.length && elapsed >= 0;
  const visibleOptions = reduced ? 4 : typedDone ? Math.min(4, Math.floor((elapsed - text.length * perChar) / OPTION_STAGGER_MS) + 1) : 0;
  const timerSec = q?.timerSec ?? 30;
  const left = q ? Math.max(0, Math.ceil((q.deadlineAt - Math.max(now, q.shownAt)) / 1000)) : 0;
  const revealed = !!lock && (reduced || skipped || now >= lock.revealAt);
  const ended = v.status !== 'active';
  const endReady = ended && (!lock || (revealed && (showEnd || now >= lock.revealAt + AUTO_ADVANCE_MS)));
  const answering = !ended && !!q && !lock && left > 0;

  // ---- the clock: timeouts and auto-advance are the server's; ask it once when one is due ----
  useEffect(() => {
    const due = (key: string) => {
      if (once.current.has(key)) return;
      once.current.add(key);
      void act();
    };
    if (!ended && q && !lock && now > q.deadlineAt + GRACE_MS) due(`timeout:${qKey}`);
    if (!ended && lock?.nextAt && now >= lock.nextAt) due(`next:${lockKey}`);
  }, [now, ended, q, lock, qKey, lockKey, act]);

  // ---- sound ----
  useEffect(() => {
    if (lock && revealed && !once.current.has(`sfx:${lockKey}`)) {
      once.current.add(`sfx:${lockKey}`);
      playSfx(lock.correct ? 'correct' : 'wrong');
    }
  }, [lock, revealed, lockKey]);
  useEffect(() => {
    if (answering && left <= RED_UNDER_SEC) playSfx('tick');
  }, [answering, left]);

  // ---- moves ----
  const pick = useCallback(
    (i: number) => {
      if (!answering || !q || q.options[i]?.removed || i >= visibleOptions) return;
      setWalkAsk(false);
      setSelected(i);
    },
    [answering, q, visibleOptions],
  );
  const lockIn = useCallback(() => {
    if (!answering || selected === null || !q) return;
    playSfx('lock');
    void act({ type: 'lock', optionId: q.options[selected].id });
  }, [answering, selected, q, act]);
  const onLifeline = (id: LifelineId) => {
    if (answering) void act({ type: 'lifeline', id });
  };

  // ---- keyboard: A-D pick, Enter locks, Space/Enter/Esc skip the suspense ----
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (lock && !revealed && (k === ' ' || k === 'enter' || k === 'escape')) {
        e.preventDefault();
        setSkipped(true);
        return;
      }
      const i = LETTER_KEYS.indexOf(k);
      if (i >= 0) pick(i);
      else if (k === 'enter' && selected !== null && !walkAsk) {
        e.preventDefault();
        lockIn();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lock, revealed, pick, lockIn, selected, walkAsk]);

  const toggleSound = () => {
    setSound(!sound);
    setSoundOn(!sound);
  };

  if (endReady) return <EndScreen v={v} dryRun={state.dryRun} onReset={() => void act({ type: 'reset' })} reduced={reduced} sound={sound} onSound={toggleSound} />;
  if (!q) return null;

  // ---- host ----
  const rung = LADDER[v.level - 1];
  let host: HostState = 'waiting';
  if (lock && !revealed) host = 'suspense';
  else if (lock) host = lock.correct ? (rung.checkpoint ? 'checkpoint' : 'correct') : 'wrong';
  else if (v.hint || v.crowd) host = 'lifeline';
  else if (!typedDone) host = 'asking';
  const line = hostLine(host, { n: v.level, points: rung.points }, seedOf(`${qKey}:${host}`));

  const optionStates: OptionState[] = q.options.map((o, i) => {
    if (o.removed) return 'removed';
    if (!lock) return selected === i ? 'selected' : 'idle';
    if (!revealed) return o.id === lock.optionId ? 'locked' : 'dim';
    if (o.id === lock.correctId) return 'correct';
    return o.id === lock.optionId ? 'wrong' : 'dim';
  });

  const overlay = v.hint ? (
    <AiCall text={v.hint.text} secondsLeft={left} />
  ) : v.crowd ? (
    <CrowdPulse shares={q.options.map((o) => (v.crowd!.find((c) => c.letter === o.letter)?.percent ?? 0) / 100)} players={v.crowdPlayers} />
  ) : undefined;

  const explanation = lock && revealed ? `${lock.optionId ? '' : 'Time’s up. '}${lock.correct ? '' : `The answer was ${lock.correctLetter}. `}${lock.explanation}` : undefined;

  // Lifelines only while answering; outside that, unused ones show as "not now".
  const lifelineStates = answering
    ? v.lifelines
    : (Object.fromEntries(Object.entries(v.lifelines).map(([k, s]) => [k, s.state === 'used' ? s : { state: 'unavailable', reason: 'Not now.' }])) as HotSeatView['lifelines']);

  const footer = (
    <div className="mt-4 flex min-h-12 flex-wrap items-center justify-between gap-3">
      {answering && walkAsk && v.walkAwayPoints !== null ? (
        <div role="alertdialog" aria-label="Walk away?" className="flex w-full flex-wrap items-center gap-3 rounded-2xl p-3" style={{ background: 'rgba(255,255,255,0.08)' }}>
          <p className="flex-1 text-sm font-semibold">Walk away with {fmt(v.walkAwayPoints)} points?</p>
          <button type="button" onClick={() => void act({ type: 'walk' })} className="rounded-full px-5 py-2 text-sm font-black" style={{ background: STUDIO.amber, color: '#2a1800' }}>
            Yes, walk away
          </button>
          <button type="button" onClick={() => setWalkAsk(false)} className="text-sm underline underline-offset-4">
            Keep playing
          </button>
        </div>
      ) : answering ? (
        <>
          {v.walkAwayPoints !== null ? (
            <button type="button" onClick={() => setWalkAsk(true)} className="text-sm underline underline-offset-4" style={{ color: STUDIO.muted }}>
              Walk away ({fmt(v.walkAwayPoints)})
            </button>
          ) : (
            <span />
          )}
          {selected !== null && (
            <div className="flex items-center gap-3">
              <span className="text-sm font-bold">Final answer? {q.options[selected].letter}</span>
              <button type="button" onClick={lockIn} className="rounded-full px-7 py-3 text-base font-black shadow-lg" style={{ background: STUDIO.amber, color: '#2a1800' }}>
                Lock it
              </button>
            </div>
          )}
        </>
      ) : lock && !revealed ? (
        <button type="button" onClick={() => setSkipped(true)} className="ml-auto text-sm underline underline-offset-4" style={{ color: STUDIO.muted }}>
          Skip (Space)
        </button>
      ) : lock && revealed && !ended ? (
        <button type="button" onClick={() => void act({ type: 'next' })} className="ml-auto rounded-full px-6 py-2.5 font-black" style={{ background: STUDIO.accent, color: '#1b2400' }}>
          Next question{lock.nextAt ? ` (${Math.max(0, Math.ceil((lock.nextAt - now) / 1000))})` : ''}
        </button>
      ) : ended ? (
        <button type="button" onClick={() => setShowEnd(true)} className="ml-auto rounded-full px-6 py-2.5 font-black" style={{ background: STUDIO.accent, color: '#1b2400' }}>
          See your result
        </button>
      ) : null}
    </div>
  );

  return (
    <div>
      <SoundToggle on={sound} onToggle={toggleSound} />
      <Stage
        host={host}
        hostLine={line}
        talking={host === 'asking'}
        level={v.level}
        timerLeft={Math.min(left, timerSec)}
        timerTotal={timerSec}
        evidence={q.evidence ?? undefined}
        question={
          <>
            {text.slice(0, typed)}
            <span aria-hidden style={{ visibility: 'hidden' }}>
              {text.slice(typed)}
            </span>
            {typed < text.length && <span className="sr-only">{text.slice(typed)}</span>}
          </>
        }
        options={q.options.map((o) => o.text)}
        optionStates={optionStates}
        visibleOptions={visibleOptions}
        lifelinesUsed={[]}
        lifelineStates={lifelineStates}
        onLifeline={onLifeline}
        onPick={answering ? pick : undefined}
        overlay={overlay}
        explanation={explanation}
        dim={!!lock && !revealed}
        footer={footer}
      />
      {error && (
        <p role="alert" className="mt-3 text-sm font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

function SoundToggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <div className="mb-2 flex justify-end">
      <button type="button" onClick={onToggle} aria-pressed={on} className="rounded-full border border-line px-3 py-1 text-xs font-semibold">
        {on ? '🔊 Sound on' : '🔇 Sound off'}
      </button>
    </div>
  );
}

const END_TITLE: Record<HotSeatView['status'], string> = { active: '', won: 'Top of the ladder!', lost: 'Out of the Hot Seat', walked: 'Run over' };

interface EndProps {
  v: HotSeatView;
  dryRun: boolean;
  onReset: () => void;
  reduced: boolean;
  sound: boolean;
  onSound: () => void;
}

function EndScreen({ v, dryRun, onReset, reduced, sound, onSound }: EndProps) {
  const reached = LADDER.findIndex((r) => r.points === v.ladderPoints) + 1;
  const [climb, setClimb] = useState(reduced ? reached : 0);
  useEffect(() => {
    if (reduced || climb >= reached) return;
    const id = setTimeout(() => setClimb((c) => c + 1), 180);
    return () => clearTimeout(id);
  }, [climb, reached, reduced]);
  const host: HostState = v.status === 'won' ? 'final_win' : v.status === 'walked' ? 'walk_away' : 'wrong';
  const fellBack = v.status === 'lost' && v.ladderPoints > 0;
  return (
    <div>
      <SoundToggle on={sound} onToggle={onSound} />
      <div className="grid gap-6 rounded-3xl p-5 sm:grid-cols-[1fr_230px] sm:p-8" style={{ background: `radial-gradient(120% 80% at 50% 0%, ${STUDIO.bg2}, ${STUDIO.bg} 70%)`, color: STUDIO.text }}>
        <div className="flex flex-col items-center gap-3 text-center">
          <DrToken state={host} size={140} />
          <p className="rounded-2xl px-4 py-2 font-medium" style={{ background: 'rgba(255,255,255,0.08)' }}>
            {hostLine(host, { keep: v.ladderPoints }, seedOf(v.runId))}
          </p>
          <h2 className="mt-2 text-2xl font-black">{END_TITLE[v.status]}</h2>
          <p className="text-4xl font-black tabular-nums" style={{ color: STUDIO.accent }}>
            {fmt(v.ladderPoints)} <span className="text-base font-bold">show points</span>
          </p>
          <p className="text-sm" style={{ color: STUDIO.muted }}>
            {fellBack ? 'Safe at your checkpoint. ' : ''}
            {v.isTest ? 'Test run: no event points.' : `${v.eventPoints} of ${GAME_MAX_POINTS} event points.`} {v.answered} question{v.answered === 1 ? '' : 's'} answered.
          </p>
          <div className="mt-2 flex flex-wrap justify-center gap-3">
            <Link href="/leaderboard" className="rounded-full px-6 py-2.5 font-black" style={{ background: STUDIO.accent, color: '#1b2400' }}>
              See the leaderboard
            </Link>
            {dryRun && (
              <button type="button" onClick={onReset} className="rounded-full border px-5 py-2.5 text-sm font-bold" style={{ borderColor: STUDIO.panelLine }}>
                Reset test run
              </button>
            )}
          </div>
        </div>
        <Ladder level={Math.max(1, climb)} />
      </div>
    </div>
  );
}
