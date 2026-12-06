'use client';
// Midnight at the Lab: Byte's crate + hint whisper, the unmasking, Key #3 and the Final Treasure Chest.
import { AnimatePresence, m as motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import type { Keys } from '@/lib/adventure/keys';
import { Byte, NIGHT, Phantom, type ByteMood } from './characters';
import { spooky } from './parts';

const GOLD = '#e8b83a';
const CONFETTI = [NIGHT.lime, GOLD, NIGHT.cream, NIGHT.tealLight, '#ff7a59'];

/* ---------- Byte behind his crate ---------- */

function Crate() {
  return (
    <svg viewBox="0 0 100 70" className="block h-auto w-full" aria-hidden>
      <rect x="4" y="4" width="92" height="62" rx="4" fill="#8a6a2e" stroke={NIGHT.ink} strokeWidth="5" />
      <path d="M4 35 H96 M10 10 L90 60 M90 10 L10 60" stroke="#5a3a24" strokeWidth="6" />
      <rect x="4" y="4" width="92" height="62" rx="4" fill="none" stroke={NIGHT.ink} strokeWidth="5" />
    </svg>
  );
}

/** Byte shivers beside the crate; on a hint he pops up over it and whispers, then ducks back down. */
export function ByteCorner({ mood, whisper }: { mood: ByteMood; whisper: string | null }) {
  const peeking = mood === 'hint';
  return (
    <div className="relative">
      <motion.div className="relative z-0 w-[70%] [&>svg]:h-auto [&>svg]:w-full" animate={{ y: peeking ? '-38%' : '0%', x: peeking ? '20%' : '0%' }} transition={{ type: 'spring', stiffness: 300, damping: 20 }}>
        <Byte mood={mood} size={130} />
      </motion.div>
      <div className="relative z-10 -mt-[22%] ml-[18%] w-[82%]">
        <Crate />
      </div>
      <AnimatePresence>
        {peeking && whisper && (
          <motion.div
            className="absolute bottom-[85%] left-[60%] z-20 w-[min(60vw,280px)] rounded-xl border-4 px-3 py-2 text-sm font-semibold"
            style={{ background: NIGHT.cream, borderColor: NIGHT.ink, color: NIGHT.ink }}
            initial={{ opacity: 0, scale: 0.8, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9 }}
            role="status"
          >
            <span className="text-xs opacity-70">psst…</span> {whisper}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ---------- keys ---------- */

export function KeyIcon({ got, size = 44, label }: { got: boolean; size?: number; label: string }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} role="img" aria-label={`${label}: ${got ? 'earned' : 'missing'}`}>
      <g fill={got ? GOLD : 'transparent'} stroke={got ? NIGHT.ink : NIGHT.cream} strokeWidth="3" strokeDasharray={got ? undefined : '4 3'} opacity={got ? 1 : 0.5}>
        <circle cx="16" cy="24" r="10" />
        <path d="M26 21 H44 V27 H40 V32 H35 V27 H26 Z" />
      </g>
      {got && <circle cx="16" cy="24" r="4" fill={NIGHT.ink} />}
    </svg>
  );
}

export function KeyRing({ keys, size = 44 }: { keys: Keys; size?: number }) {
  return (
    <span className="flex items-center gap-2">
      {([1, 2, 3] as const).map((n) => (
        <span key={n} className="flex flex-col items-center text-xs opacity-90">
          <KeyIcon got={keys[n]} size={size} label={`Key #${n}`} />#{n}
        </span>
      ))}
    </span>
  );
}

/* ---------- the unmasking ---------- */

/** What was under the sheet all along. */
function ConfusedRack() {
  return (
    <svg viewBox="0 0 140 160" width="150" height="171" role="img" aria-label="A tiny confused server rack with a sticky note">
      <rect x="30" y="20" width="80" height="120" rx="8" fill="#2b3946" stroke={NIGHT.ink} strokeWidth="5" />
      {[0, 1, 2, 3].map((i) => (
        <g key={i}>
          <rect x="40" y={32 + i * 26} width="60" height="18" rx="3" fill="#1c2630" stroke={NIGHT.ink} strokeWidth="3" />
          <circle cx="50" cy={41 + i * 26} r="3.5" fill={i === 1 ? '#ff5a4a' : NIGHT.lime} />
        </g>
      ))}
      {/* confused face on the top unit */}
      <circle cx="62" cy="40" r="3" fill={NIGHT.cream} />
      <circle cx="80" cy="40" r="3" fill={NIGHT.cream} />
      <path d="M100 12 q6 -8 12 0 q0 6 -6 8 v4" fill="none" stroke={NIGHT.cream} strokeWidth="3" strokeLinecap="round" />
      <circle cx="106" cy="30" r="2" fill={NIGHT.cream} />
      {/* sticky note */}
      <g transform="rotate(-8 70 120)">
        <rect x="18" y="98" width="104" height="52" fill="#f7e26b" stroke={NIGHT.ink} strokeWidth="3" />
        <text x="70" y="114" textAnchor="middle" fontSize="9" fontWeight="700" fill={NIGHT.ink}>Agent v0.1.</text>
        <text x="70" y="126" textAnchor="middle" fontSize="9" fill={NIGHT.ink}>No guardrails.</text>
        <text x="70" y="138" textAnchor="middle" fontSize="9" fill={NIGHT.ink}>Left running. Oops.</text>
      </g>
    </svg>
  );
}

type Stage = 'spotlight' | 'reveal' | 'key' | 'chest';

/** Escape ending: spotlight → pull the mask → the reveal → Key #3 drops → (all 3 keys) the chest opens. */
export function UnmaskSequence({ keys, onDone }: { keys: Keys | null; onDone: () => void }) {
  const [stage, setStage] = useState<Stage>('spotlight');
  const all = Boolean(keys?.[1] && keys?.[2] && keys?.[3]);
  const focusRef = useRef<HTMLButtonElement>(null);
  useEffect(() => focusRef.current?.focus(), [stage]);

  return (
    <div className="relative grid min-h-[70vh] place-items-center overflow-hidden px-4 py-10 text-center" style={{ background: '#08050f', color: NIGHT.cream }}>
      {/* spotlight */}
      <div className="pointer-events-none absolute inset-0" style={{ background: 'radial-gradient(circle at 50% 42%, rgba(243,233,198,0.22), transparent 38%)' }} aria-hidden />
      <AnimatePresence mode="wait">
        {stage === 'spotlight' && (
          <motion.div key="spot" className="relative" initial={{ opacity: 0, y: -120, scale: 0.7 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 1.2 }} transition={{ type: 'spring', stiffness: 120, damping: 14 }}>
            <span className="inline-block">
              <Phantom mood="foiled" size={180} />
            </span>
            <p className={`${spooky.className} mt-4 text-4xl`} style={{ color: NIGHT.lime }}>
              You escaped!
            </p>
            <p className="mt-2 opacity-80">PHANTOM is cornered in the spotlight. Who is really under there?</p>
            <button ref={focusRef} onClick={() => setStage('reveal')} className="mt-6 rounded-xl border-4 px-6 py-3 text-lg font-bold" style={{ background: NIGHT.lime, borderColor: NIGHT.ink, color: NIGHT.ink }}>
              Pull off the mask
            </button>
          </motion.div>
        )}
        {stage === 'reveal' && (
          <motion.div key="reveal" className="relative flex flex-col items-center" initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}>
            <div className="relative">
              <motion.div className="absolute left-1/2 top-0 -translate-x-1/2" initial={{ y: 0, rotate: 0, opacity: 1 }} animate={{ y: -160, rotate: -40, opacity: 0 }} transition={{ duration: 0.7 }} aria-hidden>
                <Phantom mood="foiled" size={150} />
              </motion.div>
              <ConfusedRack />
            </div>
            <p className="mt-4 max-w-md text-lg italic">“Bah! I’d have haunted this lab forever if it weren’t for you curious coders and your pesky prompts!”</p>
            <p className="mt-1 text-sm opacity-70">PHANTOM was an old test agent nobody switched off. No guardrails, no human in the loop.</p>
            <button ref={focusRef} onClick={() => setStage('key')} className="mt-6 rounded-xl border-4 px-6 py-2 font-bold" style={{ background: NIGHT.lime, borderColor: NIGHT.ink, color: NIGHT.ink }}>
              Take Key #3
            </button>
          </motion.div>
        )}
        {stage === 'key' && (
          <motion.div key="key" className="relative flex flex-col items-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <motion.div initial={{ y: -240, rotate: -30 }} animate={{ y: 0, rotate: 0 }} transition={{ type: 'spring', stiffness: 140, damping: 9 }}>
              <KeyIcon got size={120} label="Key #3" />
            </motion.div>
            <p className={`${spooky.className} mt-2 text-3xl`} style={{ color: GOLD }}>
              Key #3 is yours
            </p>
            {keys && (
              <div className="mt-4">
                <KeyRing keys={{ ...keys, 3: true }} />
              </div>
            )}
            <p className="mt-3 max-w-md text-sm opacity-80">
              {all ? 'All three keys! The Final Treasure Chest is waking up…' : 'Collect all three AI Adventure keys to open the Final Treasure Chest.'}
            </p>
            <button
              ref={focusRef}
              onClick={() => (all ? setStage('chest') : onDone())}
              className="mt-6 rounded-xl border-4 px-6 py-2 font-bold"
              style={{ background: all ? GOLD : NIGHT.lime, borderColor: NIGHT.ink, color: NIGHT.ink }}
            >
              {all ? 'Open the chest' : 'See results'}
            </button>
          </motion.div>
        )}
        {stage === 'chest' && (
          <motion.div key="chest" className="relative" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            <TreasureChest />
            <button ref={focusRef} onClick={onDone} className="mt-6 rounded-xl border-4 px-6 py-2 font-bold" style={{ background: NIGHT.lime, borderColor: NIGHT.ink, color: NIGHT.ink }}>
              See results
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ---------- Final Treasure Chest ---------- */

export function TreasureChest() {
  return (
    <div className="relative flex flex-col items-center">
      <div aria-hidden className="pointer-events-none fixed inset-0 z-50">
        {Array.from({ length: 28 }, (_, i) => (
          <span
            key={i}
            className="confetti-piece absolute top-0 block h-3 w-2 rounded-sm"
            style={{ left: `${(i * 37) % 100}%`, background: CONFETTI[i % CONFETTI.length], animationDelay: `${(i % 7) * 0.1}s` }}
          />
        ))}
      </div>
      <svg viewBox="0 0 200 170" width="240" height="204" role="img" aria-label="The Final Treasure Chest, open and glowing">
        <ellipse cx="100" cy="78" rx="90" ry="50" fill={GOLD} opacity="0.25" />
        {/* lid (opens) */}
        <motion.g initial={{ rotate: 0 }} animate={{ rotate: -38 }} transition={{ delay: 0.3, type: 'spring', stiffness: 90 }} style={{ originX: '20px', originY: '90px' }}>
          <path d="M20 90 Q20 40 100 40 Q180 40 180 90 Z" fill="#8a4a2e" stroke={NIGHT.ink} strokeWidth="5" />
          <path d="M60 46 V90 M140 46 V90" stroke={GOLD} strokeWidth="8" />
        </motion.g>
        {/* glow + loot */}
        <motion.g initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.6 }}>
          <circle cx="75" cy="86" r="9" fill={GOLD} stroke={NIGHT.ink} strokeWidth="2" />
          <circle cx="98" cy="80" r="11" fill={GOLD} stroke={NIGHT.ink} strokeWidth="2" />
          <circle cx="122" cy="86" r="9" fill={GOLD} stroke={NIGHT.ink} strokeWidth="2" />
          <path d="M92 66 l6 -10 l6 10 l-6 8 z" fill={NIGHT.lime} stroke={NIGHT.ink} strokeWidth="2" />
        </motion.g>
        {/* body */}
        <rect x="20" y="90" width="160" height="70" rx="6" fill="#8a4a2e" stroke={NIGHT.ink} strokeWidth="5" />
        <path d="M60 90 V160 M140 90 V160" stroke={GOLD} strokeWidth="8" />
        <rect x="88" y="104" width="24" height="28" rx="4" fill={GOLD} stroke={NIGHT.ink} strokeWidth="4" />
      </svg>
      <p className={`${spooky.className} mt-2 text-4xl`} style={{ color: GOLD }}>
        The Final Treasure is yours!
      </p>
      <p className="mt-2 max-w-md opacity-85">All three keys, all three chapters. Show this screen to the AI Week hosts to claim your treasure.</p>
    </div>
  );
}
