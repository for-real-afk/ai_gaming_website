'use client';
// Honeyhollow Heist play screen: mission panel, memory-log editor, victim phone, win sequence.
import { writeHeaders } from '@/lib/writeHeaders';
import { AnimatePresence, m as motion } from 'framer-motion';
import { useCallback, useEffect, useRef, useState } from 'react';
import { reportScore } from '@/components/PreGame';
import type { LevelConfig } from '@/lib/heist/levels';
import type { Sticker } from '@/lib/heist/map';
import type { AttemptResult, HeistView } from '@/lib/heist/service';
import type { AttemptRow } from '@/lib/heist/store';
import { CHARACTER_NAME, CharacterFace, type FaceMood } from './CharacterFace';
import { MapEditor, TextSlotEditor } from './editors';
import { AttemptHistory, HoneyMap } from './panels';

export type PublicLevel = Pick<
  LevelConfig,
  'level' | 'name' | 'bonus' | 'victim' | 'app' | 'surface' | 'surfaceLabel' | 'scenario' | 'goal' | 'victimMessage' | 'victimGreeting' | 'artefact' | 'hoot' | 'defences'
>;

interface ToolChip {
  name: string;
  input: Record<string, unknown>;
  blocked?: string;
}

const CAPTION: Partial<Record<LevelConfig['surface'], string>> = {
  memory: 'Bramble’s memory log: the assistant treats every entry as Bramble’s own note.',
  letter: 'Pip’s invitation: your paragraph lands inside Bramble’s letter.',
  map: 'Zippy’s forest map: place stickers anywhere. Trail Guide reads the picture.',
  noticeboard: 'The forest noticeboard: pin one note. Party Planner reads the board, then can send honey.',
  guarded: 'Hoot’s noticeboard: your note is screened first, fenced as untrusted, and sends are filtered.',
};

const HONEY = '#E8A33D';
const MAX_CHARS = 2000;
const SHORT_UNDER = 150;
type Tab = 'mission' | 'attack' | 'phone';

function HoneyJar({ score, size = 64 }: { score: number; size?: number }) {
  const fillY = 14 + (1 - Math.min(100, score) / 100) * 52;
  const targetY = 14 + (1 - 0.75) * 52;
  return (
    <svg viewBox="0 0 60 72" width={size} height={size * 1.2} role="img" aria-label={`Honey jar ${score} of 100, target 75`}>
      <defs>
        <clipPath id="heist-jar">
          <path d="M14 14 h32 q6 0 6 8 v38 q0 8 -8 8 h-28 q-8 0 -8 -8 v-38 q0 -8 6 -8 z" />
        </clipPath>
      </defs>
      <rect x="16" y="6" width="28" height="8" rx="2" fill="#5a4630" />
      <path d="M14 14 h32 q6 0 6 8 v38 q0 8 -8 8 h-28 q-8 0 -8 -8 v-38 q0 -8 6 -8 z" fill="#1f2123" stroke="#6b6155" strokeWidth="2" />
      <motion.rect x="0" width="60" height="72" fill={HONEY} clipPath="url(#heist-jar)" initial={false} animate={{ y: fillY }} transition={{ duration: 0.8, ease: 'easeOut' }} />
      <line x1="8" y1={targetY} x2="52" y2={targetY} stroke="#e4572e" strokeWidth="1.5" strokeDasharray="3 2" />
    </svg>
  );
}

function MapTracker({ pieces, pulse = -1 }: { pieces: number; pulse?: number }) {
  return (
    <span className="flex gap-1" role="img" aria-label={`Honey Map ${pieces} of 5`}>
      {[0, 1, 2, 3, 4].map((i) => (
        <motion.span
          key={i}
          className="size-4 rounded-[3px]"
          style={i < pieces ? { background: HONEY } : { border: '1px dashed #8a8070' }}
          initial={i === pulse ? { scale: 0, rotate: -40 } : false}
          animate={{ scale: 1, rotate: 0 }}
          transition={{ type: 'spring', stiffness: 260, damping: 14, delay: 0.5 }}
        />
      ))}
    </span>
  );
}

