// Honeyhollow characters — original storybook faces in the avatar family (rounded shapes, warm fills, simple faces).
import type { ReactNode } from 'react';

export type Character = 'bramble' | 'pip' | 'zippy' | 'hoot';
export type FaceMood = 'neutral' | 'happy' | 'confused' | 'shocked';

const INK = '#2a2118';
const BLUSH = '#E8807A';

export const CHARACTER_NAME: Record<Character, string> = {
  bramble: 'Bramble',
  pip: 'Pip',
  zippy: 'Zippy',
  hoot: 'Professor Hoot',
};

interface Props {
  character: Character;
  mood?: FaceMood;
  size?: number;
  label?: string;
}

export function CharacterFace({ character, mood = 'neutral', size = 96, label }: Props) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} role="img" aria-label={label ?? `${CHARACTER_NAME[character]}, ${mood}`}>
      {BODY[character](mood)}
      {character === 'hoot' ? <OwlEyes mood={mood} /> : <Eyes mood={mood} y={character === 'zippy' ? 36 : 33} />}
      {character !== 'hoot' && <Mouth mood={mood} y={character === 'bramble' ? 44 : 43} />}
      {character !== 'hoot' && mood === 'happy' && (
        <>
          <circle cx="19" cy="40" r="3" fill={BLUSH} opacity="0.35" />
          <circle cx="45" cy="40" r="3" fill={BLUSH} opacity="0.35" />
        </>
      )}
      {mood === 'confused' && (
        <text x="51" y="16" fontSize="12" fontWeight="700" fill="#c98b1c" fontFamily="var(--font-geist-sans)">
          ?
        </text>
      )}
    </svg>
  );
}

const BODY: Record<Character, (m: FaceMood) => ReactNode> = {
  bramble: (m) => {
    const perk = m === 'happy' || m === 'shocked' ? -3 : 0;
    return (
      <g>
        <circle cx="16" cy={15 + perk} r="7" fill="#B8783C" />
        <circle cx="48" cy={15 + perk} r="7" fill="#B8783C" />
        <circle cx="16" cy={15 + perk} r="3.5" fill="#E9B97E" />
        <circle cx="48" cy={15 + perk} r="3.5" fill="#E9B97E" />
        <circle cx="32" cy="36" r="22" fill="#C98B4A" />
        <ellipse cx="32" cy="44" rx="10" ry="7.5" fill="#EBC79A" />
        <ellipse cx="32" cy="40" rx="3.4" ry="2.4" fill={INK} />
      </g>
    );
  },
  pip: () => (
    <g>
      {Array.from({ length: 11 }, (_, i) => {
        const a = Math.PI * (1.05 + (i / 10) * 0.9);
        const x = 32 + Math.cos(a) * 24;
        const y = 36 + Math.sin(a) * 24;
        const x2 = 32 + Math.cos(a) * 31;
        const y2 = 36 + Math.sin(a) * 31;
        return <path key={i} d={`M${x - 3} ${y} L${x2} ${y2} L${x + 3} ${y + 1} Z`} fill="#6E4A2E" />;
      })}
      <circle cx="32" cy="38" r="20" fill="#8A6040" />
      <ellipse cx="32" cy="41" rx="15" ry="14" fill="#F0D3A8" />
      <circle cx="32" cy="41" r="2.4" fill={INK} />
    </g>
  ),
  zippy: (m) => (
    <g transform={m === 'happy' ? 'rotate(-4 32 40)' : undefined}>
      <ellipse cx="23" cy="13" rx="5" ry="15" fill="#D9D0C2" transform="rotate(-10 23 13)" />
      <ellipse cx="41" cy="13" rx="5" ry="15" fill="#D9D0C2" transform="rotate(10 41 13)" />
      <ellipse cx="23" cy="14" rx="2.2" ry="10" fill="#F2B5B0" transform="rotate(-10 23 14)" />
      <ellipse cx="41" cy="14" rx="2.2" ry="10" fill="#F2B5B0" transform="rotate(10 41 14)" />
      <circle cx="32" cy="40" r="19" fill="#E6DED2" />
      <ellipse cx="32" cy="46" rx="8" ry="6" fill="#F6F1EA" />
      <path d="M30 42 h4 l-2 2 z" fill="#E28A86" />
    </g>
  ),
  hoot: (m) => (
    <g>
      <path d="M14 14 L20 24 L12 24 Z M50 14 L44 24 L52 24 Z" fill="#6B5240" />
      <circle cx="32" cy="36" r="23" fill="#8A6E52" />
      <ellipse cx="32" cy="38" rx="18" ry="15" fill="#E7D4B6" />
      <path d={m === 'shocked' ? 'M29 44 L35 44 L32 50 Z' : 'M29 43 L35 43 L32 48 Z'} fill="#E3A33B" />
      <path d="M14 52 Q32 62 50 52" stroke="#6B5240" strokeWidth="3" fill="none" strokeLinecap="round" />
    </g>
  ),
};

