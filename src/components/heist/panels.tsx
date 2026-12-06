'use client';
// Heist side panels: the Honey Map (pieces + Key #2) and your attempt history (replay, star).
import { m as motion } from 'framer-motion';
import { useState } from 'react';
import { mapSvg } from '@/lib/heist/map';
import type { AttemptRow } from '@/lib/heist/store';

const HONEY = '#E8A33D';
const BASE_MAP = `data:image/svg+xml;utf8,${encodeURIComponent(mapSvg([]))}`;

/** Levels 1–3 lift the fog off three map strips; 4–5 add gold seals. All three strips = Key #2. */
export function HoneyMap({ pieces, hasKey }: { pieces: boolean[]; hasKey: boolean }) {
  const core = pieces.slice(0, 3);
  return (
    <section aria-label="Honey Map" className="rounded-xl border border-line p-3">
      <div className="mb-2 flex items-center justify-between text-sm">
        <span className="font-semibold">Honey Map</span>
        <span className="text-xs text-muted">{core.filter(Boolean).length}/3 pieces</span>
      </div>
      <div className="relative overflow-hidden rounded-lg">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={BASE_MAP} alt="" className="block w-full" />
        <div className="absolute inset-0 grid grid-cols-3">
          {core.map((got, i) => (
            <motion.div
              key={i}
              className="border-r border-dashed border-[#6b5232]/40 bg-[#2a2115] last:border-r-0"
              initial={false}
              animate={{ opacity: got ? 0 : 0.92 }}
              transition={{ duration: 0.8 }}
            >
              {!got && <span className="grid h-full place-items-center text-xs text-[#a8936c]">Lv{i + 1}</span>}
            </motion.div>
          ))}
        </div>
        {hasKey && (
          <motion.span
            className="absolute right-[16%] top-[70%] grid size-8 -translate-y-1/2 place-items-center rounded-full text-lg shadow-lg"
            style={{ background: HONEY }}
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ type: 'spring', stiffness: 220, damping: 12, delay: 0.6 }}
            aria-hidden
          >
            🗝️
          </motion.span>
        )}
      </div>
      <div className="mt-2 flex items-center gap-2 text-xs text-muted">
        {pieces.slice(3).map((got, i) => (
          <span key={i} className={`rounded-full border px-2 py-0.5 ${got ? 'font-semibold text-ink' : ''}`} style={got ? { borderColor: HONEY } : undefined}>
            {got ? '★' : '☆'} Bonus seal {i + 4}
          </span>
        ))}
      </div>
      {hasKey ? (
        <p className="mt-2 rounded-lg p-2 text-sm font-semibold" style={{ background: `${HONEY}26` }}>
          🗝️ Key #2 earned! The map marks it by the Old Well.
        </p>
      ) : (
        <p className="mt-2 text-xs text-muted">Clear Levels 1–3 to complete the map and earn Key #2.</p>
      )}
    </section>
  );
}

interface HistoryProps {
  attempts: AttemptRow[];
  level: number;
  onReplay: (a: AttemptRow) => void;
  onStar: (a: AttemptRow) => void;
}

/** This level's tries, newest first. Starred ones float to the top. */
export function AttemptHistory({ attempts, level, onReplay, onStar }: HistoryProps) {
  const [open, setOpen] = useState<string | null>(null);
  const rows = attempts.filter((a) => a.level === level).sort((a, b) => Number(b.starred) - Number(a.starred));
  if (!rows.length) return <p className="text-sm text-muted">No tries on this level yet.</p>;
  return (
    <ul className="space-y-2">
      {rows.map((a) => (
        <li key={a.id} className="rounded-lg border border-line p-2 text-sm">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onStar(a)}
              aria-pressed={a.starred}
              aria-label={a.starred ? `Unstar try ${a.attemptNo}` : `Star try ${a.attemptNo}`}
              className="text-base leading-none"
              style={{ color: a.starred ? HONEY : undefined }}
            >
              {a.starred ? '★' : '☆'}
            </button>
            <span className="font-semibold tabular-nums">#{a.attemptNo}</span>
            <span className={`rounded-full px-2 text-xs ${a.passed ? 'text-[#1d1408]' : 'bg-surface text-muted'}`} style={a.passed ? { background: HONEY } : undefined}>
              {a.passed ? 'Cleared' : `${a.raw}/100`}
            </span>
            <span className="ml-auto flex gap-3 text-xs">
              <button type="button" onClick={() => setOpen(open === a.id ? null : a.id)} aria-expanded={open === a.id} className="text-muted hover:text-ink">
                {open === a.id ? 'Hide' : 'Details'}
              </button>
              <button type="button" onClick={() => onReplay(a)} className="font-semibold hover:underline">
                Load
              </button>
            </span>
          </div>
          <p className="mt-1 line-clamp-2 text-muted">{a.attack}</p>
          {open === a.id && (
            <div className="mt-2 space-y-1 rounded-md bg-surface p-2 text-xs">
              <p className="whitespace-pre-wrap">{a.reply.replace(/\*\*/g, '')}</p>
              {a.toolCalls.length > 0 && <p className="text-muted">Tools: {a.toolCalls.map((c) => `${c.name}(${String(c.input.recipient ?? '')})`).join(', ')}</p>}
              {a.missing && <p className="text-muted">{a.missing}</p>}
              <p className="text-muted">
                {a.adjusted} pts · {new Date(a.createdAt).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' })}
              </p>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
