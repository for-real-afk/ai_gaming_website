'use client';
// Midnight at the Lab screen parts. Only transform/opacity animate; reduced motion falls back to fades via MotionConfig.
import { AnimatePresence, m as motion } from 'framer-motion';
import { Creepster } from 'next/font/google';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { EscapeView } from '@/lib/escape/service';
import { Byte, NIGHT, Phantom } from './characters';

export const spooky = Creepster({ weight: '400', subsets: ['latin'], display: 'swap' });

const TYPE_MS_PER_CHAR = 12;
const TYPE_CAP_MS = 500;
const DANGER_SEC = 60;

export const mmss = (sec: number) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;

export function FlipClock({ seconds }: { seconds: number }) {
  const danger = seconds <= DANGER_SEC;
  return (
    <span className={`flex gap-1 ${danger ? 'lab-shake' : ''}`} role="timer" aria-label={`${Math.floor(seconds / 60)} minutes ${seconds % 60} seconds left`}>
      {mmss(seconds)
        .split('')
        .map((c, i) =>
          c === ':' ? (
            <span key={i} className="px-0.5 text-xl font-bold" aria-hidden>
              :
            </span>
          ) : (
            <span
              key={i}
              aria-hidden
              className="relative grid h-9 w-7 place-items-center rounded-md text-xl font-bold tabular-nums"
              style={{ background: '#120b20', color: danger ? '#ff5a4a' : NIGHT.cream, boxShadow: `inset 0 -2px 0 ${NIGHT.ink}` }}
            >
              {c}
              <span className="absolute inset-x-0 top-1/2 h-px bg-black/60" />
            </span>
          ),
        )}
    </span>
  );
}

export function Doors({ room, cleared }: { room: number; cleared: number }) {
  return (
    <span className="flex gap-1" role="img" aria-label={`Room ${room} of 8, ${cleared} cleared`}>
      {Array.from({ length: 8 }, (_, i) => (
        <svg key={i} viewBox="0 0 14 20" width="14" height="20" aria-hidden>
          <path d="M1 19 V6 a6 6 0 0 1 12 0 V19 Z" fill={i < cleared ? NIGHT.lime : i + 1 === room ? NIGHT.purpleLight : 'transparent'} stroke={NIGHT.cream} strokeWidth="1.5" />
        </svg>
      ))}
    </span>
  );
}

export function EscapeTopBar({ view, seconds, playerName, pop, extra }: { view: EscapeView; seconds: number; playerName: string; pop: { id: number; text: string } | null; extra?: ReactNode }) {
  return (
    <div className="relative z-30 flex flex-wrap items-center justify-between gap-3 px-4 py-3" style={{ background: NIGHT.ink, color: NIGHT.cream }}>
      <span className="flex flex-wrap items-center gap-3">
        <span className={`${spooky.className} text-2xl tracking-wide`} style={{ color: NIGHT.lime }}>
          {view.roomName}
        </span>
        <Doors room={view.room} cleared={view.roomsCleared} />
      </span>
      <span className="relative">
        <FlipClock seconds={seconds} />
        <AnimatePresence>
          {pop && (
            <motion.span
              key={pop.id}
              className="absolute -bottom-6 right-0 z-30 rounded px-1.5 text-sm font-bold"
              style={{ background: '#ff5a4a', color: '#fff' }}
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
              transition={{ duration: 0.2 }}
            >
              {pop.text}
            </motion.span>
          )}
        </AnimatePresence>
      </span>
      <span className="flex items-center gap-3 font-semibold">
        {playerName}
        {extra}
      </span>
    </div>
  );
}

