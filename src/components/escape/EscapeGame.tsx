'use client';
// Midnight at the Lab play screen. Server owns timers and grading; this renders, polls and reacts.
// Every reaction comes from diffing the previous view with the next, so server-side changes (timeouts, penalties) animate the same way as your own.
import { writeHeaders } from '@/lib/writeHeaders';
import { AnimatePresence, m as motion } from 'framer-motion';
import { useCallback, useEffect, useRef, useState } from 'react';
import { reportScore } from '@/components/PreGame';
import { ESCAPE } from '@/lib/escape/config';
import type { AnswerResult, EscapeView } from '@/lib/escape/service';
import { NIGHT, Phantom, type ByteMood, type PhantomMood } from './characters';
import { ByteCorner, KeyRing, UnmaskSequence } from './ending';
import { loadSoundPref, playSfx, setSound } from './sfx';
import { AnswerPanel, DoorTransition, EscapeTopBar, QuestionBubble, Results, RoomTimerRing, spooky } from './parts';
import { LobbyScene, RoomScene } from './scenes';

const POLL_MS = 1000;
const TICK_MS = 250;
const WRONG_FX_MS = 600;
const HINT_PEEK_MS = 2500;
/** Door overlay hold; with the 150 ms fade-out the whole correct → next question step stays ≤ 1.5 s. */
const TRANSITION_MS = 1350;
const POP_MS = 1100;
const ROOM_NAMES = ['The Lobby', 'Hall of Echoes', 'The Library', 'Portrait Hall', 'Server Basement', 'Clock Tower', 'The Attic', 'The Vault'];

interface Payload {
  view: EscapeView | null;
  playerName?: string;
  me?: string;
}

async function post(body: object) {
  const res = await fetch('/api/escape', { method: 'POST', headers: writeHeaders(), body: JSON.stringify(body) });
  const j = await res.json().catch(() => null);
  if (!res.ok) throw new Error(j?.error?.message ?? 'Something went wrong.');
  return j;
}