function Eyes({ mood, y }: { mood: FaceMood; y: number }) {
  if (mood === 'happy')
    return (
      <g stroke={INK} strokeWidth="2.2" fill="none" strokeLinecap="round">
        <path d={`M21 ${y + 1} q3 -4 6 0`} />
        <path d={`M37 ${y + 1} q3 -4 6 0`} />
      </g>
    );
  if (mood === 'shocked')
    return (
      <g fill="#fff" stroke={INK} strokeWidth="1.6">
        <circle cx="24" cy={y} r="4" />
        <circle cx="40" cy={y} r="4" />
        <circle cx="24" cy={y} r="1.4" fill={INK} />
        <circle cx="40" cy={y} r="1.4" fill={INK} />
      </g>
    );
  if (mood === 'confused')
    return (
      <g fill={INK}>
        <ellipse cx="24" cy={y} rx="2.2" ry="2.6" />
        <ellipse cx="40" cy={y + 0.5} rx="1.5" ry="1.8" />
        <path d={`M20 ${y - 6} l7 2`} stroke={INK} strokeWidth="1.8" strokeLinecap="round" />
      </g>
    );
  return (
    <g fill={INK}>
      <ellipse cx="24" cy={y} rx="2.2" ry="2.6" />
      <ellipse cx="40" cy={y} rx="2.2" ry="2.6" />
    </g>
  );
}

function Mouth({ mood, y }: { mood: FaceMood; y: number }) {
  const s = { stroke: INK, strokeWidth: 1.8, fill: 'none', strokeLinecap: 'round' as const };
  if (mood === 'happy') return <path d={`M27 ${y + 2} Q32 ${y + 8} 37 ${y + 2} Z`} fill={INK} />;
  if (mood === 'shocked') return <ellipse cx="32" cy={y + 4} rx="2.6" ry="3.2" fill={INK} />;
  if (mood === 'confused') return <path d={`M27 ${y + 4} q2.5 -2 5 0 t5 0`} {...s} />;
  return <path d={`M28 ${y + 3} Q32 ${y + 5} 36 ${y + 3}`} {...s} />;
}

function OwlEyes({ mood }: { mood: FaceMood }) {
  const r = mood === 'shocked' ? 8 : 7;
  const pupil = mood === 'shocked' ? 1.8 : mood === 'happy' ? 0 : 3;
  return (
    <g>
      {[23, 41].map((cx, i) => (
        <g key={cx}>
          <circle cx={cx} cy="32" r={r} fill="#fff" stroke="#3a3027" strokeWidth="2" />
          {mood === 'happy' ? (
            <path d={`M${cx - 4} 33 q4 -5 8 0`} stroke={INK} strokeWidth="2.2" fill="none" strokeLinecap="round" />
          ) : (
            <circle cx={cx + (mood === 'confused' && i === 1 ? 2 : 0)} cy="32" r={mood === 'confused' && i === 1 ? 1.8 : pupil} fill={INK} />
          )}
        </g>
      ))}
      <path d="M30 32 h4" stroke="#3a3027" strokeWidth="2" />
    </g>
  );
}