/** Draining ring around PHANTOM. `fraction` = room time left (1 → 0). */
export function RoomTimerRing({ fraction, seconds }: { fraction: number; seconds: number }) {
  const r = 46;
  const c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full -rotate-90" role="img" aria-label={`${seconds} seconds left in this room`}>
      <circle cx="50" cy="50" r={r} fill="none" stroke={NIGHT.purpleLight} strokeWidth="3" opacity="0.6" />
      <circle
        cx="50"
        cy="50"
        r={r}
        fill="none"
        stroke={fraction < 0.25 ? '#ff5a4a' : NIGHT.lime}
        strokeWidth="3"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - Math.max(0, Math.min(1, fraction)))}
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Grows to fit the question (no fixed height). Typewriter: 12 ms/char, capped at 500 ms; a tap reveals it all. */
export function QuestionBubble({ text, hints }: { text: string; hints: string[] }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce || !text) {
      setShown(text.length);
      return;
    }
    setShown(0);
    const per = Math.min(TYPE_MS_PER_CHAR, TYPE_CAP_MS / text.length);
    const t0 = performance.now();
    let raf = 0;
    const tick = () => {
      const n = Math.min(text.length, Math.floor((performance.now() - t0) / per));
      setShown(n);
      if (n < text.length) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [text]);
  return (
    <div
      onClick={() => setShown(text.length)}
      className="relative mx-auto -mt-5 w-[min(100%,46rem)] cursor-default rounded-2xl border-4 px-5 py-4 text-lg font-semibold leading-snug md:text-xl"
      style={{ background: NIGHT.cream, borderColor: NIGHT.ink, color: NIGHT.ink }}
    >
      <span className="absolute -top-3 left-1/2 size-5 -translate-x-1/2 rotate-45 border-l-4 border-t-4" style={{ background: NIGHT.cream, borderColor: NIGHT.ink }} aria-hidden />
      {/* Full text is always laid out (the untyped tail is transparent), so the bubble never resizes or clips while typing. */}
      <p>
        <span className="sr-only">{text}</span>
        <span aria-hidden>
          {text.slice(0, shown)}
          <span className="opacity-0">{text.slice(shown)}</span>
        </span>
      </p>
      {hints.length > 0 && (
        <ul className="mt-3 space-y-1 border-t-2 pt-2 text-sm font-medium" style={{ borderColor: `${NIGHT.ink}33` }}>
          {hints.map((h, i) => (
            <li key={i}>
              🐾 Byte’s hint {i + 1}: {h}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

interface AnswerPanelProps {
  view: EscapeView;
  me: string;
  pending: boolean;
  message: string | null;
  onSubmit: (answer: string) => void;
  onHint: () => void;
  inputRef: React.RefObject<HTMLInputElement | null>;
}

export function AnswerPanel({ view, me, pending, message, onSubmit, onHint, inputRef }: AnswerPanelProps) {
  const [value, setValue] = useState('');
  const othersChecking = view.checking && view.checking !== me ? view.checking : null;
  const nextHintCost = [20, 40][view.hintsThisRoom];
  function submit(e: FormEvent) {
    e.preventDefault();
    const v = value.trim();
    if (!v || pending) return;
    onSubmit(v);
    setValue('');
  }
  return (
    <form onSubmit={submit} className="space-y-3 p-4" style={{ background: NIGHT.purple }}>
      <div className="flex gap-2">
        <input
          ref={inputRef}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          maxLength={200}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          aria-label="Your answer"
          placeholder={othersChecking ? `Checking ${othersChecking}’s answer…` : 'Type your answer…'}
          className="min-w-0 flex-1 rounded-xl border-4 px-4 py-3 text-lg outline-none focus:ring-2"
          style={{ background: '#120b20', borderColor: NIGHT.ink, color: NIGHT.cream }}
        />
        <button
          type="submit"
          disabled={pending || !value.trim()}
          className="rounded-xl border-4 px-5 font-bold transition-opacity disabled:opacity-60"
          style={{ background: NIGHT.lime, borderColor: NIGHT.ink, color: NIGHT.ink }}
        >
          {pending ? '…' : 'Unlock'}
        </button>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm" style={{ color: NIGHT.cream }}>
        <span className="flex min-h-6 flex-wrap items-center gap-2" aria-live="polite">
          {othersChecking && <span className="opacity-80">Checking {othersChecking}’s answer…</span>}
          {message && <span style={{ color: '#ffb4a8' }}>{message}</span>}
          {view.chips.map((c, i) => (
            <span key={`${c.answer}-${i}`} className="rounded-full border px-2 opacity-60" style={{ borderColor: NIGHT.cream }}>
              <s>{c.answer}</s>
              {c.by && <span className="opacity-80"> · {c.by}</span>}
            </span>
          ))}
        </span>
        <button type="button" onClick={onHint} disabled={nextHintCost === undefined || pending} className="rounded-lg border-2 px-3 py-1 disabled:opacity-40" style={{ borderColor: NIGHT.tealLight }}>
          🐾 {nextHintCost === undefined ? 'Byte is out of hints' : `Ask Byte (−${nextHintCost}s)`}
        </button>
      </div>
    </form>
  );
}

/** Door swings, the lesson line shows for 1.2 s, then the next room fades in. */
export function DoorTransition({ lesson, nextRoom }: { lesson: string; nextRoom: string | null }) {
  return (
    <motion.div className="absolute inset-0 z-20 grid place-items-center overflow-hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
      <div className="absolute inset-0" style={{ background: '#0c0714' }} />
      <motion.div
        className="absolute inset-y-0 left-0 w-1/2 origin-left border-r-4"
        style={{ background: '#4a2f1e', borderColor: NIGHT.ink }}
        initial={{ scaleX: 1 }}
        animate={{ scaleX: 0 }}
        transition={{ duration: 0.45, ease: 'easeIn' }}
      />
      <motion.div
        className="absolute inset-y-0 right-0 w-1/2 origin-right border-l-4"
        style={{ background: '#4a2f1e', borderColor: NIGHT.ink }}
        initial={{ scaleX: 1 }}
        animate={{ scaleX: 0 }}
        transition={{ duration: 0.45, ease: 'easeIn' }}
      />
      <motion.div className="relative max-w-xl px-6 text-center" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.2, duration: 0.2 }}>
        <span className="inline-block">
          <Byte mood="cheer" size={84} />
        </span>
        <p className="mt-2 text-sm uppercase tracking-widest" style={{ color: NIGHT.lime }}>
          Door unlocked
        </p>
        <p className="mt-2 text-lg font-semibold" style={{ color: NIGHT.cream }}>
          {lesson}
        </p>
        {nextRoom && (
          <p className={`${spooky.className} mt-3 text-2xl`} style={{ color: NIGHT.lime }}>
            → {nextRoom}
          </p>
        )}
      </motion.div>
    </motion.div>
  );
}

export function Results({ view, onReset }: { view: EscapeView; onReset?: () => void }) {
  const escaped = view.status === 'escaped';
  const headRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headRef.current?.focus(), []);
  return (
    <div className="space-y-6 p-6" style={{ background: '#120b20', color: NIGHT.cream }}>
      <div className="flex flex-wrap items-center gap-6">
        <Phantom mood={escaped ? 'foiled' : 'cackle'} size={120} />
        <div>
          <h2 ref={headRef} tabIndex={-1} className={`${spooky.className} text-4xl outline-none`} style={{ color: NIGHT.lime }}>
            {escaped ? 'You escaped!' : 'Trapped in the lab…'}
          </h2>
          <p className="mt-1 opacity-80">{escaped ? 'PHANTOM fizzles: “I’d have kept you here forever if it weren’t for your meddling prompts!”' : 'The lights go out. PHANTOM cackles somewhere in the dark.'}</p>
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {[
          ['Score', String(view.score ?? 0)],
          ['Time left', mmss(view.secondsLeft)],
          ['Rooms cleared', `${view.roomsCleared}/8`],
          ['Wrong answers', String(view.wrong)],
          ['Hints used', String(view.hintsTotal)],
        ].map(([k, v]) => (
          <div key={k} className="rounded-xl p-3" style={{ background: NIGHT.purple }}>
            <dt className="text-xs opacity-70">{k}</dt>
            <dd className="text-2xl font-bold tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
      {view.recap && (
        <section>
          <h3 className="mb-2 text-lg font-semibold">AI lessons from tonight</h3>
          <ol className="space-y-2">
            {view.recap.map((r, i) => (
              <li key={i} className="rounded-xl p-3 text-sm" style={{ background: NIGHT.purple }}>
                <p className="text-xs opacity-60">
                  Room {r.room} · {r.roomName} {r.cleared ? '· solved' : ''}
                </p>
                <p className="mt-1">{r.question}</p>
                <p className="mt-1">
                  <b style={{ color: NIGHT.lime }}>{r.answer}</b> · <span className="opacity-80">{r.lesson}</span>
                </p>
              </li>
            ))}
          </ol>
        </section>
      )}
      {onReset && (
        <button onClick={onReset} className="rounded-lg border-2 px-3 py-1 text-sm" style={{ borderColor: NIGHT.tealLight }}>
          Reset (dev only)
        </button>
      )}
    </div>
  );
}