export function EscapeGame() {
  const [view, setViewState] = useState<EscapeView | null>(null);
  // Live score: final once the run ends; before that, what a trapped run would score now.
  const liveScore = view ? (view.score ?? (view.room - 1) * ESCAPE.score.perRoomTrapped) : 0;
  useEffect(() => reportScore(liveScore), [liveScore]);
  const [loaded, setLoaded] = useState(false);
  const [playerName, setPlayerName] = useState('');
  const [me, setMe] = useState('');
  const [fatal, setFatal] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const offset = useRef(0);
  const prev = useRef<EscapeView | null>(null);

  const [phantom, setPhantom] = useState<PhantomMood>('idle');
  const [byte, setByte] = useState<ByteMood>('shiver');
  const [flash, setFlash] = useState(0);
  const [pop, setPop] = useState<{ id: number; text: string } | null>(null);
  const [tooSlow, setTooSlow] = useState(false);
  const [transition, setTransition] = useState<{ lesson: string; nextRoom: string | null } | null>(null);
  const [ending, setEnding] = useState<'none' | 'unmask'>('none');
  const [soundOn, setSoundOn] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const timers = useRef<number[]>([]);

  const later = useCallback((ms: number, fn: () => void) => {
    timers.current.push(window.setTimeout(fn, ms));
  }, []);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const showPop = useCallback(
    (text: string) => {
      const id = Date.now();
      setPop({ id, text });
      later(POP_MS, () => setPop((p) => (p?.id === id ? null : p)));
    },
    [later],
  );

  /** Apply a fresh server view and play whatever changed since the last one. */
  const setView = useCallback(
    (next: EscapeView | null) => {
      if (next) offset.current = next.serverNow - Date.now();
      const p = prev.current;
      prev.current = next;
      setViewState(next);
      if (!p || !next) return;
      if (p.status === 'active' && next.status === 'escaped') {
        setEnding('unmask');
        playSfx('escape');
      }
      if (next.roomsCleared > p.roomsCleared) {
        setByte('cheer');
        playSfx('click');
        later(150, () => playSfx('creak'));
        if (next.lastCleared) setTransition({ lesson: next.lastCleared.lesson, nextRoom: next.status === 'active' ? ROOM_NAMES[next.room - 1] : null });
        later(TRANSITION_MS, () => {
          setTransition(null);
          setByte('shiver');
          setPhantom('idle');
          inputRef.current?.focus();
        });
        return;
      }
      if (next.wrong > p.wrong) {
        setPhantom('cackle');
        setByte('hide');
        setFlash((f) => f + 1);
        showPop('−15s');
        playSfx('laugh');
        later(250, () => playSfx('whimper'));
        later(WRONG_FX_MS, () => {
          setPhantom('taunt');
          setByte('shiver');
        });
      } else if (next.question !== p.question && next.room === p.room) {
        setTooSlow(true);
        setPhantom('cackle');
        showPop('−20s');
        playSfx('laugh');
        later(1200, () => {
          setTooSlow(false);
          setPhantom('idle');
        });
      }
      if (next.hintsThisRoom > p.hintsThisRoom) {
        setByte('hint');
        showPop(next.hintsThisRoom === 1 ? '−20s' : '−40s');
        playSfx('bark');
        later(HINT_PEEK_MS, () => setByte('shiver'));
      }
    },
    [later, showPop],
  );

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/escape', { cache: 'no-store' });
      const j = (await res.json().catch(() => null)) as (Payload & { error?: { message: string } }) | null;
      if (!res.ok) return setFatal(j?.error?.message ?? 'Could not reach the lab.');
      setFatal(null);
      setPlayerName(j?.playerName ?? '');
      setMe(j?.me ?? '');
      setView(j?.view ?? null);
    } catch {
      // keep the last view; the next poll retries
    } finally {
      setLoaded(true);
    }
  }, [setView]);

  // poll while visible (the server owns the timers)
  useEffect(() => {
    void load();
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, POLL_MS);
    return () => clearInterval(id);
  }, [load]);

  // local clock for countdowns
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(id);
  }, []);

  const serverNow = now + offset.current;
  const secondsLeft = view ? (view.status === 'active' ? Math.max(0, Math.ceil((view.totalEndsAt - serverNow) / 1000)) : view.secondsLeft) : 0;
  const roomLeft = view ? Math.max(0, Math.ceil((view.roomEndsAt - serverNow) / 1000)) : 0;

  // sound: remember the viewer's choice; tick through the final minute
  useEffect(() => setSoundOn(loadSoundPref()), []);
  const lastTick = useRef(-1);
  useEffect(() => {
    if (view?.status === 'active' && secondsLeft > 0 && secondsLeft <= 60 && secondsLeft !== lastTick.current) {
      lastTick.current = secondsLeft;
      playSfx('tick');
    }
  }, [secondsLeft, view?.status]);

  // when a deadline passes locally, ask the server to settle right away instead of waiting for the next poll
  const firedFor = useRef<string>('');
  useEffect(() => {
    if (!view || view.status !== 'active') return;
    const key = `${view.question}:${view.roomEndsAt}:${view.totalEndsAt}`;
    if ((roomLeft === 0 || secondsLeft === 0) && firedFor.current !== key) {
      firedFor.current = key;
      void load();
    }
  }, [roomLeft, secondsLeft, view, load]);

  async function begin() {
    const q = new URLSearchParams(window.location.search);
    const n = (k: string) => (q.get(k) ? Number(q.get(k)) : undefined);
    try {
      const j = await post({ action: 'start', total: n('total'), room: n('room') });
      setView(j.view);
      later(50, () => inputRef.current?.focus());
    } catch (e) {
      setMessage((e as Error).message);
    }
  }

  async function submit(answer: string) {
    setPending(true);
    setMessage(null);
    try {
      const j = (await post({ action: 'answer', answer })) as AnswerResult;
      if (j.result === 'error' || j.result === 'busy' || j.result === 'duplicate') setMessage(j.message);
      setView(j.view);
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setPending(false);
      inputRef.current?.focus();
    }
  }

  async function askByte() {
    setMessage(null);
    try {
      const j = await post({ action: 'hint' });
      setView(j.view);
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      inputRef.current?.focus();
    }
  }

  async function reset() {
    await post({ action: 'reset' }).catch(() => null);
    prev.current = null;
    setViewState(null);
  }

  if (fatal) return <p className="rounded-xl border border-line p-6 text-muted">{fatal}</p>;
  if (!loaded) return <p className="p-6 text-muted">The lab doors creak…</p>;

  const frame = (children: React.ReactNode) => (
    <div className="overflow-hidden rounded-2xl border-4" style={{ borderColor: NIGHT.ink, background: '#120b20', color: NIGHT.cream }}>
      {children}
    </div>
  );

  if (!view) {
    return frame(
      <div className="relative">
        <div className="relative aspect-video max-h-[55vh] w-full overflow-hidden">
          <LobbyScene className="absolute inset-0 h-full w-full" />
          <div className="lab-float absolute left-1/2 top-[10%] w-[26%] -translate-x-1/2 [&>svg]:h-auto [&>svg]:w-full">
            <Phantom mood="idle" size={200} />
          </div>
        </div>
        <div className="space-y-4 p-6 text-center">
          <p className="mx-auto max-w-xl text-lg">
            Midnight. An abandoned AI lab on a hill. The doors slam shut behind you. A voice crackles: <i>“I am PHANTOM. Answer my questions… or stay here forever.”</i>
          </p>
          <p className="text-sm opacity-70">8 rooms · 15:00 on the clock · wrong answers cost 15 s · Byte has hints (they cost time)</p>
          <button onClick={begin} className={`${spooky.className} rounded-xl border-4 px-8 py-3 text-2xl`} style={{ background: NIGHT.lime, borderColor: NIGHT.ink, color: NIGHT.ink }}>
            Enter the lab
          </button>
          {message && <p style={{ color: '#ffb4a8' }}>{message}</p>}
        </div>
      </div>,
    );
  }

  if (view.status !== 'active' && !transition) {
    if (ending === 'unmask') return frame(<UnmaskSequence keys={view.keys} onDone={() => setEnding('none')} />);
    return frame(
      <>
        {view.keys && (
          <div className="flex flex-wrap items-center justify-between gap-3 px-6 pt-6">
            <span className="text-sm opacity-80">AI Adventure keys</span>
            <KeyRing keys={view.keys} size={36} />
            {view.status === 'escaped' && (
              <button onClick={() => setEnding('unmask')} className="rounded-lg border-2 px-3 py-1 text-sm" style={{ borderColor: NIGHT.tealLight }}>
                Replay the unmasking
              </button>
            )}
          </div>
        )}
        <Results view={view} onReset={process.env.NODE_ENV === 'development' ? reset : undefined} />
      </>,
    );
  }

  return frame(
    <>
      <EscapeTopBar
        view={view}
        seconds={secondsLeft}
        playerName={playerName}
        pop={pop}
        extra={
          <button
            type="button"
            onClick={() => {
              setSound(!soundOn);
              setSoundOn(!soundOn);
            }}
            aria-pressed={soundOn}
            aria-label={soundOn ? 'Mute sound' : 'Turn sound on'}
            className="rounded-md border px-2 py-0.5 text-sm"
            style={{ borderColor: NIGHT.purpleLight }}
          >
            {soundOn ? '🔊' : '🔇'}
          </button>
        }
      />
      <div className="relative">
        <div className="relative mx-auto aspect-video max-h-[58vh] w-full overflow-hidden">
          {/* camera push into each new room */}
          <motion.div key={view.room} className="absolute inset-0" initial={{ scale: 1.08, opacity: 0.3 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.5, ease: 'easeOut' }}>
            <RoomScene room={view.room} className="absolute inset-0 h-full w-full" />
          </motion.div>
          <AnimatePresence>
            {flash > 0 && (
              <motion.div
                key={flash}
                className="pointer-events-none absolute inset-0"
                style={{ background: NIGHT.lime }}
                initial={{ opacity: 0.35 }}
                animate={{ opacity: 0 }}
                transition={{ duration: 0.4 }}
              />
            )}
          </AnimatePresence>
          <div className="absolute left-1/2 top-[5%] w-[34%] -translate-x-1/2 sm:w-[24%]">
            <div className="relative aspect-square">
              <RoomTimerRing fraction={roomLeft / view.roomSec} seconds={roomLeft} />
              <div className="lab-float absolute inset-[9%] grid place-items-center [&>svg]:h-auto [&>svg]:w-full">
                <Phantom mood={phantom} size={200} />
              </div>
            </div>
            <AnimatePresence>
              {tooSlow && (
                <motion.p
                  className={`${spooky.className} absolute left-1/2 top-full -translate-x-1/2 whitespace-nowrap text-2xl sm:text-3xl`}
                  style={{ color: '#ff5a4a' }}
                  initial={{ opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0 }}
                >
                  Too slow!
                </motion.p>
              )}
            </AnimatePresence>
          </div>
          <div className="absolute bottom-[10%] left-[2%] w-[18%] max-w-[150px] sm:bottom-[7%]">
            <ByteCorner mood={byte} whisper={view.hints.at(-1) ?? null} />
          </div>
        </div>
        <div className="px-3 pb-4 sm:px-6">
          <QuestionBubble text={view.question} hints={view.hints} />
        </div>
        <AnimatePresence>{transition && <DoorTransition key="door" lesson={transition.lesson} nextRoom={transition.nextRoom} />}</AnimatePresence>
      </div>
      <AnswerPanel view={view} me={me} pending={pending} message={message} onSubmit={submit} onHint={askByte} inputRef={inputRef} />
    </>,
  );
}
