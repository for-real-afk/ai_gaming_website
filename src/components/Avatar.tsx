import type { CSSProperties, ReactNode } from 'react';

/** Ladder moods: celebrate, climb, strain, idle. Awards podium moods: smug, smiling, shrug, happy. */
export type Mood = 'celebrate' | 'climb' | 'strain' | 'idle' | 'smug' | 'smiling' | 'shrug' | 'happy';

export function moodForRank(rank: number): Mood {
  if (rank === 1) return 'celebrate';
  if (rank === 2) return 'climb';
  if (rank === 3) return 'strain';
  return 'idle';
}

/** Awards podium: 1st smug, 2nd smiling, 3rd happy shrug, everyone else happy. */
export function moodForPlace(rank: number): Mood {
  if (rank === 1) return 'smug';
  if (rank === 2) return 'smiling';
  if (rank === 3) return 'shrug';
  return 'happy';
}

const BODY = ['#F2B8A2', '#A9C7E8', '#F1D58C', '#B7DCAE', '#D7C3EB', '#EFA9B9', '#A0D7D0', '#E6C4A1'] as const;
const INK = '#26281F';
const SPARK = '#9BC53D';

type Accessory = 'none' | 'glasses' | 'beanie' | 'headphones' | 'tuft' | 'bow';
const ACCESSORIES: readonly Accessory[] = ['none', 'glasses', 'beanie', 'headphones', 'tuft', 'bow'];

interface AvatarProps {
  id: number;
  mood?: Mood;
  size?: number;
  /** Accessible name. Omit when the name is already shown next to the avatar. */
  title?: string;
  /** Extra classes, e.g. `av-act` to play the mood's signature move once. */
  className?: string;
}

/** One character family: a soft bean with a face, varied by colour and one accessory. */
export function Avatar({ id, mood = 'idle', size = 40, title, className = '' }: AvatarProps) {
  const body = BODY[id % BODY.length];
  const accessory = ACCESSORIES[Math.floor(id / BODY.length) % ACCESSORIES.length];
  const style = { '--d': `${-(id % 7) * 0.37}s` } as CSSProperties;

  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      className={`av av-${mood} block overflow-visible ${className}`}
      style={style}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      {mood === 'celebrate' && (
        <g fill={SPARK}>
          <Star x={7} y={12} s={4} />
          <Star x={57} y={9} s={3.5} />
          <Star x={58} y={30} s={2.5} />
        </g>
      )}
      {mood === 'smug' && (
        <g fill={SPARK}>
          <Star x={55} y={14} s={3.5} />
        </g>
      )}
      <g className="av-body">
        <ellipse cx="25" cy="57.5" rx="5" ry="2.4" fill={INK} />
        <ellipse cx="39" cy="57.5" rx="5" ry="2.4" fill={INK} />
        <g className="av-arm av-arm-l" style={{ transformOrigin: '16px 38px' }}>
          <line x1="16" y1="38" x2="8" y2="46" stroke={body} strokeWidth="5.5" strokeLinecap="round" />
        </g>
        <g className="av-arm av-arm-r" style={{ transformOrigin: '48px 38px' }}>
          <line x1="48" y1="38" x2="56" y2="46" stroke={body} strokeWidth="5.5" strokeLinecap="round" />
        </g>
        <rect x="14" y="13" width="36" height="44" rx="18" fill={body} />
        <Face mood={mood} />
        <AccessoryArt kind={accessory} />
        {mood === 'smug' && (
          <g className="av-crown" style={{ transformOrigin: '38px 12px' }}>
            <path d="M31 13 l1 -7 l3.5 3.5 l2.5 -5 l2.5 5 l3.5 -3.5 l1 7 z" fill="#E9B949" stroke={INK} strokeWidth="1.2" strokeLinejoin="round" />
          </g>
        )}
      </g>
      {mood === 'strain' && <path className="av-sweat" d="M51 15 q3.2 4.2 0 6.4 q-3.2 -2.2 0 -6.4z" fill="#7CC4F2" />}
    </svg>
  );
}

function Star({ x, y, s }: { x: number; y: number; s: number }) {
  return (
    <path
      className="av-spark"
      d={`M${x} ${y - s} Q${x} ${y} ${x + s} ${y} Q${x} ${y} ${x} ${y + s} Q${x} ${y} ${x - s} ${y} Q${x} ${y} ${x} ${y - s}Z`}
    />
  );
}

