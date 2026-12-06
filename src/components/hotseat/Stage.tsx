'use client';
// The Hot Seat stage: an original TV-studio look (deep indigo, spotlight beams, LED floor, haze).
// Presentational only: the play screen drives it. Layout uses container queries, so it adapts to the
// box it sits in (desktop stage ≥ 56rem; below that the mobile strip + ladder chip).
import { useState, type ReactNode } from 'react';
import { DrToken, type HostState } from './DrToken';
import { AMBER_UNDER_SEC, LADDER, LIFELINES, RED_UNDER_SEC, type LifelineId } from '@/lib/hotseat/config';
import type { LifelineStatus } from '@/lib/hotseat/engine';

export const STUDIO = {
  bg: '#0d1030',
  bg2: '#1a1e57',
  panel: '#151a4a',
  panelLine: '#3a418f',
  text: '#eef0ff',
  muted: '#a3a8d6',
  accent: '#c7f064',
  amber: '#f5a524',
  correct: '#3fd07a',
  wrong: '#f05252',
} as const;

export type OptionState = 'idle' | 'selected' | 'locked' | 'correct' | 'wrong' | 'dim' | 'removed';

export interface StageProps {
  host: HostState;
  hostLine: string;
  talking?: boolean;
  level: number;
  timerLeft: number;
  timerTotal: number;
  evidence?: string;
  question: ReactNode;
  options: readonly string[];
  optionStates: readonly OptionState[];
  lifelinesUsed: readonly LifelineId[];
  /** Lifeline panel (Crowd Pulse chart, AI call…) shown over the stage. */
  overlay?: ReactNode;
  /** Explanation line after the reveal. */
  explanation?: string;
  canLock?: boolean;
  /** Suspense: studio lights dim. */
  dim?: boolean;
  /** Play mode: tap an option. */
  onPick?: (index: number) => void;
  /** Options shown so far (staggered reveal); the rest keep their space. */
  visibleOptions?: number;
  /** Play mode: replaces the static Walk away / Lock row. */
  footer?: ReactNode;
  lifelineStates?: Record<LifelineId, LifelineStatus>;
  onLifeline?: (id: LifelineId) => void;
}

const fmt = (n: number) => n.toLocaleString('en-US');
const LETTERS = ['A', 'B', 'C', 'D'];

