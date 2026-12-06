'use client';
import { memo as reactMemo, useEffect, useRef, useState } from 'react';
import { PixelArt } from '@/components/pixel/PixelArt';
import type { Raster } from '@/components/pixel/raster';
import { MOOD_CHIP, drawChest, drawGuardian, drawKey, drawMemberBack, drawSparkle, drawVault, moodFromHp, type GuardianMood } from '@/components/pixel/sprites';
import { HpBar, pxBorder } from './ui';

// Rasters are pure functions of their inputs: draw each once.
const cache = new Map<string, Raster>();
const memo = (key: string, draw: () => Raster) => {
  let r = cache.get(key);
  if (!r) {
    r = draw();
    cache.set(key, r);
  }
  return r;
};
const guardianArt = (m: GuardianMood, f: number) => memo(`g-${m}-${f}`, () => drawGuardian(m, f));
const vaultArt = (f: number) => memo(`v-${f}`, () => drawVault(f));
const memberArt = (a: number) => memo(`m-${a % 8}`, () => drawMemberBack(a));

export type FxKind = 'hit' | 'crit' | 'heal' | 'scan';

/**
 * Replays a one-shot CSS animation class each time `key` changes, without remounting the subtree
 * (re-keying would rebuild thousands of pixel rects mid-hit). Transform/filter animations only.
 */
function useReplay(cls: string | null, key: unknown) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !cls || !key) return;
    const ours = [...el.classList].filter((c) => c.startsWith('fx-') || c === 'screen-shake');
    el.classList.remove(...ours);
    void el.offsetWidth; // restart the animation
    el.classList.add(cls);
    const done = (e: AnimationEvent) => {
      if (e.target === el) el.classList.remove(cls);
    };
    el.addEventListener('animationend', done);
    return () => el.removeEventListener('animationend', done);
  }, [cls, key]);
  return ref;
}

export interface TopScreenProps {
  hp: number;
  maxHp?: number;
  teamName: string;
  members: { name: string; avatarId: number }[];
  score: number;
  streak: number;
  timer: string;
  fx?: { kind: FxKind; key: number } | null;
  float?: { text: string; color: string; key: number } | null;
  burst?: { text: string; color: string; key: number } | null;
  shot?: { fizzle: boolean; key: number } | null;
  lungeKey?: number;
  shakeKey?: number;
  victory?: boolean;
  /** Smaller variant for the /live grid: no member sprites. */
  compact?: boolean;
}