function Eyes({ mood }: { mood: Mood }) {
  const line = { stroke: INK, strokeWidth: 2.2, fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  switch (mood) {
    case 'celebrate':
      return (
        <g className="av-eyes" {...line}>
          <path d="M23.5 30 l3.5 -3.5 l3.5 3.5" />
          <path d="M33.5 30 l3.5 -3.5 l3.5 3.5" />
        </g>
      );
    case 'shrug': // eyes closed in a ^ ^ curve
      return (
        <g className="av-eyes" {...line}>
          <path d="M24 29.5 q3 -4 6 0" />
          <path d="M34 29.5 q3 -4 6 0" />
        </g>
      );
    case 'smug': // half-lidded: lower half of each eye under a flat lid, one brow raised
      return (
        <g className="av-eyes">
          <path d="M24.6 28 a2.4 2.4 0 0 0 4.8 0 z" fill={INK} />
          <path d="M34.6 28 a2.4 2.4 0 0 0 4.8 0 z" fill={INK} />
          <g {...line} strokeWidth={1.8}>
            <path d="M24 28 h6" />
            <path d="M34 28 h6" />
            <path d="M24 24.5 l5.5 0.5" />
            <path d="M34.5 22 q3 -2.5 6 0" />
          </g>
        </g>
      );
    case 'smiling': // bright eyes with a highlight
      return (
        <g className="av-eyes">
          <ellipse cx="27" cy="27.5" rx="2.5" ry="3" fill={INK} />
          <ellipse cx="37" cy="27.5" rx="2.5" ry="3" fill={INK} />
          <circle cx="27.9" cy="26.4" r="0.9" fill="#fff" />
          <circle cx="37.9" cy="26.4" r="0.9" fill="#fff" />
        </g>
      );
    default: {
      const eyeY = mood === 'idle' || mood === 'happy' ? 29 : 27.5;
      return (
        <g className="av-eyes" fill={INK}>
          <ellipse cx="27" cy={eyeY} rx="2.2" ry="2.7" />
          <ellipse cx="37" cy={eyeY} rx="2.2" ry="2.7" />
        </g>
      );
    }
  }
}

function Face({ mood }: { mood: Mood }) {
  const eyes = <Eyes mood={mood} />;

  const mouths: Record<Mood, ReactNode> = {
    celebrate: <path d="M25 35.5 Q32 45 39 35.5 Z" fill={INK} />,
    climb: <path d="M28 38 Q32 40.5 36 38" stroke={INK} strokeWidth="1.8" fill="none" strokeLinecap="round" />,
    strain: (
      <g>
        <rect x="26.5" y="35.5" width="11" height="5" rx="2" fill="#fff" stroke={INK} strokeWidth="1.6" />
        <line x1="32" y1="35.5" x2="32" y2="40.5" stroke={INK} strokeWidth="1.2" />
      </g>
    ),
    idle: <path d="M27.5 37 Q32 40.5 36.5 37" stroke={INK} strokeWidth="1.8" fill="none" strokeLinecap="round" />,
    smug: <path d="M27.5 38.5 Q32.5 40 37.5 35.5" stroke={INK} strokeWidth="1.9" fill="none" strokeLinecap="round" />,
    smiling: <path d="M26 35.5 Q32 43.5 38 35.5 Z" fill={INK} />,
    shrug: <path d="M26.5 36.5 Q32 41.5 37.5 36.5" stroke={INK} strokeWidth="1.9" fill="none" strokeLinecap="round" />,
    happy: <path d="M26.5 36 Q32 41.5 37.5 36" stroke={INK} strokeWidth="1.9" fill="none" strokeLinecap="round" />,
  };

  return (
    <g>
      {eyes}
      {mood === 'strain' && (
        <g stroke={INK} strokeWidth="1.8" strokeLinecap="round">
          <path d="M23 22.5 l6 2" />
          <path d="M41 22.5 l-6 2" />
        </g>
      )}
      <circle cx="21.5" cy="35" r="2.6" fill="#E86F6F" opacity="0.28" />
      <circle cx="42.5" cy="35" r="2.6" fill="#E86F6F" opacity="0.28" />
      {mouths[mood]}
    </g>
  );
}

function AccessoryArt({ kind }: { kind: Accessory }) {
  switch (kind) {
    case 'glasses':
      return (
        <g stroke={INK} strokeWidth="1.5" fill="none">
          <circle cx="27" cy="29" r="4.6" />
          <circle cx="37" cy="29" r="4.6" />
          <path d="M31.6 29 h0.8" />
        </g>
      );
    case 'beanie':
      return (
        <g>
          <path d="M15 24 C15 8 49 8 49 24 Z" fill="#C7F064" />
          <rect x="14" y="21" width="36" height="5" rx="2.5" fill="#A6CF3E" />
          <circle cx="32" cy="9.5" r="3" fill="#A6CF3E" />
        </g>
      );
    case 'headphones':
      return (
        <g>
          <path d="M15 30 C15 8 49 8 49 30" stroke={INK} strokeWidth="2.4" fill="none" />
          <rect x="10.5" y="25" width="7" height="11" rx="3" fill={INK} />
          <rect x="46.5" y="25" width="7" height="11" rx="3" fill={INK} />
        </g>
      );
    case 'tuft':
      return <path d="M29 14 C29 8 33 5.5 36.5 7 C33.5 8.5 33.5 11 34.5 14 Z" fill={INK} />;
    case 'bow':
      return (
        <g fill="#E8798F">
          <path d="M43 13 l6 -4.5 v9 z" />
          <path d="M43 13 l-6 -4.5 v9 z" />
          <circle cx="43" cy="13" r="2" />
        </g>
      );
    default:
      return null;
  }
}
