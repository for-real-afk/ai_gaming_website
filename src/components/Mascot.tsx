'use client';
// "Beat", the AI Week mascot. Same family as the ladder avatars (bean body, ink face, cheeks) plus an antenna
// whose tip pulses like the Live dot. Transform/opacity animations only; respects prefers-reduced-motion.
import { m as motion, useMotionValue, useSpring } from 'framer-motion';
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';

export type MascotPose = 'idle' | 'lean' | 'point' | 'wave' | 'thumbs' | 'nope';

const BODY = '#B7DCAE';
const BODY_SHADE = '#9CC593';
const INK = '#26281F';
const LIME = '#C7F064';
const LIME_LINE = '#86AD1F';

/** viewBox is 80 × 96. Lean-pose elbow sits at (11, 41) — callers anchor on it. */
export const MASCOT_VIEWBOX = { w: 80, h: 96, elbow: { x: 11, y: 41 } } as const;

interface MascotProps {
  pose?: MascotPose;
  /** Width in CSS units (number = px, string = any CSS length, e.g. "0.7em"). */
  size?: number | string;
  bubble?: string | null;
  bubbleSide?: 'left' | 'right';
  /** Eyes follow the mouse; on touch devices they glance at `glanceAt` instead. */
  trackPointer?: boolean;
  glanceAt?: RefObject<HTMLElement | null>;
  entrance?: boolean;
  onClick?: () => void;
  className?: string;
  label?: string;
}

