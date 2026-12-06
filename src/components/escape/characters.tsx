// Midnight at the Lab cast. Original designs: flat 70s cartoon, thick outlines, night palette.
// PHANTOM = glitchy code-ghost with one glowing eye. Byte = nervous robo-pup with a screen face.
import { useId } from 'react';

export const NIGHT = {
  ink: '#1a1030',
  purple: '#2a1b3d',
  purpleLight: '#4a3466',
  teal: '#1f5c5a',
  tealLight: '#3f8f86',
  cream: '#f3e9c6',
  lime: '#b6f23a',
  limeDim: '#7fae22',
} as const;

export type PhantomMood = 'idle' | 'taunt' | 'cackle' | 'foiled';
export type ByteMood = 'shiver' | 'hide' | 'cheer' | 'hint';

const O = { stroke: NIGHT.ink, strokeWidth: 3.5, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const };

function PhantomEye({ mood }: { mood: PhantomMood }) {
  if (mood === 'cackle') return <path d="M46 52 q14 -12 28 0" fill="none" {...O} strokeWidth={4.5} />;
  if (mood === 'foiled')
    return (
      <g>
        <circle cx="60" cy="52" r="14" fill={NIGHT.cream} {...O} />
        <path d="M60 52 m-7 0 a7 7 0 1 0 7 -7 a4 4 0 1 1 -4 4" fill="none" stroke={NIGHT.ink} strokeWidth="2.5" />
      </g>
    );
  return (
    <g>
      <circle cx="60" cy="52" r="18" fill={NIGHT.lime} opacity="0.35" />
      <circle cx="60" cy="52" r="14" fill={NIGHT.cream} {...O} />
      <circle cx="60" cy="53" r="6" fill={NIGHT.ink} />
      <circle cx="58" cy="50" r="2" fill={NIGHT.cream} />
      {mood === 'taunt' && <path d="M44 46 L76 42 L76 36 L44 36 Z" fill={NIGHT.limeDim} {...O} strokeWidth={3} />}
    </g>
  );
}

function PhantomMouth({ mood }: { mood: PhantomMood }) {
  switch (mood) {
    case 'taunt':
      return <path d="M44 76 l5 5 l5 -5 l5 5 l5 -5 l5 5 l5 -5" fill="none" {...O} strokeWidth={3} />;
    case 'cackle':
      return <path d="M42 70 q18 26 36 0 z" fill={NIGHT.ink} {...O} />;
    case 'foiled':
      return <path d="M46 82 q14 -10 28 0" fill="none" {...O} strokeWidth={3} />;
    default:
      return <path d="M50 78 h20" {...O} strokeWidth={3} />;
  }
}

const PHANTOM_BODY = 'M20 60 C20 22 100 22 100 60 V112 l-10 12 l-10 -12 l-10 12 l-10 -12 l-10 12 l-10 -12 l-10 12 l-10 -12 Z';
/** Code texture: the body lime, 15% darker (HSV value), drawn at low opacity. */
const CODE_MARK = '#9acd31';
/** One 36-unit tile of bit marks [x, y, width]; stacked 4× and drifted up by one tile per loop. */
const BITS: readonly (readonly [number, number, number])[] = [
  [26, 0, 6], [36, 0, 10], [58, 0, 4], [70, 0, 12], [88, 0, 5],
  [22, 6, 10], [44, 6, 4], [52, 6, 8], [76, 6, 6], [86, 6, 9],
  [30, 12, 4], [38, 12, 12], [62, 12, 6], [74, 12, 4], [82, 12, 10],
  [24, 18, 8], [46, 18, 6], [56, 18, 10], [80, 18, 4], [90, 18, 6],
  [28, 24, 12], [50, 24, 4], [64, 24, 8], [78, 24, 12],
  [22, 30, 4], [32, 30, 6], [48, 30, 10], [68, 30, 6], [84, 30, 8],
];
const TILE_YS = [20, 56, 92, 128];
/** Horizontal strips of the body that jump sideways for ~100 ms when it glitches. */
const GLITCH_STRIPS = [
  { y: 62, h: 9, cls: 'ph-glitch-a' },
  { y: 96, h: 7, cls: 'ph-glitch-b' },
];

/** One glowing eye, a body textured with drifting bit marks (no readable text), glitch strips when it laughs. */
export function Phantom({ mood = 'idle', size = 160, title }: { mood?: PhantomMood; size?: number; title?: string }) {
  const glitch = mood === 'cackle' || mood === 'taunt';
  const uid = useId().replace(/:/g, '');
  const clip = `ph-body-${uid}`;
  const fillOpacity = mood === 'foiled' ? 0.55 : 0.85;
  return (
    <svg viewBox="0 0 120 140" width={size} height={(size * 140) / 120} role="img" aria-label={title ?? `PHANTOM, ${mood}`}>
      <defs>
        <clipPath id={clip}>
          <path d={PHANTOM_BODY} />
        </clipPath>
        {GLITCH_STRIPS.map((s) => (
          <clipPath key={s.cls} id={`${clip}-${s.cls}`}>
            <rect x="0" y={s.y} width="120" height={s.h} />
          </clipPath>
        ))}
      </defs>
      <ellipse cx="60" cy="134" rx="30" ry="5" fill={NIGHT.lime} opacity="0.25" />
      <path d={PHANTOM_BODY} fill={NIGHT.lime} fillOpacity={fillOpacity} {...O} />
      {/* Texture: tiny bit marks, clipped to the body, decorative only. */}
      <g clipPath={`url(#${clip})`} aria-hidden="true">
        <g className="ph-drift" fill={CODE_MARK} opacity="0.35">
          {TILE_YS.map((ty) => BITS.map(([x, y, w]) => <rect key={`${ty}-${x}-${y}`} x={x} y={ty + y} width={w} height="2" rx="1" />))}
        </g>
      </g>
      {/* Glitch: copies of body strips, hidden at rest, shown shifted for ~100 ms per loop. */}
      {glitch &&
        GLITCH_STRIPS.map((s) => (
          <g key={s.cls} className={`ph-glitch ${s.cls}`} aria-hidden="true">
            <g clipPath={`url(#${clip}-${s.cls})`}>
              <path d={PHANTOM_BODY} fill={NIGHT.lime} {...O} />
            </g>
          </g>
        ))}
      <PhantomEye mood={mood} />
      <PhantomMouth mood={mood} />
      {mood === 'foiled' && <path d="M88 30 q6 -8 12 0" fill="none" stroke={NIGHT.cream} strokeWidth="2.5" />}
    </svg>
  );
}