export function Stage(p: StageProps) {
  const row = LADDER[p.level - 1];
  return (
    <div className="@container relative isolate overflow-hidden rounded-3xl font-sans" style={{ background: `radial-gradient(120% 80% at 50% 0%, ${STUDIO.bg2}, ${STUDIO.bg} 70%)`, color: STUDIO.text }}>
      <StudioLights dim={p.dim} />
      <div className="relative grid gap-4 p-4 @4xl:grid-cols-[minmax(0,1fr)_230px] @4xl:gap-6 @4xl:p-6">
        <div className="min-w-0">
          {/* top: host + timer (+ lifelines) */}
          <div className="flex items-center gap-3 @4xl:relative @4xl:justify-center @4xl:gap-8 @4xl:pt-2">
            <div className="shrink-0 @4xl:hidden">
              <DrToken state={p.host} size={64} talking={p.talking} />
            </div>
            <div className="hidden @4xl:block">
              <DrToken state={p.host} size={150} talking={p.talking} />
            </div>
            <div className="min-w-0 flex-1 @4xl:max-w-xs @4xl:flex-none">
              <p className="rounded-2xl px-3 py-2 text-sm font-medium leading-snug @4xl:text-base" style={{ background: 'rgba(255,255,255,0.08)' }}>
                {p.hostLine}
              </p>
              <div className="mt-2 @4xl:hidden">
                <LadderStrip level={p.level} />
              </div>
            </div>
            <Timer left={p.timerLeft} total={p.timerTotal} />
            <div className="absolute right-0 top-0 hidden @4xl:block">
              <Lifelines used={p.lifelinesUsed} states={p.lifelineStates} onUse={p.onLifeline} />
            </div>
          </div>
          <TimerBar left={p.timerLeft} total={p.timerTotal} />
          <div className="mt-3 flex justify-end @4xl:hidden">
            <Lifelines used={p.lifelinesUsed} states={p.lifelineStates} onUse={p.onLifeline} small />
          </div>

          {/* lifeline panel (Crowd Pulse chart, AI call…) sits in the flow, so it never covers the question */}
          {p.overlay && <div className="mt-4 @4xl:mx-auto @4xl:max-w-md">{p.overlay}</div>}

          {/* question + options */}
          <div className="mt-4 @4xl:mt-6">
            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em]" style={{ color: STUDIO.muted }}>
              Question {p.level} · {fmt(row.points)} points{row.checkpoint ? ' · checkpoint' : ''}
            </p>
            <div className="rounded-3xl border px-5 py-4 @4xl:px-7 @4xl:py-5" style={{ background: STUDIO.panel, borderColor: STUDIO.panelLine }}>
              {p.evidence && <Evidence text={p.evidence} />}
              <h2 className="text-lg font-semibold leading-snug @4xl:text-2xl">{p.question}</h2>
              {p.explanation && (
                <p className="mt-3 text-sm font-medium" style={{ color: STUDIO.accent }}>
                  {p.explanation}
                </p>
              )}
            </div>
            <ul className="mt-3 grid gap-2.5 @4xl:mt-4 @4xl:grid-cols-2 @4xl:gap-3">
              {p.options.map((o, i) => {
                const state = p.optionStates[i] ?? 'idle';
                const panel = <OptionPanel letter={LETTERS[i]} text={o} state={state} />;
                return (
                  <li key={i} style={{ visibility: i < (p.visibleOptions ?? 4) ? undefined : 'hidden' }}>
                    {p.onPick ? (
                      <button
                        type="button"
                        className="block w-full rounded-2xl text-left focus-visible:outline-2 focus-visible:outline-offset-2"
                        style={{ outlineColor: STUDIO.accent }}
                        disabled={state === 'removed' || i >= (p.visibleOptions ?? 4)}
                        aria-pressed={state === 'selected'}
                        aria-keyshortcuts={LETTERS[i]}
                        onClick={() => p.onPick!(i)}
                      >
                        {panel}
                      </button>
                    ) : (
                      panel
                    )}
                  </li>
                );
              })}
            </ul>
            {p.footer ?? (
            <div className="mt-4 flex items-center justify-between gap-3">
              <button type="button" className="text-sm underline underline-offset-4" style={{ color: STUDIO.muted }}>
                Walk away
              </button>
              {p.canLock && (
                <button type="button" className="rounded-full px-7 py-3 text-base font-black shadow-lg" style={{ background: STUDIO.amber, color: '#2a1800' }}>
                  Lock it
                </button>
              )}
            </div>
            )}
          </div>
        </div>

        {/* ladder (desktop) */}
        <div className="hidden @4xl:block">
          <Ladder level={p.level} />
        </div>
      </div>
    </div>
  );
}

/* ---------- pieces ---------- */

function StudioLights({ dim }: { dim?: boolean }) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 transition-opacity duration-500" style={{ opacity: dim ? 0.35 : 1 }}>
      {[-28, 0, 28].map((r, i) => (
        <div
          key={i}
          className="absolute -top-20 left-1/2 h-[140%] w-40 origin-top blur-2xl"
          style={{ transform: `translateX(-50%) rotate(${r}deg)`, background: 'linear-gradient(to bottom, rgba(199,240,100,0.16), transparent 70%)' }}
        />
      ))}
      <div className="absolute inset-0" style={{ background: 'radial-gradient(60% 40% at 50% 60%, rgba(255,255,255,0.05), transparent)' }} />
      <div
        className="absolute inset-x-0 bottom-0 h-3"
        style={{ background: `repeating-linear-gradient(90deg, ${STUDIO.accent} 0 6px, transparent 6px 18px)`, opacity: 0.35, filter: 'blur(0.5px)' }}
      />
    </div>
  );
}

export function Timer({ left, total }: { left: number; total: number }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  const color = left <= RED_UNDER_SEC ? STUDIO.wrong : left <= AMBER_UNDER_SEC ? STUDIO.amber : STUDIO.accent;
  return (
    <div className="relative size-14 shrink-0 @4xl:size-20" role="timer" aria-label={`${left} seconds left`}>
      <svg viewBox="0 0 64 64" className="size-full -rotate-90">
        <circle cx="32" cy="32" r={r} fill="none" stroke="rgba(255,255,255,0.15)" strokeWidth="6" />
        <circle cx="32" cy="32" r={r} fill="none" stroke={color} strokeWidth="6" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - left / total)} />
      </svg>
      <span className="absolute inset-0 grid place-items-center text-xl font-black tabular-nums @4xl:text-3xl" style={{ color }}>
        {left}
      </span>
    </div>
  );
}