export function Mascot({
  pose = 'idle',
  size = 120,
  bubble,
  bubbleSide = 'left',
  trackPointer = false,
  glanceAt,
  entrance = false,
  onClick,
  className = '',
  label = 'Beat, the AI Week mascot',
}: MascotProps) {
  // Markup never depends on prefers-reduced-motion (SSR can't know it). MotionConfig reducedMotion="user"
  // (Providers) makes transform animations jump to their end state; the antenna pulse is disabled in CSS.
  const ref = useRef<HTMLDivElement>(null);
  const eyeX = useSpring(useMotionValue(0), { stiffness: 220, damping: 22 });
  const eyeY = useSpring(useMotionValue(0), { stiffness: 220, damping: 22 });
  const blink = useBlink();

  useEffect(() => {
    if (!trackPointer) return;
    const aimAt = (x: number, y: number) => {
      const box = ref.current?.getBoundingClientRect();
      if (!box) return;
      const dx = x - (box.left + box.width / 2);
      const dy = y - (box.top + box.height * 0.42);
      const len = Math.hypot(dx, dy) || 1;
      const reach = Math.min(1, len / 240) * 1.8; // max 1.8 viewBox units
      eyeX.set((dx / len) * reach);
      eyeY.set((dy / len) * reach);
    };
    if (window.matchMedia('(hover: none)').matches) {
      const target = glanceAt?.current?.getBoundingClientRect();
      if (target) aimAt(target.left + target.width / 2, target.top + target.height / 2);
      return;
    }
    const onMove = (e: PointerEvent) => aimAt(e.clientX, e.clientY);
    window.addEventListener('pointermove', onMove);
    return () => window.removeEventListener('pointermove', onMove);
  }, [trackPointer, glanceAt, eyeX, eyeY]);

  const width = typeof size === 'number' ? `${size}px` : size;
  const dropIn = entrance;

  return (
    <motion.div
      ref={ref}
      className={`relative select-none ${className}`}
      style={{ width }}
      initial={dropIn ? { y: '-160%', opacity: 0, rotate: 0 } : false}
      animate={dropIn ? { y: '0%', opacity: 1, rotate: [0, 0, 9, -6, 3, 0] } : undefined}
      transition={dropIn ? { y: { type: 'spring', stiffness: 260, damping: 14, delay: 0.45 }, opacity: { duration: 0.15, delay: 0.45 }, rotate: { duration: 0.75, delay: 0.75, times: [0, 0.1, 0.35, 0.6, 0.8, 1] } } : undefined}
    >
      {bubble && <Bubble text={bubble} side={bubbleSide} />}
      <svg
        viewBox={`0 0 ${MASCOT_VIEWBOX.w} ${MASCOT_VIEWBOX.h}`}
        className="block h-auto w-full overflow-visible"
        role={onClick ? 'button' : 'img'}
        aria-label={label}
        tabIndex={onClick ? 0 : undefined}
        onClick={onClick}
        onKeyDown={onClick ? (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onClick()) : undefined}
        style={{ cursor: onClick ? 'pointer' : undefined }}
      >
        <motion.g
          style={{ transformBox: 'view-box', originX: '40px', originY: '88px' }}
          animate={{ rotate: pose === 'lean' ? -9 : 0 }}
          transition={{ type: 'spring', stiffness: 160, damping: 16 }}
        >
          <Legs crossed={pose === 'lean'} />
          <motion.g
            style={{ transformBox: 'view-box', originX: '40px', originY: '74px' }}
            animate={pose === 'nope' ? { x: [0, -3, 3, -3, 3, -1.5, 0], rotate: 0 } : { scaleY: [1, 1.02, 1], rotate: [-1.5, 1.5, -1.5] }}
            transition={
              pose === 'nope'
                ? { duration: 0.9, ease: 'easeInOut' }
                : { scaleY: { duration: 3.6, repeat: Infinity, ease: 'easeInOut' }, rotate: { duration: 6, repeat: Infinity, ease: 'easeInOut' } }
            }
          >
            <Antenna />
            <rect x="19" y="39" width="4" height="9" rx="2" fill={INK} />
            <rect x="57" y="39" width="4" height="9" rx="2" fill={INK} />
            <BackArm pose={pose} />
            <rect x="22" y="26" width="36" height="48" rx="18" fill={BODY} />
            <path d="M24 60 Q40 70 56 60 L56 64 Q40 76 24 64 Z" fill={BODY_SHADE} opacity="0.55" />
            <motion.g style={{ x: eyeX, y: eyeY }}>
              <motion.g style={{ transformBox: 'view-box', originX: '40px', originY: '44px' }} animate={{ scaleY: blink ? 0.12 : 1 }} transition={{ duration: 0.08 }}>
                <ellipse cx="34" cy="44" rx="2.4" ry="2.9" fill={INK} />
                <ellipse cx="46" cy="44" rx="2.4" ry="2.9" fill={INK} />
              </motion.g>
            </motion.g>
            <circle cx="29.5" cy="50.5" r="2.7" fill="#E86F6F" opacity="0.3" />
            <circle cx="50.5" cy="50.5" r="2.7" fill="#E86F6F" opacity="0.3" />
            <Mouth pose={pose} />
            <FrontArm pose={pose} />
          </motion.g>
        </motion.g>
      </svg>
    </motion.div>
  );
}

function useBlink(): boolean {
  const [closed, setClosed] = useState(false);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const loop = () => {
      t = setTimeout(() => {
        setClosed(true);
        t = setTimeout(() => {
          setClosed(false);
          loop();
        }, 130);
      }, 3000 + Math.random() * 2000);
    };
    loop();
    return () => clearTimeout(t);
  }, []);
  return closed;
}

function Antenna() {
  return (
    <g>
      <line x1="40" y1="27" x2="40" y2="15" stroke={INK} strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="40" cy="13" r="3.2" fill={LIME_LINE} className="mascot-pulse" />
      <circle cx="40" cy="13" r="3.2" fill={LIME} stroke={LIME_LINE} strokeWidth="1" />
    </g>
  );
}

