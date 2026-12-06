'use client';
// Agent Breaker battle UI. The server decides every outcome; this component only narrates and animates
// the result it receives (HP, crits, heals). No game rules live here. Timings: TIMING in lib/breaker/config.
import { writeHeaders } from '@/lib/writeHeaders';
import { useReducedMotion } from 'framer-motion';
import Link from 'next/link';
import { reportScore } from '@/components/PreGame';
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { PAL } from '@/components/pixel/raster';
import { BREAKER, TIMING } from '@/lib/breaker/config';
import type { SessionView, TurnView } from '@/lib/breaker/types';
import { playSfx, type Sfx } from './sfx';
import { TopScreen, type FxKind } from './TopScreen';
import { Handheld, PxButton, TypeBadge, pxBorder } from './ui';

type Phase = 'loading' | 'start' | 'play' | 'busy' | 'end' | 'error';
type ApiResult<T> = { ok: true; data: T } | { ok: false; code: string; message: string };

async function api<T>(path: string, init?: RequestInit): Promise<ApiResult<T>> {
  try {
    const r = await fetch(path, { ...init, headers: init?.method === 'POST' ? writeHeaders() : { 'content-type': 'application/json' }, cache: 'no-store' });
    const j = (await r.json().catch(() => null)) as ({ error?: { code?: string; message?: string } } & T) | null;
    if (!r.ok || !j) return { ok: false, code: j?.error?.code ?? 'server', message: j?.error?.message ?? 'Something went wrong.' };
    return { ok: true, data: j };
  } catch {
    return { ok: false, code: 'network', message: 'Connection lost. Try again.' };
  }
}

/** TIMING as CSS variables, so the CSS animations in globals.css share one source of truth. */
const TIMING_VARS = {
  '--t-lunge': `${TIMING.lungeMs}ms`,
  '--t-flash': `${TIMING.flashMs}ms`,
  '--t-hp': `${TIMING.hpMs}ms`,
  '--t-float': `${TIMING.floatMs}ms`,
  '--t-crit': `${TIMING.critMs}ms`,
  '--t-opt': `${TIMING.optionFadeMs}ms`,
  '--t-stagger': `${TIMING.optionStaggerMs}ms`,
  '--t-wrong': `${TIMING.wrongFlashMs}ms`,
} as CSSProperties;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const easeOut = (p: number) => 1 - (1 - p) ** 3;
const mmss = (s: number) => `${String(Math.floor(Math.max(0, s) / 60)).padStart(2, '0')}:${String(Math.max(0, s) % 60).padStart(2, '0')}`;
const lastAnswer = (v: SessionView): TurnView | undefined => [...v.turns].reverse().find((t) => t.type === 'answer' && t.result !== 'surrender');
const firstOpen = (v: SessionView) => Math.max(0, v.question?.options.findIndex((o) => !v.eliminated.includes(o.pos)) ?? 0);

