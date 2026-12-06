'use client';
// Dr. Token: the Hot Seat quizmaster. Original design in the avatar family (rounded shapes, thick outlines,
// flat colours): a cream robot head, teal jacket, tiny coral bow tie, cue cards, an antenna that glows when he thinks.
// Each state swaps face + arm parts; Framer Motion moves the body. Reduced motion = expression only.
import { m as motion, useReducedMotion, type TargetAndTransition } from 'framer-motion';

export type HostState = 'intro' | 'asking' | 'waiting' | 'suspense' | 'correct' | 'wrong' | 'lifeline' | 'checkpoint' | 'final_win' | 'walk_away';

export const TOKEN = {
  ink: '#1d1b2e',
  head: '#f4ead5',
  jacket: '#2a9d8f',
  jacketDark: '#1f7a6f',
  bow: '#f0604d',
  card: '#fff8e6',
  glow: '#c7f064',
  cheek: '#f3a6a0',
  bolt: '#b9b2c9',
} as const;

const O = { stroke: TOKEN.ink, strokeWidth: 3.5, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
const THINKING: ReadonlySet<HostState> = new Set(['asking', 'waiting', 'suspense', 'lifeline']);

/* ---------- face ---------- */

function Brows({ s }: { s: HostState }) {
  // [left, right] as paths over eyes at (56,60) and (84,60)
  const b: Record<string, [string, string]> = {
    flat: ['M48 49 q8 -3 16 0', 'M76 49 q8 -3 16 0'],
    up: ['M48 44 q8 -5 16 0', 'M76 44 q8 -5 16 0'],
    furrow: ['M48 46 l16 5', 'M92 46 l-16 5'],
    sad: ['M48 50 l16 -5', 'M92 50 l-16 -5'],
    arch: ['M48 47 q8 -7 16 0', 'M76 47 q8 -7 16 0'],
    quirk: ['M48 49 q8 -3 16 0', 'M76 43 q8 -6 16 0'],
  };
  const pick =
    s === 'asking' || s === 'lifeline' ? b.up
    : s === 'suspense' ? b.furrow
    : s === 'wrong' ? b.sad
    : s === 'correct' || s === 'final_win' || s === 'checkpoint' || s === 'intro' ? b.arch
    : s === 'walk_away' ? b.quirk
    : b.flat;
  return (
    <g fill="none" {...O} strokeWidth={3.2}>
      <path d={pick[0]} />
      <path d={pick[1]} />
    </g>
  );
}

function Eyes({ s }: { s: HostState }) {
  if (s === 'correct' || s === 'final_win' || s === 'checkpoint')
    return (
      <g fill="none" {...O}>
        <path d="M50 62 q6 -7 12 0" />
        <path d="M78 62 q6 -7 12 0" />
      </g>
    );
  if (s === 'wrong')
    return (
      <g fill="none" {...O}>
        <path d="M50 58 l11 4 l-11 4" />
        <path d="M90 58 l-11 4 l11 4" />
      </g>
    );
  const look = s === 'waiting' ? 3 : 0; // glance toward the timer
  const wide = s === 'suspense' ? 7.5 : 6.5;
  return (
    <g>
      <ellipse cx="56" cy="61" rx="5.5" ry={wide} fill={TOKEN.ink} />
      {s === 'walk_away' ? (
        <path d="M78 62 q6 4 12 0" fill="none" {...O} />
      ) : (
        <ellipse cx="84" cy="61" rx="5.5" ry={wide} fill={TOKEN.ink} />
      )}
      <circle cx={54 + look} cy="58.5" r="1.8" fill="#fff" />
      {s !== 'walk_away' && <circle cx={82 + look} cy="58.5" r="1.8" fill="#fff" />}
    </g>
  );
}

function Mouth({ s, talk }: { s: HostState; talk: boolean }) {
  if (s === 'asking' || s === 'intro')
    return (
      <motion.ellipse
        cx="70"
        cy="80"
        rx="6"
        fill={TOKEN.ink}
        initial={{ ry: 2 }}
        animate={talk ? { ry: [2, 5, 1.5, 4.5, 2] } : { ry: 3 }}
        transition={talk ? { duration: 0.42, repeat: Infinity } : undefined}
      />
    );
  if (s === 'correct' || s === 'final_win' || s === 'checkpoint')
    return (
      <g>
        <path d="M58 76 h24 q0 13 -12 13 q-12 0 -12 -13 z" fill={TOKEN.ink} {...O} strokeWidth={3} />
        <path d="M63 84 q7 4 14 0" fill={TOKEN.bow} />
      </g>
    );
  if (s === 'wrong') return <path d="M59 82 q4 -4 8 0 t8 0 t8 0" fill="none" {...O} strokeWidth={3} />;
  if (s === 'suspense') return <circle cx="70" cy="81" r="3" fill={TOKEN.ink} />;
  if (s === 'lifeline') return <ellipse cx="70" cy="81" rx="4" ry="5" fill={TOKEN.ink} />;
  if (s === 'walk_away') return <path d="M61 79 q9 6 18 -2" fill="none" {...O} strokeWidth={3} />;
  return <path d="M61 78 q9 7 18 0" fill="none" {...O} strokeWidth={3} />;
}

/* ---------- arms ---------- */

function Cards({ x, y, r = 0 }: { x: number; y: number; r?: number }) {
  return (
    <g transform={`rotate(${r} ${x} ${y})`}>
      <rect x={x - 8} y={y - 13} width="17" height="23" rx="3" fill={TOKEN.card} {...O} strokeWidth={2.5} />
      <rect x={x - 11} y={y - 11} width="17" height="23" rx="3" fill={TOKEN.card} {...O} strokeWidth={2.5} />
      <path d={`M${x - 7} ${y - 5} h9 M${x - 7} ${y} h9 M${x - 7} ${y + 5} h6`} {...O} strokeWidth={1.6} />
    </g>
  );
}

const sleeve = { fill: 'none', stroke: TOKEN.jacketDark, strokeWidth: 9, strokeLinecap: 'round' as const };
const hand = (x: number, y: number) => <circle cx={x} cy={y} r="6" fill={TOKEN.head} {...O} strokeWidth={2.8} />;
const arm = (d: string) => (
  <>
    <path d={d} {...O} strokeWidth={12} fill="none" />
    <path d={d} {...sleeve} />
  </>
);

/** Viewer-left arm: holds the cue cards. */
function CardArm({ s }: { s: HostState }) {
  if (s === 'suspense')
    return (
      <g>
        {arm('M42 108 Q48 126 64 122')}
        {hand(66, 120)}
      </g>
    );
  if (s === 'correct' || s === 'final_win')
    return (
      <g>
        {arm('M42 106 Q28 94 26 76')}
        {hand(26, 72)}
        <path d="M23 66 v-7" {...O} strokeWidth={4} />
      </g>
    );
  if (s === 'wrong')
    return (
      <g>
        {arm('M42 108 Q36 126 40 138')}
        {hand(40, 140)}
        <Cards x={40} y={140} r={-20} />
      </g>
    );
  const raised = s === 'asking';
  return (
    <g>
      {arm(raised ? 'M42 108 Q30 118 34 104' : 'M42 108 Q30 124 34 132')}
      {raised ? (
        <motion.g animate={{ rotate: [0, -8, 0] }} transition={{ duration: 0.6, repeat: Infinity, repeatDelay: 0.8 }} style={{ originX: '34px', originY: '104px' }}>
          <Cards x={33} y={96} r={-8} />
          {hand(34, 104)}
        </motion.g>
      ) : (
        <>
          <Cards x={32} y={126} r={-6} />
          {hand(34, 132)}
        </>
      )}
    </g>
  );
}

/** Viewer-right arm: gestures. */
function GestureArm({ s }: { s: HostState }) {
  switch (s) {
    case 'intro':
      return (
        <g>
          {arm('M98 108 Q114 112 124 106')}
          <ellipse cx="128" cy="105" rx="7" ry="5" fill={TOKEN.head} {...O} strokeWidth={2.8} />
        </g>
      );
    case 'lifeline':
      return (
        <g>
          {arm('M98 106 Q114 92 122 72')}
          {hand(124, 68)}
          <path d="M126 64 l7 -10" {...O} strokeWidth={4} />
        </g>
      );
    case 'checkpoint':
      return (
        <g>
          {arm('M98 106 Q112 92 112 72')}
          <g transform="rotate(8 116 46)">
            <rect x="96" y="30" width="44" height="30" rx="6" fill={TOKEN.glow} {...O} strokeWidth={3} />
            <text x="118" y="51" textAnchor="middle" fontFamily="var(--font-geist-sans), system-ui" fontWeight="900" fontSize="14" fill={TOKEN.ink}>
              Safe!
            </text>
          </g>
          {hand(112, 68)}
        </g>
      );
    case 'suspense':
      return (
        <g>
          {arm('M98 108 Q92 126 76 122')}
          {hand(74, 120)}
          <path d="M68 112 l2 -6 l2 6" {...O} strokeWidth={2.5} fill="none" />
        </g>
      );
    case 'correct':
    case 'final_win':
      return (
        <g>
          {arm('M98 106 Q112 94 114 76')}
          {hand(114, 72)}
          <path d="M117 66 v-7" {...O} strokeWidth={4} />
        </g>
      );
    case 'wrong':
      return (
        <g>
          {arm('M98 108 Q96 124 82 118')}
          {hand(80, 116)}
        </g>
      );
    case 'walk_away':
      return (
        <g>
          {arm('M98 106 Q118 86 104 44')}
          {hand(102, 40)}
        </g>
      );
    default:
      return (
        <g>
          {arm('M98 108 Q110 124 106 132')}
          {hand(106, 134)}
        </g>
      );
  }
}

/* ---------- body motion ---------- */

function bodyMotion(s: HostState): TargetAndTransition {
  switch (s) {
    case 'intro':
      return { x: [-170, 0, 0, 0], rotate: [0, 0, 14, 0], transition: { duration: 1.8, times: [0, 0.5, 0.7, 1], ease: 'easeOut' } };
    case 'asking':
      return { rotate: 3, y: 2, transition: { type: 'spring', stiffness: 200, damping: 14 } };
    case 'waiting':
      return { rotate: 0, y: [0, -2, 0], transition: { duration: 1.6, repeat: Infinity } };
    case 'suspense':
      return { scale: 1.06, y: 5, rotate: 0, transition: { duration: 0.4 } };
    case 'correct':
      return { scaleX: [1, -1, 1], y: [0, -10, 0], transition: { duration: 0.7 } };
    case 'wrong':
      return { x: [0, -4, 4, -3, 3, 0], transition: { duration: 1.2 } };
    case 'lifeline':
      return { rotate: -4, x: 4, transition: { type: 'spring', stiffness: 260, damping: 12 } };
    case 'checkpoint':
      return { y: [0, -8, 0, -5, 0], transition: { duration: 0.9 } };
    case 'final_win':
      return { y: [0, -14, 0, -10, 0], rotate: [0, -4, 4, 0, 0], transition: { duration: 1.2 } };
    case 'walk_away':
      return { rotate: [0, 6, 0], transition: { duration: 0.9 } };
  }
}

const FLYING = [
  { x: -40, r: -40, d: 0 },
  { x: 0, r: 25, d: 0.08 },
  { x: 38, r: 60, d: 0.16 },
];

interface DrTokenProps {
  state: HostState;
  size?: number;
  /** Mouth moves (question typing out). */
  talking?: boolean;
  className?: string;
}

export function DrToken({ state, size = 180, talking = false, className }: DrTokenProps) {
  const reduce = useReducedMotion();
  const thinking = THINKING.has(state);
  return (
    <svg viewBox="0 0 140 180" width={size} height={(size * 180) / 140} role="img" aria-label={`Dr. Token, ${state.replace('_', ' ')}`} className={className} overflow="visible">
      <ellipse cx="70" cy="174" rx="34" ry="5" fill="#000" opacity="0.25" />
      <motion.g key={state} animate={reduce ? undefined : bodyMotion(state)} style={{ originX: '70px', originY: '170px' }}>
        {/* legs */}
        <path d="M58 150 v16 M82 150 v16" {...O} strokeWidth={6} />
        <ellipse cx="55" cy="168" rx="8" ry="4.5" fill={TOKEN.ink} />
        <ellipse cx="85" cy="168" rx="8" ry="4.5" fill={TOKEN.ink} />
        {/* jacket */}
        <path d="M44 100 Q44 94 52 94 H88 Q96 94 96 100 L101 146 Q101 154 93 154 H47 Q39 154 39 146 Z" fill={TOKEN.jacket} {...O} />
        <path d="M58 94 L70 120 L82 94 Z" fill="#fff" {...O} strokeWidth={2.5} />
        <path d="M70 120 V150" {...O} strokeWidth={2} />
        <circle cx="74" cy="132" r="1.8" fill={TOKEN.ink} />
        <circle cx="74" cy="142" r="1.8" fill={TOKEN.ink} />
        {/* bow tie */}
        <path d="M70 100 L60 94 V106 Z M70 100 L80 94 V106 Z" fill={TOKEN.bow} {...O} strokeWidth={2.5} />
        <circle cx="70" cy="100" r="2.6" fill={TOKEN.bow} {...O} strokeWidth={2} />
        {/* antenna */}
        <path d="M70 34 V20" {...O} strokeWidth={3} />
        {thinking && (
          <motion.circle
            cx="70"
            cy="15"
            r="10"
            fill={TOKEN.glow}
            initial={{ opacity: 0.2 }}
            animate={reduce ? { opacity: 0.45 } : { opacity: [0.15, 0.6, 0.15] }}
            transition={{ duration: state === 'suspense' ? 0.6 : 1.4, repeat: Infinity }}
          />
        )}
        <circle cx="70" cy="15" r="5" fill={thinking ? TOKEN.glow : TOKEN.bolt} {...O} strokeWidth={2.5} />
        {/* head */}
        <circle cx="33" cy="64" r="4.5" fill={TOKEN.bolt} {...O} strokeWidth={2.5} />
        <circle cx="107" cy="64" r="4.5" fill={TOKEN.bolt} {...O} strokeWidth={2.5} />
        <rect x="34" y="34" width="72" height="62" rx="24" fill={TOKEN.head} {...O} />
        <circle cx="46" cy="75" r="4.5" fill={TOKEN.cheek} opacity="0.7" />
        <circle cx="94" cy="75" r="4.5" fill={TOKEN.cheek} opacity="0.7" />
        <Brows s={state} />
        <Eyes s={state} />
        <Mouth s={state} talk={talking && !reduce} />
        {/* arms on top of the jacket */}
        <CardArm s={state} />
        <GestureArm s={state} />
      </motion.g>
      {state === 'final_win' &&
        !reduce &&
        FLYING.map((c, i) => (
          <motion.g key={i} initial={{ x: 0, y: 0, rotate: 0, opacity: 1 }} animate={{ x: c.x, y: -90, rotate: c.r, opacity: 0 }} transition={{ duration: 1.3, delay: c.d, ease: 'easeOut' }}>
            <rect x="60" y="70" width="17" height="23" rx="3" fill={TOKEN.card} {...O} strokeWidth={2.5} />
          </motion.g>
        ))}
    </svg>
  );
}