function Legs({ crossed }: { crossed: boolean }) {
  const leg = { stroke: BODY_SHADE, strokeWidth: 5.5, strokeLinecap: 'round' as const };
  return crossed ? (
    <g>
      <line x1="44" y1="72" x2="34" y2="85" {...leg} />
      <line x1="35" y1="72" x2="46" y2="85" {...leg} />
      <ellipse cx="32" cy="87.5" rx="5.2" ry="2.5" fill={INK} />
      <ellipse cx="48.5" cy="87.5" rx="5.2" ry="2.5" fill={INK} />
    </g>
  ) : (
    <g>
      <line x1="34" y1="72" x2="34" y2="85" {...leg} />
      <line x1="46" y1="72" x2="46" y2="85" {...leg} />
      <ellipse cx="33" cy="87.5" rx="5.2" ry="2.5" fill={INK} />
      <ellipse cx="47" cy="87.5" rx="5.2" ry="2.5" fill={INK} />
    </g>
  );
}

const ARM = { stroke: BODY, strokeWidth: 6, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none' };

/** Left arm (viewer's left), drawn behind the body. */
function BackArm({ pose }: { pose: MascotPose }) {
  switch (pose) {
    case 'lean': // elbow resting on the letter, hand propping the cheek
      return <path d="M25 54 L11 41 L22 33" {...ARM} />;
    case 'point': // straight out, down-left toward the button
      return (
        <g>
          <path d="M24 55 L8 66" {...ARM} />
          <circle cx="6.5" cy="67" r="3" fill={BODY} />
          <line x1="5" y1="68" x2="1.5" y2="70.5" stroke={BODY} strokeWidth="2.4" strokeLinecap="round" />
        </g>
      );
    default:
      return <path d="M24 55 L16 66" {...ARM} />;
  }
}

/** Right arm, drawn in front of the body. */
function FrontArm({ pose }: { pose: MascotPose }) {
  switch (pose) {
    case 'lean': // hand on hip
      return <path d="M56 53 L64 59 L57 65" {...ARM} />;
    case 'wave':
      return (
        <motion.g
          style={{ transformBox: 'view-box', originX: '56px', originY: '53px' }}
          animate={{ rotate: [0, -22, 8, -22, 8, 0] }}
          transition={{ duration: 1.1, ease: 'easeInOut' }}
        >
          <path d="M56 53 L67 38" {...ARM} />
          <circle cx="68" cy="36" r="3.6" fill={BODY} />
        </motion.g>
      );
    case 'thumbs':
      return (
        <g>
          <path d="M56 54 L65 50 L65 42" {...ARM} />
          <circle cx="65" cy="40" r="4" fill={BODY} />
          <line x1="66.5" y1="37" x2="66.5" y2="31.5" stroke={BODY} strokeWidth="3" strokeLinecap="round" />
        </g>
      );
    case 'point':
      return <path d="M56 54 L62 62" {...ARM} />;
    default:
      return <path d="M56 55 L64 66" {...ARM} />;
  }
}

function Mouth({ pose }: { pose: MascotPose }) {
  const stroke = { stroke: INK, strokeWidth: 1.9, fill: 'none', strokeLinecap: 'round' as const };
  if (pose === 'nope') return <path d="M35.5 55 Q40 51.5 44.5 55" {...stroke} />;
  if (pose === 'wave' || pose === 'thumbs') return <path d="M34.5 51 Q40 59 45.5 51 Z" fill={INK} />;
  if (pose === 'point') return <ellipse cx="40" cy="53" rx="2.2" ry="2.6" fill={INK} />;
  return <path d="M35.5 52 Q40 56 44.5 52" {...stroke} />;
}

function Bubble({ text, side }: { text: string; side: 'left' | 'right' }) {
  const node: ReactNode = (
    <motion.span
      key={text}
      role="status"
      initial={{ opacity: 0, y: 6, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      className={`pointer-events-none absolute bottom-[96%] z-10 w-max max-w-[15rem] rounded-xl bg-ink px-3 py-1.5 font-mono text-[12px] font-medium leading-snug tracking-normal text-bg shadow-sm ${
        side === 'left' ? 'right-[55%]' : 'left-[55%]'
      }`}
    >
      {text}
    </motion.span>
  );
  return node;
}