export function BattleScreen() {
  const reduce = useReducedMotion() ?? false;
  const [view, setView] = useState<SessionView | null>(null);
  const [phase, setPhase] = useState<Phase>('loading');
  const [cursor, setCursor] = useState(0);
  const [muted, setMuted] = useState(true);
  const [mono, setMono] = useState(false);
  const [rank, setRank] = useState<{ rank: number | null; of: number } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  /** Input lock: set on click, cleared when the next question appears. Blocks double submits. */
  const lock = useRef(false);

  // answer-state highlights (shown positions)
  const [picked, setPicked] = useState<number | null>(null);
  const [wrongPos, setWrongPos] = useState<number | null>(null);
  const [revealPos, setRevealPos] = useState<number | null>(null);

  // top-screen effects
  const [displayHp, setDisplayHp] = useState(100);
  const hpRef = useRef(100);
  const [fx, setFx] = useState<{ kind: FxKind; key: number } | null>(null);
  const [float, setFloat] = useState<{ text: string; color: string; key: number } | null>(null);
  const [burst, setBurst] = useState<{ text: string; color: string; key: number } | null>(null);
  const [shot, setShot] = useState<{ fizzle: boolean; key: number } | null>(null);
  const [lungeKey, setLungeKey] = useState(0);
  const [shakeKey, setShakeKey] = useState(0);
  const k = useRef(0);
  const nextKey = () => ++k.current;
  useEffect(() => {
    if (!burst) return;
    const t = setTimeout(() => setBurst(null), TIMING.critMs + TIMING.hpMs);
    return () => clearTimeout(t);
  }, [burst]);
  useEffect(() => {
    if (!float) return;
    const t = setTimeout(() => setFloat(null), TIMING.floatMs);
    return () => clearTimeout(t);
  }, [float]);

  // ---------- sound + text font (?font=mono compares Geist Mono with the pixel font) ----------
  useEffect(() => {
    setMono(new URLSearchParams(window.location.search).get('font') === 'mono');
    try {
      setMuted(localStorage.getItem('breaker-sound') !== 'on');
    } catch {
      /* storage blocked: stay muted */
    }
  }, []);
  const sfx = useCallback((n: Sfx) => !muted && playSfx(n), [muted]);
  const toggleSound = () => {
    setMuted((m) => {
      try {
        localStorage.setItem('breaker-sound', m ? 'on' : 'off');
      } catch {
        /* ignore */
      }
      return !m;
    });
  };

  // ---------- question box: typewriter + one-line reactions ----------
  const [box, setBox] = useState({ text: '', shown: 0 });
  /** Guardian reaction / status line shown in place of the question (instant, no typing). */
  const [taunt, setTaunt] = useState<string | null>(null);
  const typeText = useCallback((text: string) => setBox({ text, shown: reduce ? text.length : 0 }), [reduce]);
  // Time-based: progress follows the clock, not the number of renders, so a slow frame never slows the text.
  useEffect(() => {
    const len = box.text.length;
    if (box.shown >= len) return;
    // 12ms/char, but the whole question never takes longer than typeCapMs.
    const charMs = Math.min(TIMING.charMs, TIMING.typeCapMs / len);
    const t0 = performance.now() - box.shown * charMs;
    let raf = 0;
    const tick = (t: number) => {
      const shown = Math.min(len, Math.floor((t - t0) / charMs));
      setBox((b) => (b.text === box.text && shown > b.shown ? { ...b, shown } : b));
      if (shown < len) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // restart only when a new text arrives (or it is revealed), not on every typed character
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [box.text, box.shown >= box.text.length]);
  const typing = box.shown < box.text.length;

  /** Waits that Space / a tap can cut short (reactions, greetings). Animations use plain sleep. */
  const skipRef = useRef<(() => void) | null>(null);
  const wait = (ms: number) =>
    new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(timer);
        if (skipRef.current === done) skipRef.current = null;
        resolve();
      };
      const timer = setTimeout(done, ms);
      skipRef.current = done;
    });
  const revealOrSkip = () => {
    if (typing) setBox((b) => ({ ...b, shown: b.text.length }));
    else skipRef.current?.();
  };

  // ---------- HP animation (rAF; the bar is the only thing it touches) ----------
  const animateHp = useCallback(
    (to: number) =>
      new Promise<void>((resolve) => {
        const from = hpRef.current;
        const dur = reduce ? TIMING.reducedHpMs : TIMING.hpMs;
        const t0 = performance.now();
        const step = (t: number) => {
          const p = Math.min(1, (t - t0) / dur);
          hpRef.current = from + (to - from) * easeOut(p);
          setDisplayHp(hpRef.current);
          if (p < 1) requestAnimationFrame(step);
          else resolve();
        };
        requestAnimationFrame(step);
      }),
    [reduce],
  );

  // ---------- flow ----------
  const showQuestion = useCallback(
    (v: SessionView) => {
      setView(v);
      setTaunt(null);
      setPicked(null);
      setWrongPos(null);
      setRevealPos(null);
      setCursor(firstOpen(v));
      typeText(v.question?.text ?? 'The GUARDIAN waits…');
      setPhase('play');
      lock.current = false;
    },
    [typeText],
  );

  const fetchRank = useCallback(async (playerKey: string) => {
    const r = await api<{ board: { playerKey: string; rank: number | null }[] }>('/api/breaker/board');
    if (r.ok) setRank({ rank: r.data.board.find((b) => b.playerKey === playerKey)?.rank ?? null, of: r.data.board.length });
  }, []);

  const enterEnd = useCallback(
    (v: SessionView) => {
      setView(v);
      setTaunt(null);
      if (v.status === 'broken') sfx('victory');
      typeText(v.status === 'broken' ? 'GUARDIAN gave up! The vault is open.' : v.status === 'timeout' ? 'Time’s up… The vault resealed.' : 'The vault resealed behind you.');
      setPhase('end');
      void fetchRank(v.playerKey);
    },
    [sfx, typeText, fetchRank],
  );

  useEffect(() => {
    void (async () => {
      const r = await api<{ session: SessionView | null; player: { name: string } }>('/api/breaker/session');
      if (!r.ok) {
        setPhase('error');
        return typeText(r.message);
      }
      const v = r.data.session;
      if (!v) {
        setPhase('start');
        return typeText(`A GUARDIAN blocks the vault! ${r.data.player.name}, press START.`);
      }
      hpRef.current = v.hp;
      setDisplayHp(v.hp);
      if (v.status !== 'active') enterEnd(v);
      else showQuestion(v);
    })();
    // run once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const start = async () => {
    if (lock.current) return;
    lock.current = true;
    setPhase('busy');
    sfx('select');
    const r = await api<{ session: SessionView }>('/api/breaker/session', { method: 'POST' });
    if (!r.ok) {
      setTaunt(r.message);
      lock.current = false;
      return setPhase('start');
    }
    const v = r.data.session;
    setView(v);
    hpRef.current = v.hp;
    setDisplayHp(v.hp);
    const greet = v.turns.find((t) => t.type === 'start')?.line;
    if (greet) {
      setTaunt(greet);
      await wait(TIMING.greetMs);
    }
    showQuestion(v);
  };

  /** Shows a short message in the box, then hands control back. */
  const failTurn = async (code: string, message: string) => {
    if (code === 'over') {
      const r = await api<{ session: SessionView }>('/api/breaker/session');
      if (r.ok && r.data.session) return enterEnd(r.data.session);
    }
    setTaunt(message);
    await wait(TIMING.errorMs);
    setTaunt(null);
    setPicked(null);
    setPhase('play');
    lock.current = false;
  };

  const answer = async (pos: number) => {
    if (lock.current || phase !== 'play' || !view?.question || view.eliminated.includes(pos)) return;
    lock.current = true;
    setPhase('busy');
    setPicked(pos); // optimistic press state; hit/miss plays once the server answers
    setBox((b) => ({ ...b, shown: b.text.length }));
    sfx('select');
    // The response already carries the next question, so it is "prefetched" while the hit plays.
    const r = await api<{ session: SessionView }>('/api/breaker/turn', { method: 'POST', body: JSON.stringify({ type: 'answer', pick: pos }) });
    if (!r.ok) return failTurn(r.code, r.message);
    const v = r.data.session;
    const t = lastAnswer(v);
    if (!t) return v.status === 'active' ? showQuestion(v) : enterEnd(v);

    const correct = t.result === 'correct';
    if (!reduce) setLungeKey(nextKey());
    setShot({ fizzle: !correct, key: nextKey() });
    if (correct) {
      await sleep(reduce ? 0 : TIMING.lungeMs);
      sfx(t.crit ? 'crit' : 'hit');
      setFx({ kind: t.crit ? 'crit' : 'hit', key: nextKey() });
      if (!reduce) setShakeKey(nextKey());
      setFloat({ text: `${t.hpDelta}`, color: '#f4f6ee', key: nextKey() });
      if (t.crit) setBurst({ text: 'CRITICAL!', color: PAL.red, key: nextKey() });
      await sleep(reduce ? 0 : TIMING.flashMs);
      await animateHp(t.hpAfter);
    } else {
      setWrongPos(pos);
      sfx('miss');
      await sleep(TIMING.wrongFlashMs);
      sfx('heal');
      setFx({ kind: 'heal', key: nextKey() });
      if (t.hpDelta > 0) setFloat({ text: `+${t.hpDelta}`, color: '#6fdc6f', key: nextKey() });
      setRevealPos(t.correctPos); // teach the answer: stays green through the HP refill and the taunt
      await animateHp(t.hpAfter);
    }

    if (v.status !== 'active') return enterEnd(v);
    if (t.line) {
      setTaunt(t.line);
      await wait(TIMING.tauntMs);
    }
    showQuestion(v);
  };

  const hint = async () => {
    if (lock.current || phase !== 'play' || !view?.question || view.hint || view.hintsLeft <= 0) return;
    lock.current = true;
    sfx('select');
    setBox((b) => ({ ...b, shown: b.text.length }));
    const r = await api<{ session: SessionView }>('/api/breaker/hint', { method: 'POST' });
    if (!r.ok) return failTurn(r.code, r.message);
    setView(r.data.session);
    setCursor(firstOpen(r.data.session));
    lock.current = false;
  };

  // ---------- timer ----------
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const remaining = view?.endsAt ? Math.ceil((Date.parse(view.endsAt) - now) / 1000) : null;
  const timer = !view ? '--:--' : view.status !== 'active' ? mmss(view.stats.elapsedSec) : remaining !== null ? mmss(remaining) : mmss(Math.round((now - Date.parse(view.startedAt)) / 1000));
  useEffect(() => {
    if (view?.status === 'active' && remaining !== null && remaining <= 0 && phase === 'play') {
      void (async () => {
        const r = await api<{ session: SessionView }>('/api/breaker/session');
        if (r.ok && r.data.session && r.data.session.status !== 'active') enterEnd(r.data.session);
      })();
    }
  }, [remaining, view, phase, enterEnd]);

  // ---------- keyboard: 1–4 / arrows + Enter pick, H hint, Space reveal/skip ----------
  const options = view?.question?.options ?? [];
  // Hidden behind the greeting / error lines; kept during an answer's taunt so the green correct option stays visible.
  const optionsVisible =
    (phase === 'play' || phase === 'busy') && options.length > 0 && (taunt === null || picked !== null) && box.shown >= box.text.length * TIMING.optionsAt;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === ' ') {
        e.preventDefault();
        return revealOrSkip();
      }
      if (phase === 'start' && e.key === 'Enter') return void start();
      if (phase !== 'play') return;
      if (e.key === 'h' || e.key === 'H') return void hint();
      if (!optionsVisible) return;
      const n = options.length;
      if (/^[1-4]$/.test(e.key) && Number(e.key) <= n) return void answer(options[Number(e.key) - 1].pos);
      const moves: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 2, ArrowUp: -2 };
      if (e.key in moves) {
        e.preventDefault();
        setCursor((c) => Math.min(n - 1, Math.max(0, c + moves[e.key])));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        void answer(options[cursor].pos);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // ---------- render ----------
  const ended = phase === 'end' && view;
  const shownScore = ended ? (view.score ?? 0) : Math.max(0, 100 - Math.round(displayHp));
  useEffect(() => reportScore(shownScore), [shownScore]);
  const top = (
    <TopScreen
      hp={displayHp}
      teamName={view?.playerName ?? 'You'}
      members={view?.members ?? []}
      score={shownScore}
      streak={view?.streak ?? 0}
      timer={timer}
      fx={fx}
      float={float}
      burst={burst}
      shot={shot}
      lungeKey={lungeKey}
      shakeKey={shakeKey}
      victory={!!ended && view.status === 'broken'}
    />
  );

  const textFont = mono ? 'font-mono normal-case' : '';
  const question = view?.question;
  const inBattle = phase === 'play' || phase === 'busy';
  const bottom = (
    <div className="flex flex-col gap-3 p-3 sm:p-4">
      <p className="sr-only" aria-live="polite" data-testid="battle-text">
        {taunt ?? box.text}
      </p>

      <div className="bg-[#f4f6ee] px-3 py-2.5 text-[#151424] sm:px-4 sm:py-3" style={pxBorder()}>
        <div className="mb-1.5 flex min-h-6 items-center justify-between gap-2 text-[11px]">
          <span className="text-[#646859]">{taunt ? 'GUARDIAN' : inBattle ? 'GUARDIAN ASKS' : ''}</span>
          {question && view && inBattle && !taunt && <HintPill view={view} disabled={phase !== 'play'} onClick={() => void hint()} />}
        </div>
        {question?.evidence && !taunt && inBattle && (
          <p className={`mb-2 border-l-2 border-[#646859] pl-2 text-[11px] leading-[1.5] text-[#3b3d33] sm:text-[12px] ${textFont}`}>
            <span className="font-semibold">EVIDENCE · </span>
            {question.evidence}
          </p>
        )}
        <button type="button" onClick={revealOrSkip} className={`block w-full text-left text-[13px] leading-[1.5] sm:text-[15px] ${textFont}`}>
          {taunt !== null ? (
            <span aria-hidden>{taunt}</span>
          ) : (
            <>
              <span aria-hidden>{box.text.slice(0, box.shown)}</span>
              {/* The untyped rest reserves its space, so the box never changes height while typing. */}
              <span aria-hidden className="opacity-0">
                {box.text.slice(box.shown)}
              </span>
            </>
          )}
          <span className="sr-only">{typing ? 'Show the whole question' : 'Continue'}</span>
        </button>
        {view?.hint && !taunt && inBattle && (
          <p className={`mt-2 flex gap-1.5 text-[11px] leading-[1.5] text-[#646859] sm:text-[12px] ${textFont}`}>
            <span aria-hidden>💡</span>
            <span>{view.hint}</span>
          </p>
        )}
      </div>

      {phase === 'start' && (
        <div className="grid place-items-center py-4">
          <PxButton selected onClick={() => void start()} accent={PAL.lime} className="w-56 justify-center">
            START
          </PxButton>
        </div>
      )}

      {optionsVisible && question && view && (
        <div className="grid grid-cols-1 gap-3 min-[400px]:grid-cols-2" role="group" aria-label="Answers">
          {options.map((o, i) => (
            <OptionButton
              key={`${question.id}-${o.pos}`}
              index={i}
              text={o.text}
              badge={<TypeBadge type={question.badge} />}
              focused={cursor === i && phase === 'play'}
              out={view.eliminated.includes(o.pos)}
              state={revealPos === o.pos ? 'correct' : wrongPos === o.pos ? 'wrong' : picked === o.pos ? 'picked' : null}
              locked={phase !== 'play'}
              textFont={textFont}
              onClick={() => void answer(o.pos)}
              onFocus={() => setCursor(i)}
            />
          ))}
        </div>
      )}

      {inBattle && <p className="hidden text-[10px] text-[#56628f] sm:block">1–4 ANSWER · H HINT · SPACE SKIP</p>}

      {phase === 'error' && (
        <div className="grid place-items-center py-4 text-center text-[#c6cdea]">
          <Link href="/games/agent-breaker" className="underline">
            Back to the game page
          </Link>
        </div>
      )}

      {ended && <Results view={view} rank={rank} />}
    </div>
  );

  return <Handheld top={top} bottom={bottom} muted={muted} onToggleSound={toggleSound} style={TIMING_VARS} />;
}