function ByteFace({ mood }: { mood: ByteMood }) {
  const eye = (x: number) => {
    if (mood === 'cheer') return <path key={x} d={`M${x - 5} 44 l5 -5 l5 5`} fill="none" stroke={NIGHT.lime} strokeWidth="3" strokeLinecap="round" />;
    if (mood === 'hint' && x > 50) return <path key={x} d={`M${x - 5} 41 h10`} stroke={NIGHT.lime} strokeWidth="3" strokeLinecap="round" />;
    return <circle key={x} cx={x} cy="41" r={mood === 'shiver' ? 4.5 : 3.5} fill={NIGHT.lime} />;
  };
  return (
    <g>
      {[38, 58].map(eye)}
      {mood === 'cheer' && <path d="M40 50 q8 9 16 0 z" fill={NIGHT.lime} />}
      {mood === 'shiver' && <path d="M40 52 l4 -2 l4 2 l4 -2 l4 2" fill="none" stroke={NIGHT.lime} strokeWidth="2" />}
      {mood === 'hint' && <circle cx="48" cy="51" r="2.5" fill={NIGHT.lime} />}
    </g>
  );
}

/** Nervous robo-pup: boxy screen head, antenna ears, stubby legs, a spring tail. */
export function Byte({ mood = 'shiver', size = 110, title }: { mood?: ByteMood; size?: number; title?: string }) {
  const hiding = mood === 'hide';
  return (
    <svg viewBox="0 0 100 92" width={size} height={(size * 92) / 100} role="img" aria-label={title ?? `Byte, ${mood}`}>
      {mood === 'shiver' && (
        <g stroke={NIGHT.cream} strokeWidth="2" strokeLinecap="round" opacity="0.7">
          <path d="M6 44 l-4 2 M6 52 l-4 -1 M94 44 l4 2 M94 52 l4 -1" />
        </g>
      )}
      {/* tail */}
      <path d={mood === 'cheer' ? 'M78 66 q12 -6 8 -22' : 'M78 70 q10 2 12 10'} fill="none" {...O} />
      <circle cx={mood === 'cheer' ? 86 : 90} cy={mood === 'cheer' ? 43 : 81} r="3.5" fill={NIGHT.lime} {...O} strokeWidth={2.5} />
      {/* body + legs */}
      <rect x="28" y="58" width="50" height="22" rx="10" fill={NIGHT.cream} {...O} />
      <rect x="32" y="76" width="9" height="10" rx="3" fill={NIGHT.tealLight} {...O} strokeWidth={3} />
      <rect x="63" y="76" width="9" height="10" rx="3" fill={NIGHT.tealLight} {...O} strokeWidth={3} />
      {/* ears (antennae) */}
      <path d={hiding ? 'M28 24 q-10 6 -12 18' : 'M30 22 l-8 -14'} fill="none" {...O} />
      <path d={hiding ? 'M68 24 q10 6 12 18' : 'M66 22 l8 -14'} fill="none" {...O} />
      <circle cx={hiding ? 16 : 22} cy={hiding ? 42 : 8} r="4" fill={NIGHT.tealLight} {...O} strokeWidth={2.5} />
      <circle cx={hiding ? 80 : 74} cy={hiding ? 42 : 8} r="4" fill={NIGHT.tealLight} {...O} strokeWidth={2.5} />
      {/* head + screen face */}
      <rect x="22" y="20" width="52" height="42" rx="10" fill={NIGHT.cream} {...O} />
      <rect x="29" y="27" width="38" height="28" rx="6" fill={NIGHT.purple} {...O} strokeWidth={2.5} />
      {hiding ? (
        <g>
          <rect x="27" y="30" width="20" height="14" rx="6" fill={NIGHT.cream} {...O} strokeWidth={3} />
          <rect x="49" y="30" width="20" height="14" rx="6" fill={NIGHT.cream} {...O} strokeWidth={3} />
        </g>
      ) : (
        <ByteFace mood={mood} />
      )}
      {/* nose / speaker */}
      <circle cx="74" cy="48" r="3" fill={NIGHT.ink} />
      {mood === 'hint' && (
        <g>
          <path d="M76 38 q10 -2 14 -10" fill="none" stroke={NIGHT.cream} strokeWidth="2" strokeDasharray="2 3" />
          <text x="84" y="22" fontSize="10" fill={NIGHT.lime} fontWeight="700">psst</text>
        </g>
      )}
    </svg>
  );
}