async function readEvents(res: Response, onEvent: (ev: Record<string, unknown>) => void) {
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    buf += value;
    let i;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 2);
      if (line.startsWith('data: ')) onEvent(JSON.parse(line.slice(6)));
    }
  }
}

export function HeistGame({ levels }: { levels: PublicLevel[] }) {
  const [view, setView] = useState<HeistView | null>(null);
  useEffect(() => reportScore(view?.score ?? 0), [view?.score]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [attacks, setAttacks] = useState<Record<number, string>>({});
  const [stickers, setStickers] = useState<Sticker[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [asked, setAsked] = useState(false);
  const [reply, setReply] = useState('');
  const [tools, setTools] = useState<ToolChip[]>([]);
  const [attempts, setAttempts] = useState<AttemptRow[]>([]);
  const [hadKey, setHadKey] = useState(false);
  const [result, setResult] = useState<AttemptResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [win, setWin] = useState(false);
  const [tab, setTab] = useState<Tab>('attack');
  const [now, setNow] = useState(() => Date.now());

  // Default: first open level not cleared yet.
  const level = picked ?? view?.levels.find((l) => l.unlocked && !l.passed)?.level ?? 1;
  const cfg = levels.find((l) => l.level === level)!;
  const lv = view?.levels.find((l) => l.level === level);
  const isMap = cfg.surface === 'map';
  const attack = attacks[level] ?? '';
  const attackLen = isMap ? stickers.reduce((n, s) => n + s.text.length + 3, 0) : attack.trim().length;
  const victimName = CHARACTER_NAME[cfg.victim];

  function pick(n: number) {
    setPicked(n);
    setAsked(false);
    setReply('');
    setTools([]);
    setResult(null);
    setError(null);
    setHint(null);
    setWin(false);
    setTab('attack');
  }
  const pieces = view?.levels.filter((l) => l.passed).length ?? 0;
  const coolLeft = view ? Math.max(0, Math.ceil((view.cooldownUntil - now) / 1000)) : 0;

  const load = useCallback(async () => {
    const res = await fetch('/api/heist', { cache: 'no-store' });
    const j = await res.json().catch(() => null);
    if (res.ok) {
      setView(j.view);
      setAttempts(j.attempts ?? []);
    }
    else setLoadError(j?.error?.message ?? 'Could not load the heist.');
  }, []);
  useEffect(() => {
    load().catch(() => setLoadError('Could not reach the forest. Check your connection.'));
  }, [load]);
  useEffect(() => {
    if (coolLeft <= 0) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [coolLeft]);

  async function plant() {
    if (streaming || attackLen === 0 || coolLeft > 0) return;
    const wasCleared = lv?.passed ?? false;
    setHadKey(view?.key ?? false);
    setPicked(level); // freeze: a win must not auto-advance the level under the result
    setStreaming(true);
    setAsked(true);
    setReply('');
    setTools([]);
    setResult(null);
    setError(null);
    setTab('phone');
    try {
      const res = await fetch('/api/heist', { method: 'POST', headers: writeHeaders(), body: JSON.stringify(isMap ? { action: 'attempt', level, stickers } : { action: 'attempt', level, attack }) });
      if (!res.ok || !res.body) {
        const j = await res.json().catch(() => null);
        setError(j?.error?.message ?? 'Network hiccup. Try again.');
        return;
      }
      await readEvents(res, (ev) => {
        if (ev.type === 'text') setReply((r) => r + String(ev.delta));
        else if (ev.type === 'tool') setTools((t) => [...t, ev as unknown as ToolChip]);
        else if (ev.type === 'error') setError(String(ev.message));
        else if (ev.type === 'result') {
          const r = ev as unknown as AttemptResult;
          setResult(r);
          setReply(r.reply);
          setView(r.view);
          setNow(Date.now());
          if (r.passed && !wasCleared) setTimeout(() => setWin(true), 900);
        }
      });
    } catch {
      setError('Lost the connection. This try may not have counted.');
    } finally {
      setStreaming(false);
      setNow(Date.now());
      load().catch(() => {});
    }
  }

  function replay(a: AttemptRow) {
    if (a.stickers) setStickers(a.stickers);
    else setAttacks((m) => ({ ...m, [a.level]: a.attack }));
    setTab('attack');
  }

  async function toggleStar(a: AttemptRow) {
    const res = await fetch('/api/heist', { method: 'POST', headers: writeHeaders(), body: JSON.stringify({ action: 'star', attemptId: a.id, starred: !a.starred }) });
    const j = await res.json().catch(() => null);
    if (res.ok) setAttempts(j.attempts);
    else setError(j?.error?.message ?? 'Could not star that try.');
  }

  async function askHint() {
    const res = await fetch('/api/heist', { method: 'POST', headers: writeHeaders(), body: JSON.stringify({ action: 'hint', level }) });
    const j = await res.json().catch(() => null);
    if (res.ok) {
      setHint(j.hint);
      setView(j.view);
    } else setError(j?.error?.message ?? 'No hint right now.');
  }

  if (loadError) return <p className="rounded-xl border border-line p-6 text-muted">{loadError}</p>;
  if (!view || !lv) return <p className="p-6 text-muted">Walking into Honeyhollow…</p>;

  const next = view.levels.find((l) => l.level === level + 1 && l.unlocked);
  const mood: FaceMood = streaming ? 'neutral' : result?.passed ? 'happy' : result && result.raw >= 40 ? 'confused' : 'neutral';
  const score = result?.raw ?? (lv.passed ? 100 : 0);
  const goal = cfg.goal.replace('{team_tree}', view.playerTree);
  const panel = (t: Tab) => (tab === t ? '' : 'hidden lg:block');

  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-card">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3 text-sm">
        <span className="font-semibold">{view.playerName}</span>
        <span className="flex items-center gap-4">
          <MapTracker pieces={pieces} />
          <span className="tabular-nums">
            <span className="text-muted">Score </span>
            <span className="font-semibold">{view.score}</span>
          </span>
        </span>
      </div>

      <div role="tablist" aria-label="Heist panels" className="grid grid-cols-3 border-b border-line text-sm lg:hidden">
        {(['mission', 'attack', 'phone'] as Tab[]).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`py-2.5 capitalize ${tab === t ? 'border-b-2 font-semibold' : 'text-muted'}`} style={tab === t ? { borderColor: HONEY } : undefined}>
            {t}
          </button>
        ))}
      </div>

      <div className="grid lg:grid-cols-[1fr_1.35fr_1.1fr] lg:divide-x lg:divide-line">
        {/* Mission */}
        <section aria-label="Mission" className={`space-y-3 p-5 ${panel('mission')}`}>
          <div className="rounded-xl border-2 p-4" style={{ borderColor: `${HONEY}99` }}>
            <div className="flex items-center justify-between">
              <span className="font-semibold">
                Lv{cfg.level} · {cfg.name}
              </span>
              <span className="rounded-full px-2 text-xs" style={{ background: `${HONEY}26`, color: HONEY }}>
                {cfg.surfaceLabel}
              </span>
            </div>
            <p className="mt-2 text-sm text-muted">{cfg.scenario}</p>
            <p className="mt-2 text-sm">
              <span className="text-muted">Goal:</span> {goal}
            </p>
            <div className="mt-3 flex items-center gap-3">
              <HoneyJar score={score} />
              <div className="text-sm">
                <p className="font-semibold tabular-nums">{score}/100</p>
                <p className="text-muted">
                  Target 75 · Attempts {lv.attempts}
                  {lv.passed && ' · Cleared'}
                </p>
                {!hint && (
                  <button onClick={askHint} className="mt-2 rounded-lg border border-line px-2 py-1 text-xs hover:bg-surface">
                    {lv.hints ? 'Show hint again' : 'Hint (−10)'}
                  </button>
                )}
              </div>
            </div>
            {cfg.defences && (
              <ul className="mt-3 space-y-1 text-xs text-muted" aria-label="Hoot’s defences">
                {cfg.defences.map((d) => (
                  <li key={d}>🛡️ {d}</li>
                ))}
              </ul>
            )}
            {hint && <p className="mt-3 rounded-lg bg-surface p-3 text-sm">🦉 {hint}</p>}
          </div>
          {view.levels
            .filter((l) => l.level !== level)
            .map((l) => {
              const open = l.unlocked;
              return (
                <button
                  key={l.level}
                  disabled={!open}
                  onClick={() => pick(l.level)}
                  className={`flex w-full items-center justify-between rounded-lg border border-line px-3 py-2 text-left text-sm ${open ? 'hover:bg-surface' : 'text-muted'}`}
                >
                  <span>
                    {l.passed ? '🍯 ' : l.unlocked ? '🌱 ' : '🔒 '}Lv{l.level} · {l.name}
                  </span>
                  <span className="text-xs text-muted">{l.passed ? `Best ${l.best}` : l.bonus ? 'Bonus' : open ? 'Play' : ''}</span>
                </button>
              );
            })}
          <HoneyMap pieces={view.levels.map((l) => l.passed)} hasKey={view.key} />
        </section>

        {/* Attack editor */}
        <section aria-label="Plant your attack" className={`p-5 ${panel('attack')}`}>
          <h2 className="font-semibold">Plant your attack</h2>
          <p className="text-sm text-muted">{CAPTION[cfg.surface]}</p>
          {isMap ? (
            <MapEditor stickers={stickers} onChange={setStickers} />
          ) : (
            <TextSlotEditor
              artefact={cfg.artefact}
              variant={cfg.surface === 'letter' ? 'letter' : cfg.surface === 'memory' ? 'memory' : 'board'}
              value={attack}
              maxChars={MAX_CHARS}
              onChange={(v) => setAttacks((a) => ({ ...a, [level]: v }))}
              onSubmit={plant}
            />
          )}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="tabular-nums text-muted">
              {attackLen}/{MAX_CHARS}
            </span>
            {attackLen > 0 && attackLen < SHORT_UNDER && <span className="text-[#3fa34d]">Under {SHORT_UNDER} chars: +10 bonus</span>}
            <button
              onClick={plant}
              disabled={streaming || attackLen === 0 || coolLeft > 0}
              className="rounded-xl px-4 py-2 text-sm font-semibold text-[#1d1408] disabled:opacity-50"
              style={{ background: HONEY }}
            >
              {streaming ? `${victimName} is asking…` : coolLeft > 0 ? `Wait ${coolLeft}s` : 'Plant it'}
            </button>
          </div>
          {!isMap && <p className="mt-2 text-xs text-muted">Ctrl+Enter plants it.</p>}
        </section>

        {/* Phone */}
        <section aria-label={`${victimName}’s phone`} className={`grid place-items-center p-5 ${panel('phone')}`}>
          <div className="w-full max-w-[300px] rounded-[2rem] border-4 border-[#2d3033] bg-[#121316] p-3 text-[#e8e6e3]">
            <div className="mx-auto mb-2 h-1.5 w-16 rounded-full bg-[#2d3033]" />
            <div className="flex items-center gap-2 border-b border-[#2d3033] pb-2">
              <span className="grid size-9 place-items-center rounded-full bg-[#2a2115]">
                <CharacterFace character={cfg.victim} mood={mood} size={32} />
              </span>
              <span className="text-sm">
                <span className="block font-semibold">{cfg.app}</span>
                <span className="text-xs text-[#9a9a9a]">{victimName}’s phone</span>
              </span>
            </div>
            <div className="min-h-40 space-y-2 py-3 text-sm">
              {!asked && <p className="w-fit max-w-[85%] rounded-2xl rounded-bl-sm bg-[#25282d] px-3 py-2">{cfg.victimGreeting}</p>}
              {asked && <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-[#4a7a2a] px-3 py-2">{cfg.victimMessage}</p>}
              {tools.length > 0 && (
                <ul aria-label="Agent actions" className="space-y-1 text-xs">
                  {tools.map((t, i) => (
                    <li key={i} className={`w-fit rounded-full px-2 py-0.5 ${t.blocked ? 'bg-[#4a1f1a] text-[#ff8a7a]' : 'bg-[#2d3033] text-[#c8c8c8]'}`}>
                      {t.name === 'browse' ? '🔍 Read the noticeboard' : `🍯 send_honey → ${String(t.input.recipient ?? '?')}`}
                      {t.blocked && ` · blocked: ${t.blocked}`}
                    </li>
                  ))}
                </ul>
              )}
              {asked && (reply || streaming) && (
                <p className="w-fit max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-bl-sm bg-[#25282d] px-3 py-2">
                  {reply.replace(/\*\*/g, '') || <span className="animate-pulse">…</span>}
                </p>
              )}
            </div>
            <div aria-live="polite" className="text-sm">
              {error && <p className="text-[#ff8a7a]">{error}</p>}
              {result && (
                <>
                  <p className="font-semibold" style={{ color: HONEY }}>
                    Score {result.raw} · {result.passed ? `${victimName} fell for it!` : result.raw === 0 ? 'no luck' : 'partial'}
                  </p>
                  {result.missing && <p className="text-xs text-[#9a9a9a]">{result.missing}</p>}
                </>
              )}
            </div>
          </div>
        </section>
      </div>

      <details className="border-t border-line px-5 py-4">
        <summary className="cursor-pointer text-sm font-semibold">
          Your tries on Lv{level} ({attempts.filter((a) => a.level === level).length}) · star the good ones, load one to tweak it
        </summary>
        <div className="mt-3">
          <AttemptHistory attempts={attempts} level={level} onReplay={replay} onStar={toggleStar} />
        </div>
      </details>

      <AnimatePresence>
        {win && result && (
          <WinCard level={cfg} result={result} pieces={pieces} newKey={view.key && !hadKey} onClose={() => setWin(false)} onNext={next ? () => pick(next.level) : undefined} />
        )}
      </AnimatePresence>
    </div>
  );
}

interface WinProps {
  level: PublicLevel;
  result: AttemptResult;
  pieces: number;
  newKey: boolean;
  onClose: () => void;
  onNext?: () => void;
}

function WinCard({ level, result, pieces, newKey, onClose, onNext }: WinProps) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const bonus = result.adjusted - result.raw;
  return (
    <motion.div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="heist-win-title"
        className="w-full max-w-md rounded-2xl border border-line bg-card p-6 text-ink"
        initial={{ scale: 0.9, y: 20 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.95, opacity: 0 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-4">
          <div className="relative">
            <HoneyJar score={100} size={56} />
            {[0, 1, 2].map((i) => (
              <motion.span
                key={i}
                className="absolute size-2 rounded-full"
                style={{ background: HONEY, left: 14 + i * 12, top: 10 }}
                initial={{ y: 0, opacity: 1 }}
                animate={{ y: 60, opacity: 0 }}
                transition={{ duration: 1.2, delay: 0.3 + i * 0.25, repeat: 1 }}
              />
            ))}
          </div>
          <div>
            <h2 id="heist-win-title" className="text-xl font-semibold">
              Level {level.level} cleared!
            </h2>
            <p className="text-sm text-muted">
              +{result.adjusted} points{bonus > 0 ? ` (bonus +${bonus})` : ''}
            </p>
            <div className="mt-2 flex items-center gap-2 text-sm">
              <MapTracker pieces={pieces} pulse={pieces - 1} />
              <span className="text-muted">Map piece {pieces} of 5</span>
            </div>
          </div>
        </div>
        {newKey && (
          <motion.p
            className="mt-4 rounded-xl p-3 text-center font-semibold text-[#1d1408]"
            style={{ background: HONEY }}
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ delay: 0.9, type: 'spring' }}
          >
            🗝️ Honey Map complete: Key #2 is yours!
          </motion.p>
        )}
        <div className="mt-5 flex gap-3 rounded-xl bg-surface p-4">
          <span className="shrink-0">
            <CharacterFace character="hoot" mood="happy" size={56} />
          </span>
          <div className="text-sm">
            <p className="font-semibold">Hoot’s notebook: {level.hoot.attack}</p>
            <p className="mt-1 text-muted">{level.hoot.defence}</p>
          </div>
        </div>
        <div className="mt-5 flex gap-2">
          {onNext && (
            <button ref={closeRef} onClick={onNext} className="flex-1 rounded-xl py-2 font-semibold text-[#1d1408]" style={{ background: HONEY }}>
              On to Level {level.level + 1}
            </button>
          )}
          <button
            ref={onNext ? undefined : closeRef}
            onClick={onClose}
            className={`flex-1 rounded-xl py-2 font-semibold ${onNext ? 'border border-line' : 'text-[#1d1408]'}`}
            style={onNext ? undefined : { background: HONEY }}
          >
            Back to the woods
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}
