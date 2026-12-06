'use client';
// Pixel UI primitives for the Agent Breaker handheld. Pixel font is used only inside the handheld.
import { Silkscreen } from 'next/font/google';
import type { CSSProperties, ReactNode } from 'react';
import { PAL } from '@/components/pixel/raster';
import type { MoveType } from '@/lib/breaker/types';

export const pixelFont = Silkscreen({ weight: ['400', '700'], subsets: ['latin'] });

/** Stepped (notched-corner) pixel border via box-shadow — no blur. */
export const pxBorder = (c: string = PAL.outline, s = 3): CSSProperties => ({
  boxShadow: `${s}px 0 0 0 ${c}, -${s}px 0 0 0 ${c}, 0 ${s}px 0 0 ${c}, 0 -${s}px 0 0 ${c}`,
});

export const TYPE_COLOR: Record<MoveType, string> = {
  PROMPT: PAL.lime,
  AGENT: PAL.cyan,
  DATA: PAL.amber,
  SECURITY: PAL.red,
  'AI WEEK': PAL.lilac,
  COMPANY: PAL.gold,
};

export function TypeBadge({ type }: { type: MoveType }) {
  return (
    <span className="w-fit px-1.5 text-[clamp(8px,1.1vw,11px)] leading-[1.6] text-[#151424]" style={{ background: TYPE_COLOR[type] }}>
      {type}
    </span>
  );
}

export function HpBar({ hp, max = 100 }: { hp: number; max?: number }) {
  const segs = 20;
  const on = Math.max(0, Math.min(segs, Math.ceil((hp / max) * segs)));
  const color = hp > 50 ? '#6fdc6f' : hp > 20 ? PAL.amber : PAL.red;
  return (
    <div className="flex h-[clamp(7px,1.2vw,11px)] gap-[2px] bg-[#151424] p-[2px]" role="meter" aria-label="Guardian HP" aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.round(hp)}>
      {Array.from({ length: segs }, (_, i) => (
        <span key={i} className="flex-1" style={{ background: i < on ? color : '#2a2f48' }} />
      ))}
    </div>
  );
}

interface HandheldProps {
  top: ReactNode;
  bottom: ReactNode;
  muted: boolean;
  onToggleSound: () => void;
  /** CSS variables (animation timings) for everything inside the handheld. */
  style?: CSSProperties;
}

/** Dual-screen handheld frame. On mobile the hinge is dropped and screens stack full-width. */
export function Handheld({ top, bottom, muted, onToggleSound, style }: HandheldProps) {
  return (
    // Width is capped by viewport height too, so the top screen and the question fit on a laptop.
    <div className={`mx-auto w-full ${pixelFont.className}`} style={{ maxWidth: 'min(900px, max(360px, calc((100dvh - 200px) / 1.33)))', ...style }}>
      <div className="-mx-4 bg-[#17181c] p-2 sm:mx-0 sm:rounded-[28px] sm:border sm:border-[#2d3033] sm:p-5 sm:shadow-[inset_0_1px_0_#2d3033]">
        <div className="rounded-lg bg-[#0d0e11] p-1.5 sm:p-3">
          {/* Mobile: the 4:3 top screen is capped at ~45% of the viewport height (width shrinks to keep the aspect). */}
          <div className="relative mx-auto aspect-[4/3] max-w-[calc(45dvh*4/3)] overflow-hidden rounded-sm bg-[#0e1430] sm:max-w-none">{top}</div>
        </div>
        <div className="relative my-2 flex h-6 items-center justify-between px-2 sm:my-3">
          <span className="flex items-center gap-2 text-[10px] text-[#646859]">
            <span className="size-2 rounded-full bg-[#c7f064] shadow-[0_0_8px_#c7f064]" aria-hidden />
            <span className="hidden sm:inline">POWER</span>
          </span>
          <span aria-hidden className="hidden h-1.5 w-1/2 rounded-full bg-[#0d0e11] sm:block" />
          <button type="button" onClick={onToggleSound} aria-pressed={!muted} className="px-2 py-1 text-[11px] text-[#9a9e93] hover:text-white">
            {muted ? '♪ OFF' : '♪ ON'}
          </button>
        </div>
        <div className="rounded-lg bg-[#0d0e11] p-1.5 sm:p-3">
          {/* No fixed height: grows with the question and options; the page scrolls, not this box. */}
          <div className="relative rounded-sm bg-[#1d1b2e]">{bottom}</div>
        </div>
      </div>
    </div>
  );
}

export function PxButton({
  children,
  onClick,
  selected,
  disabled,
  accent,
  className = '',
  label,
}: {
  children: ReactNode;
  onClick: () => void;
  selected: boolean;
  disabled?: boolean;
  accent?: string;
  className?: string;
  label?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className={`relative flex min-h-12 items-center bg-[#2a2f48] px-4 text-left text-white transition-colors hover:bg-[#3b4368] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-35 ${selected ? 'bg-[#3b4368]' : ''} ${className}`}
      style={{ ...pxBorder(selected ? PAL.lime : PAL.outline), borderBottom: accent ? `5px solid ${accent}` : undefined }}
    >
      <span aria-hidden className={`absolute left-2 text-[#c7f064] ${selected ? '' : 'invisible'}`}>
        ▶
      </span>
      <span className="pl-4">{children}</span>
    </button>
  );
}