/** The server's deadline as a draining bar (the ring shows the seconds). */
function TimerBar({ left, total }: { left: number; total: number }) {
  const color = left <= RED_UNDER_SEC ? STUDIO.wrong : left <= AMBER_UNDER_SEC ? STUDIO.amber : STUDIO.accent;
  return (
    <div aria-hidden className="mt-3 h-1.5 overflow-hidden rounded-full" style={{ background: 'rgba(255,255,255,0.12)' }}>
      <div className="h-full rounded-full transition-[width] duration-300 ease-linear" style={{ width: `${Math.max(0, Math.min(1, left / total)) * 100}%`, background: color }} />
    </div>
  );
}

function Evidence({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () =>
    navigator.clipboard?.writeText(text).then(
      () => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      },
      () => setCopied(false),
    );
  return (
    <div className="mb-3 flex items-start gap-2 rounded-xl px-3 py-2 text-sm leading-relaxed @4xl:text-[15px]" style={{ background: 'rgba(255,255,255,0.06)', color: STUDIO.muted }}>
      <p className="flex-1">{text}</p>
      <button type="button" onClick={copy} className="shrink-0 rounded-full px-2 py-0.5 text-xs font-bold" style={{ background: 'rgba(255,255,255,0.1)', color: STUDIO.text }} aria-label="Copy the evidence">
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
}

interface LifelinesProps {
  used: readonly LifelineId[];
  small?: boolean;
  states?: Record<LifelineId, LifelineStatus>;
  onUse?: (id: LifelineId) => void;
}

export function Lifelines({ used, small = false, states, onUse }: LifelinesProps) {
  return (
    <ul className="flex gap-2" aria-label="Lifelines">
      {LIFELINES.map((l) => {
        const st = states?.[l.id];
        const done = used.includes(l.id) || st?.state === 'used';
        const off = !done && st?.state === 'unavailable';
        return (
          <li key={l.id}>
            <button
              type="button"
              title={off ? `${l.name}: ${st?.reason ?? 'unavailable'}` : `${l.name}: ${l.blurb}`}
              aria-label={`${l.name}${done ? ' (used)' : off ? ` (unavailable: ${st?.reason ?? ''})` : ''}`}
              disabled={done || off || !onUse}
              onClick={() => onUse?.(l.id)}
              className={`relative grid place-items-center rounded-full border-2 ${small ? 'size-10 text-base' : 'size-12 text-lg'}`}
              style={{ borderColor: done || off ? 'rgba(255,255,255,0.2)' : STUDIO.accent, background: 'rgba(255,255,255,0.06)', opacity: done ? 0.45 : off ? 0.6 : 1 }}
            >
              <span aria-hidden>{l.icon}</span>
              {done && (
                <span aria-hidden className="absolute inset-0 grid place-items-center text-2xl font-black" style={{ color: STUDIO.wrong }}>
                  ✕
                </span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

const OPTION_STYLE: Record<OptionState, { bg: string; border: string; strip: string; text: string; opacity?: number }> = {
  idle: { bg: STUDIO.panel, border: STUDIO.panelLine, strip: STUDIO.panelLine, text: STUDIO.text },
  selected: { bg: '#1d2466', border: STUDIO.accent, strip: STUDIO.accent, text: STUDIO.text },
  locked: { bg: STUDIO.amber, border: '#ffd27a', strip: '#ffd27a', text: '#2a1800' },
  correct: { bg: STUDIO.correct, border: '#a6f0c4', strip: '#a6f0c4', text: '#062a14' },
  wrong: { bg: STUDIO.wrong, border: '#ffb4b4', strip: '#ffb4b4', text: '#2b0606' },
  dim: { bg: STUDIO.panel, border: STUDIO.panelLine, strip: STUDIO.panelLine, text: STUDIO.text, opacity: 0.4 },
  removed: { bg: 'transparent', border: 'rgba(255,255,255,0.12)', strip: 'transparent', text: 'transparent', opacity: 0.5 },
};

export function OptionPanel({ letter, text, state }: { letter: string; text: string; state: OptionState }) {
  const s = OPTION_STYLE[state];
  return (
    <div
      className="relative flex min-h-[52px] items-center gap-3 overflow-hidden rounded-2xl border-2 py-2.5 pl-6 pr-4 transition-colors"
      style={{ background: s.bg, borderColor: s.border, color: s.text, opacity: s.opacity, boxShadow: state === 'selected' ? `0 0 0 4px rgba(199,240,100,0.25)` : undefined }}
    >
      {/* our angled accent strip */}
      <span aria-hidden className="absolute inset-y-0 left-0 w-3" style={{ background: s.strip, clipPath: 'polygon(0 0, 100% 0, 40% 100%, 0 100%)' }} />
      <span
        className="grid size-8 shrink-0 place-items-center rounded-full text-sm font-black"
        style={{ background: state === 'idle' || state === 'dim' ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.15)', color: state === 'removed' ? 'rgba(255,255,255,0.3)' : undefined }}
      >
        {letter}
      </span>
      <span className="flex-1 text-[15px] font-medium leading-snug">{state === 'removed' ? '' : text}</span>
    </div>
  );
}

export function Ladder({ level }: { level: number }) {
  return (
    <ol className="space-y-1 rounded-3xl border p-3" style={{ borderColor: STUDIO.panelLine, background: 'rgba(0,0,0,0.2)' }} aria-label="Points ladder">
      {[...LADDER].reverse().map((r) => {
        const current = r.level === level;
        const passed = r.level < level;
        return (
          <li
            key={r.level}
            aria-current={current ? 'step' : undefined}
            className={`flex items-center gap-2 rounded-xl px-3 py-1.5 text-sm tabular-nums ${current ? 'motion-safe:animate-pulse' : ''}`}
            style={{
              background: current ? STUDIO.accent : r.checkpoint ? 'rgba(245,165,36,0.18)' : 'transparent',
              color: current ? '#1b2400' : r.checkpoint ? '#fff' : passed ? STUDIO.muted : STUDIO.text,
              fontWeight: current || r.checkpoint ? 800 : 500,
            }}
          >
            <span className="w-6 text-right opacity-80">{r.level}</span>
            <span className="w-4 text-center">{passed ? '✓' : r.checkpoint ? '🛡' : ''}</span>
            <span className="ml-auto">{fmt(r.points)}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** Mobile: the ladder as one strip of 12 rungs (checkpoints amber, the current rung pulses). */
function LadderStrip({ level }: { level: number }) {
  return (
    <div>
      <ol className="flex gap-0.5" aria-label="Points ladder">
        {LADDER.map((r) => (
          <li
            key={r.level}
            aria-current={r.level === level ? 'step' : undefined}
            title={`Q${r.level}: ${fmt(r.points)}${r.checkpoint ? ' (checkpoint)' : ''}`}
            className={`h-2 flex-1 rounded-sm ${r.level === level ? 'motion-safe:animate-pulse' : ''}`}
            style={{ background: r.level === level ? STUDIO.accent : r.level < level ? STUDIO.muted : r.checkpoint ? STUDIO.amber : 'rgba(255,255,255,0.15)' }}
          />
        ))}
      </ol>
      <p className="mt-1 text-xs font-bold tabular-nums" style={{ color: STUDIO.accent }}>
        Q{level} · {fmt(LADDER[level - 1].points)} pts
      </p>
    </div>
  );
}

/* ---------- lifeline panels ---------- */

export function CrowdPulse({ shares, players }: { shares: readonly number[]; players: number | null }) {
  return (
    <div className="rounded-2xl border p-4 shadow-2xl" style={{ background: STUDIO.panel, borderColor: STUDIO.panelLine }}>
      <p className="text-sm font-bold">📊 Crowd Pulse · Simulated crowd</p>
      <div className="mt-3 flex gap-3">
        {shares.map((s, i) => (
          <div key={i} className="flex flex-1 flex-col items-center gap-1">
            <span className="text-xs font-bold tabular-nums">{Math.round(s * 100)}%</span>
            <div className="flex h-20 w-full items-end rounded-md" style={{ background: 'rgba(255,255,255,0.06)' }}>
              <div className="w-full rounded-md" style={{ height: `${Math.max(3, s * 100)}%`, background: STUDIO.accent }} />
            </div>
            <span className="text-xs font-black">{LETTERS[i]}</span>
          </div>
        ))}
      </div>
      <p className="mt-2 text-xs" style={{ color: STUDIO.muted }}>
        {players ? `Based on ${players} players` : 'An estimate, not real players’ answers. It can be wrong.'}
      </p>
    </div>
  );
}

export function AiCall({ text, secondsLeft }: { text: string; secondsLeft: number }) {
  return (
    <div className="rounded-2xl border p-4 shadow-2xl" style={{ background: STUDIO.panel, borderColor: STUDIO.panelLine }}>
      <p className="flex items-center justify-between text-sm font-bold">
        <span>🤖 Ask the AI · on the line</span>
        <span className="tabular-nums" style={{ color: STUDIO.amber }}>
          0:{String(secondsLeft).padStart(2, '0')}
        </span>
      </p>
      <p className="mt-3 rounded-2xl rounded-tl-sm px-3 py-2 text-sm" style={{ background: 'rgba(255,255,255,0.1)' }}>
        {text}
      </p>
      <p className="mt-2 text-xs" style={{ color: STUDIO.muted }}>
        Bots can be confidently wrong. Check it against the question.
      </p>
    </div>
  );
}