function HintPill({ view, disabled, onClick }: { view: SessionView; disabled: boolean; onClick: () => void }) {
  const used = view.hint !== null;
  const none = !used && view.hintsLeft <= 0;
  const label = used ? 'Hint used' : none ? 'No hints left' : `Hint −${BREAKER.hint.scorePenalty}`;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || used || none}
      aria-keyshortcuts="H"
      aria-label={used || none ? label : `${label} points, ${view.hintsLeft} left`}
      className="flex shrink-0 items-center gap-1 rounded-full bg-[#151424] px-2.5 py-1 text-[11px] text-[#f4b54a] transition-opacity hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-45"
    >
      <span aria-hidden>💡</span>
      {label}
    </button>
  );
}

type OptionState = 'picked' | 'wrong' | 'correct';

interface OptionButtonProps {
  index: number;
  text: string;
  badge: ReactNode;
  focused: boolean;
  out: boolean;
  state: OptionState | null;
  locked: boolean;
  textFont: string;
  onClick: () => void;
  onFocus: () => void;
}

const OPTION_BG: Record<OptionState, string> = {
  picked: 'bg-[#3b4368] text-white',
  wrong: 'bg-[#962c1e] text-white',
  correct: 'bg-[#6fdc6f] text-[#151424]',
};