/** Memoised: the question typewriter re-renders the battle every frame; the pixel scene only needs its own props. */
export const TopScreen = reactMemo(function TopScreen({
  hp,
  maxHp = 100,
  teamName,
  members,
  score,
  streak,
  timer,
  fx,
  float,
  burst,
  shot,
  lungeKey = 0,
  shakeKey = 0,
  victory = false,
  compact = false,
}: TopScreenProps) {
  const mood = moodFromHp(victory ? 0 : hp);
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setFrame((f) => (f + 1) % 2), mood === 'desperate' ? 260 : 620);
    return () => clearInterval(id);
  }, [mood]);
  const [led, setLed] = useState(0);
  useEffect(() => {
    if (compact) return;
    const id = setInterval(() => setLed((f) => (f + 1) % 5), 900);
    return () => clearInterval(id);
  }, [compact]);

  const text = compact ? 'text-[clamp(7px,0.75vw,12px)]' : 'text-[clamp(9px,1.5vw,15px)]';

  const shakeRef = useReplay(shakeKey ? 'screen-shake' : null, shakeKey);
  const fxRef = useReplay(fx ? `fx-${fx.kind}` : null, fx?.key);

  return (
    <div ref={shakeRef} className="absolute inset-0">
      <div className="vault-parallax absolute inset-0">
        <PixelArt art={vaultArt(led)} width="100%" className="absolute inset-0" />
      </div>

      {/* Guardian on its platform */}
      <div className="absolute" style={{ left: '30%', top: '28%', width: '40%' }}>
        <div ref={fxRef} className="relative">
          <div className={victory ? '' : `gd-${mood}`}>
            <PixelArt art={guardianArt(mood, frame)} width="100%" label={`Guardian, ${MOOD_CHIP[mood].toLowerCase()}`} />
          </div>
        </div>
        {float && (
          <span key={float.key} className={`float-up absolute left-1/2 top-[10%] font-bold ${compact ? 'text-sm' : 'text-[clamp(14px,2.4vw,26px)]'}`} style={{ color: float.color, textShadow: '2px 2px 0 #151424' }}>
            {float.text}
          </span>
        )}
        {burst && (
          <span key={burst.key} className="px-pop absolute left-1/2 top-[-6%] whitespace-nowrap px-2 py-1 text-[clamp(10px,1.8vw,18px)] text-white" style={{ background: burst.color, ...pxBorder() }}>
            {burst.text}
          </span>
        )}
      </div>

      {victory && <VictoryLoot />}

      {/* Projectile from the team to the Guardian */}
      {shot && <Shot key={shot.key} fizzle={shot.fizzle} />}

      {!compact &&
        members.slice(0, 3).map((m, i) => (
          <div key={`${m.name}-${i}`} className={lungeKey ? 'team-lunge' : ''} style={{ position: 'absolute', left: `${4 + i * 9}%`, bottom: `${3 + (i % 2) * 2}%`, width: '11%' }}>
            <div key={lungeKey}>
              <PixelArt art={memberArt(m.avatarId)} width="100%" label={m.name} />
            </div>
          </div>
        ))}

      {/* Guardian HP box */}
      <div className={`absolute left-[3%] top-[4%] w-[46%] bg-[#f4f6ee] p-[2%] text-[#151424] ${text}`} style={pxBorder()}>
        <div className="flex items-baseline justify-between">
          <span className="font-bold">GUARDIAN</span>
          <span>Lv.99</span>
        </div>
        <div className="mt-[3%] flex items-center gap-1.5">
          <span className="font-bold text-[#962c1e]">HP</span>
          <div className="flex-1">
            <HpBar hp={hp} max={maxHp} />
          </div>
        </div>
        <div className="mt-[3%] flex items-center justify-between">
          <span className="bg-[#151424] px-1.5 text-[#f4b54a]">{MOOD_CHIP[mood]}</span>
          <span className="tabular-nums">
            {Math.round(hp)}/{maxHp}
          </span>
        </div>
      </div>

      {/* Team box */}
      <div className={`absolute bottom-[4%] right-[3%] w-[48%] bg-[#f4f6ee] p-[2%] text-[#151424] ${text}`} style={pxBorder()}>
        <div className="flex items-center justify-between gap-2">
          <span className={`line-clamp-2 break-words font-bold uppercase leading-tight ${teamName.length > 14 ? 'text-[0.85em]' : ''}`}>{teamName}</span>
          {!compact && (
            <span className="flex shrink-0 gap-0.5" aria-hidden>
              {members.slice(0, 5).map((m, i) => (
                <span key={`${m.name}-${i}`} className="w-[clamp(10px,1.6vw,16px)]">
                  <PixelArt art={memberArt(m.avatarId)} width="100%" />
                </span>
              ))}
            </span>
          )}
        </div>
        <div className="mt-[3%] flex justify-between gap-2 tabular-nums">
          <span>SCORE {score}</span>
          {!compact && <span>🔥×{streak}</span>}
          <span>{timer}</span>
        </div>
      </div>
    </div>
  );
});

function Shot({ fizzle }: { fizzle: boolean }) {
  return (
    <span
      aria-hidden
      className="absolute block size-[2.5%] bg-[#c7f064]"
      style={{
        left: '20%',
        bottom: '18%',
        boxShadow: '0 0 0 2px #151424',
        animation: `${fizzle ? 'shot-fizzle' : 'shot-fly'} var(--t-lunge, 120ms) steps(6) forwards`,
      }}
    />
  );
}

function VictoryLoot() {
  return (
    <>
      <div className="absolute" style={{ left: '57%', top: '60%', width: '17%' }}>
        <PixelArt art={memo('chest-open', () => drawChest(true))} width="100%" label="Open treasure chest" />
      </div>
      <div className="key-rise absolute" style={{ left: '62.5%', top: '28%', width: '7%' }}>
        <PixelArt art={memo('key', drawKey)} width="100%" label="Key #1" />
      </div>
      {[
        [56, 22],
        [72, 30],
        [54, 42],
        [75, 48],
      ].map(([l, t], i) => (
        <div key={i} className="px-blink absolute" style={{ left: `${l}%`, top: `${t}%`, width: '4%', animationDelay: `${i * 0.2}s` }}>
          <PixelArt art={memo('spark', drawSparkle)} width="100%" />
        </div>
      ))}
    </>
  );
}