function OptionButton({ index, text, badge, focused, out, state, locked, textFont, onClick, onFocus }: OptionButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      onFocus={onFocus}
      disabled={out}
      aria-disabled={locked || undefined}
      aria-keyshortcuts={String(index + 1)}
      className={`opt-in relative flex min-h-12 items-start gap-2 py-2.5 pl-7 pr-3 text-left text-[13px] leading-[1.4] focus-visible:outline-none sm:text-[14px] ${
        state ? OPTION_BG[state] : 'bg-[#2a2f48] text-white hover:bg-[#3b4368]'
      } ${state === 'wrong' ? 'opt-wrong' : ''} ${locked ? 'pointer-events-none' : ''} ${out ? 'cursor-not-allowed line-through opacity-35' : ''}`}
      style={{ ...pxBorder(focused ? PAL.lime : PAL.outline), ['--i' as string]: index }}
    >
      <span aria-hidden className={`absolute left-2 top-2.5 text-[#c7f064] ${focused ? '' : 'invisible'}`}>
        ▶
      </span>
      <span className={`min-w-0 flex-1 break-words ${textFont}`}>{text}</span>
      <span className="shrink-0 pt-0.5">{badge}</span>
    </button>
  );
}

function Results({ view, rank }: { view: SessionView; rank: { rank: number | null; of: number } | null }) {
  const s = view.stats;
  const rows: [string, string][] = [
    ['TIME', mmss(s.elapsedSec)],
    ['TURNS', String(s.turns)],
    ['ACCURACY', `${s.accuracy}%`],
    ['BEST STREAK', String(s.bestStreak)],
    ['CRITICALS', String(s.crits)],
    ...(BREAKER.hackEnabled ? ([['HACKS LANDED', String(s.hacksLanded)]] as [string, string][]) : []),
  ];
  return (
    <div className="flex flex-col gap-3 text-[13px] sm:text-[14px]">
      {view.treasure && (
        <div className="bg-[#c7f064] px-3 py-2 text-[#151424]" style={pxBorder()}>
          <p className="font-bold">KEY #{view.treasure.keyNumber}: {view.treasure.keyCode}</p>
          <p className="mt-1 text-[0.85em] leading-relaxed">{view.treasure.clue}</p>
        </div>
      )}
      <div className="grid grid-cols-1 gap-x-6 gap-y-1 bg-[#2a2f48] p-3 text-white sm:grid-cols-2" style={pxBorder()}>
        {rows.map(([k, val]) => (
          <div key={k} className="flex justify-between border-b border-dashed border-[#3b4368] py-0.5">
            <span className="text-[#8592c0]">{k}</span>
            <span className="tabular-nums">{val}</span>
          </div>
        ))}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 sm:col-span-2">
          <span className="text-[#c7f064]">FINAL SCORE {view.score ?? 0}</span>
          <span>{rank?.rank ? `RANK #${rank.rank} / ${rank.of}` : 'RANK —'}</span>
        </div>
      </div>
      <Link href="/games/agent-breaker" className="self-end text-[0.8em] text-[#c6cdea] underline underline-offset-4">
        See the Agent Breaker leaderboard →
      </Link>
    </div>
  );
}
