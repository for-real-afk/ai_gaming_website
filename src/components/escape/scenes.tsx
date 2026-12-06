// Room backgrounds (atmosphere only, never part of the puzzle). 16:9, flat 70s cartoon, thick outlines, film grain.
// Animated bits use CSS classes (lab-flicker / lab-blink / lab-fog / lab-float) that switch off for reduced motion.
import type { ReactNode } from 'react';
import { NIGHT } from './characters';

const OUT = { stroke: NIGHT.ink, strokeWidth: 6, strokeLinejoin: 'round' as const };
const W = 1600;
const H = 900;

/* ---------- shared pieces ---------- */

function Atmosphere({ id }: { id: string }) {
  return (
    <>
      <defs>
        <filter id={`grain-${id}`}>
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" stitchTiles="stitch" />
          <feColorMatrix type="saturate" values="0" />
        </filter>
      </defs>
      <g className="lab-fog" opacity="0.5">
        <ellipse cx="300" cy="860" rx="420" ry="60" fill={NIGHT.cream} opacity="0.08" />
        <ellipse cx="900" cy="880" rx="520" ry="70" fill={NIGHT.cream} opacity="0.07" />
        <ellipse cx="1400" cy="850" rx="360" ry="50" fill={NIGHT.lime} opacity="0.05" />
      </g>
      <rect width={W} height={H} filter={`url(#grain-${id})`} opacity="0.07" />
    </>
  );
}

function Scene({ id, label, className, children }: { id: string; label: string; className?: string; children: ReactNode }) {
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={className} preserveAspectRatio="xMidYMid slice" role="img" aria-label={label}>
      {children}
      <Atmosphere id={id} />
    </svg>
  );
}

const Wall = ({ fill = NIGHT.purple, stripe = NIGHT.purpleLight }: { fill?: string; stripe?: string | null }) => (
  <>
    <rect width={W} height={H} fill={fill} />
    {stripe && Array.from({ length: 16 }, (_, i) => <rect key={i} x={i * 100 + 40} y="0" width="20" height="620" fill={stripe} opacity="0.22" />)}
  </>
);

const Floor = ({ y = 620, fill = '#173f3e', line = '#0f2c2c' }: { y?: number; fill?: string; line?: string }) => (
  <g>
    <rect y={y} width={W} height={H - y} fill={fill} />
    {Array.from({ length: 9 }, (_, i) => (
      <path key={i} d={`M${i * 200 - 100} ${H} L${i * 200 + 40} ${y}`} stroke={line} strokeWidth="4" />
    ))}
    <path d={`M0 ${y + 100} H${W} M0 ${y + 190} H${W}`} stroke={line} strokeWidth="4" />
  </g>
);

const Moon = ({ cx, cy, r }: { cx: number; cy: number; r: number }) => (
  <>
    <circle cx={cx} cy={cy} r={r} fill={NIGHT.cream} />
    <circle cx={cx + r * 0.32} cy={cy - r * 0.22} r={r * 0.2} fill="#e2d6ad" />
  </>
);

const Eyes = ({ x, y, gap = 34, r = 9 }: { x: number; y: number; gap?: number; r?: number }) => (
  <g className="lab-blink">
    <ellipse cx={x} cy={y} rx={r} ry={r * 0.6} fill={NIGHT.lime} />
    <ellipse cx={x + gap} cy={y} rx={r} ry={r * 0.6} fill={NIGHT.lime} />
  </g>
);

const Flame = ({ x, y }: { x: number; y: number }) => (
  <g className="lab-flicker">
    <ellipse cx={x} cy={y - 14} rx="40" ry="40" fill={NIGHT.cream} opacity="0.08" />
    <path d={`M${x} ${y - 26} q10 14 0 24 q-10 -10 0 -24 z`} fill="#f2c14e" stroke={NIGHT.ink} strokeWidth="2.5" />
  </g>
);

const arch = (cx: number, bottom: number, w: number, h: number) => `M${cx - w / 2} ${bottom} V${bottom - h + w / 2} a${w / 2} ${w / 2} 0 0 1 ${w} 0 V${bottom} Z`;

/* ---------- 1 · The Lobby ---------- */

export function LobbyScene({ className }: { className?: string }) {
  return (
    <Scene id="lobby" label="The Lobby: a dusty reception hall at midnight" className={className}>
      <Wall />
      <rect y="590" width={W} height="30" fill="#22152f" {...OUT} />
      <Floor />
      {/* arched window + moonbeam */}
      <path d="M150 560 V260 a140 140 0 0 1 280 0 V560 Z" fill="#120b20" {...OUT} />
      <Moon cx={362} cy={270} r={52} />
      <path d="M290 160 V560 M150 380 H430" stroke={NIGHT.ink} strokeWidth="10" />
      <path d="M150 560 L430 560 L700 900 L-40 900 Z" fill={NIGHT.cream} opacity="0.06" />
      {/* crooked portrait */}
      <g transform="rotate(-6 640 300)">
        <rect x="560" y="200" width="160" height="200" fill="#5a3a24" {...OUT} />
        <rect x="580" y="220" width="120" height="160" fill={NIGHT.teal} />
        <circle cx="640" cy="290" r="30" fill="#2b6f6a" />
        <Eyes x={630} y={284} gap={20} r={4} />
      </g>
      {/* hanging lamp */}
      <path d="M1000 0 V120" stroke={NIGHT.ink} strokeWidth="5" />
      <g className="lab-flicker">
        <ellipse cx="1000" cy="300" rx="260" ry="200" fill={NIGHT.cream} opacity="0.06" />
      </g>
      <path d="M950 120 H1050 L1080 170 H920 Z" fill="#3b2650" {...OUT} />
      <circle cx="1000" cy="178" r="12" fill={NIGHT.cream} className="lab-flicker" />
      {/* reception desk + CRT */}
      <rect x="860" y="500" width="380" height="200" fill="#3b2650" {...OUT} />
      <rect x="860" y="500" width="380" height="30" fill="#4a3466" {...OUT} />
      <rect x="930" y="400" width="130" height="105" rx="12" fill="#b9b1a0" {...OUT} />
      <rect x="948" y="416" width="94" height="70" rx="8" fill="#0d1a10" />
      <text x="958" y="452" fontFamily="monospace" fontSize="18" fill={NIGHT.lime}>&gt; HELLO?</text>
      <rect x="1120" y="470" width="60" height="32" fill={NIGHT.cream} {...OUT} strokeWidth={4} />
      {/* chained exit */}
      <rect x="1340" y="250" width="200" height="370" fill="#4a2f1e" {...OUT} />
      <rect x="1365" y="280" width="150" height="130" fill="#3a2416" {...OUT} strokeWidth={4} />
      <rect x="1365" y="440" width="150" height="150" fill="#3a2416" {...OUT} strokeWidth={4} />
      <path d="M1350 420 L1530 470 M1350 470 L1530 420" stroke="#8a8a8a" strokeWidth="8" />
      <rect x="1420" y="430" width="40" height="34" rx="6" fill="#c9a227" {...OUT} strokeWidth={4} />
      <rect x="1380" y="210" width="120" height="34" fill="#22152f" {...OUT} strokeWidth={4} />
      <text x="1440" y="234" textAnchor="middle" fontSize="20" fontWeight="700" fill="#e4572e" opacity="0.7">EXIT</text>
      {/* eyes in the corner */}
      <rect x="0" y="620" width="160" height="200" fill="#0c0714" opacity="0.7" />
      <Eyes x={60} y={700} />
    </Scene>
  );
}

/* ---------- 2 · Hall of Echoes ---------- */

function HallScene({ className }: { className?: string }) {
  const arches = [0, 1, 2, 3, 4];
  return (
    <Scene id="hall" label="Hall of Echoes: a corridor of arches fading into the dark" className={className}>
      <Wall fill="#231633" stripe={null} />
      {arches.map((i) => {
        const s = 1 - i * 0.17;
        return <path key={i} d={arch(800, 640 - i * 38, 900 * s, 620 * s)} fill={['#2f1f44', '#281a3a', '#211531', '#1a1028', '#120b20'][i]} {...OUT} strokeWidth={6 - i} />;
      })}
      {/* echo rings */}
      <g fill="none" stroke={NIGHT.lime} strokeWidth="3" className="lab-flicker">
        {[90, 150, 220].map((r, i) => (
          <circle key={r} cx="800" cy="360" r={r} opacity={0.18 - i * 0.05} />
        ))}
      </g>
      {/* floor + carpet runner */}
      <rect y="640" width={W} height="10" fill={NIGHT.ink} />
      <Floor y={650} fill="#1a2f36" line="#12222a" />
      <path d="M560 900 L760 650 L840 650 L1040 900 Z" fill="#5a1f36" {...OUT} />
      <path d="M600 900 L770 665 M1000 900 L830 665" stroke="#c9a227" strokeWidth="4" opacity="0.6" />
      {/* sconces */}
      {[180, 1420].map((x) => (
        <g key={x}>
          <rect x={x - 18} y="300" width="36" height="60" rx="6" fill="#8a6a2e" {...OUT} strokeWidth={4} />
          <Flame x={x} y={300} />
        </g>
      ))}
      <Eyes x={770} y={420} gap={60} r={8} />
    </Scene>
  );
}

/* ---------- 3 · The Library ---------- */

const BOOK_COLORS = ['#7a2e3b', '#2b6f6a', '#c9a227', '#4a3466', '#3f8f86', '#8a4a2e', '#5a6e2e'];

function Shelf({ x, w }: { x: number; w: number }) {
  return (
    <g>
      <rect x={x} y="80" width={w} height="560" fill="#3a2416" {...OUT} />
      {[0, 1, 2, 3, 4].map((row) => {
        const y = 100 + row * 108;
        let bx = x + 14;
        const books: ReactNode[] = [];
        for (let k = 0; bx < x + w - 30; k++) {
          const bw = 18 + ((row * 7 + k * 13) % 16);
          const bh = 70 + ((row * 11 + k * 5) % 22);
          books.push(<rect key={k} x={bx} y={y + 88 - bh} width={bw} height={bh} fill={BOOK_COLORS[(row + k * 3) % BOOK_COLORS.length]} stroke={NIGHT.ink} strokeWidth="3" />);
          bx += bw + 2;
        }
        return (
          <g key={row}>
            {books}
            <rect x={x} y={y + 88} width={w} height="12" fill="#5a3a24" {...OUT} strokeWidth={4} />
          </g>
        );
      })}
    </g>
  );
}

function LibraryScene({ className }: { className?: string }) {
  return (
    <Scene id="library" label="The Library: towering bookshelves and a floating book" className={className}>
      <Wall fill="#2a1b3d" />
      <Floor fill="#3a2a1c" line="#2a1d12" />
      {/* tall window */}
      <path d={arch(800, 560, 260, 440)} fill="#120b20" {...OUT} />
      <Moon cx={840} cy={240} r={50} />
      <path d="M800 140 V560 M670 380 H930" stroke={NIGHT.ink} strokeWidth="9" />
      <Shelf x={20} w={420} />
      <Shelf x={1160} w={420} />
      {/* ladder */}
      <g stroke="#8a6a2e" strokeWidth="10">
        <path d="M1180 640 L1250 150 M1250 640 L1320 150" />
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <path key={i} d={`M${1188 + i * 10} ${590 - i * 80} H${1258 + i * 10}`} />
        ))}
      </g>
      {/* reading table + banker lamp */}
      <rect x="620" y="600" width="360" height="30" fill="#5a3a24" {...OUT} />
      <path d="M650 630 V760 M950 630 V760" stroke={NIGHT.ink} strokeWidth="14" />
      <g className="lab-flicker">
        <ellipse cx="860" cy="600" rx="160" ry="40" fill={NIGHT.lime} opacity="0.12" />
      </g>
      <path d="M820 560 Q860 520 900 560 Z" fill={NIGHT.teal} {...OUT} strokeWidth={4} />
      <path d="M860 560 V600" stroke={NIGHT.ink} strokeWidth="6" />
      {/* floating open book */}
      <g className="lab-float">
        <path d="M560 420 Q610 400 660 420 L660 470 Q610 450 560 470 Z" fill={NIGHT.cream} {...OUT} strokeWidth={4} />
        <path d="M660 420 Q710 400 760 420 L760 470 Q710 450 660 470 Z" fill={NIGHT.cream} {...OUT} strokeWidth={4} />
        <path d="M580 430 h60 M580 445 h50 M680 430 h60 M680 445 h50" stroke={NIGHT.purpleLight} strokeWidth="3" />
      </g>
      <Eyes x={300} y={520} gap={26} r={6} />
    </Scene>
  );
}

/* ---------- 4 · Portrait Hall ---------- */

function Portrait({ x, y, w, h, tilt, bg }: { x: number; y: number; w: number; h: number; tilt: number; bg: string }) {
  return (
    <g transform={`rotate(${tilt} ${x + w / 2} ${y + h / 2})`}>
      <rect x={x} y={y} width={w} height={h} fill="#8a6a2e" {...OUT} />
      <rect x={x + 16} y={y + 16} width={w - 32} height={h - 32} fill={bg} />
      <ellipse cx={x + w / 2} cy={y + h * 0.42} rx={w * 0.2} ry={h * 0.17} fill="#c9b48a" opacity="0.85" />
      <path d={`M${x + w * 0.25} ${y + h - 16} Q${x + w / 2} ${y + h * 0.58} ${x + w * 0.75} ${y + h - 16}`} fill={NIGHT.ink} opacity="0.7" />
      <Eyes x={x + w / 2 - 12} y={y + h * 0.4} gap={24} r={4.5} />
    </g>
  );
}

function PortraitScene({ className }: { className?: string }) {
  return (
    <Scene id="portrait" label="Portrait Hall: old paintings whose eyes follow you" className={className}>
      <Wall fill="#2d1838" stripe="#5a2f4a" />
      {/* wainscoting */}
      <rect y="470" width={W} height="160" fill="#3a2416" {...OUT} />
      {Array.from({ length: 8 }, (_, i) => (
        <rect key={i} x={40 + i * 200} y="495" width="160" height="110" fill="#4a2f1e" {...OUT} strokeWidth={3} />
      ))}
      <Floor y={630} fill="#2a1a14" line="#1c110d" />
      <path d="M520 900 L700 630 L900 630 L1080 900 Z" fill="#7a1f2e" {...OUT} />
      <Portrait x={70} y={140} w={200} h={260} tilt={-3} bg={NIGHT.teal} />
      <Portrait x={330} y={90} w={170} h={220} tilt={4} bg="#4a3466" />
      <Portrait x={1100} y={90} w={170} h={220} tilt={-5} bg="#5a3a24" />
      <Portrait x={1330} y={140} w={200} h={260} tilt={2} bg={NIGHT.teal} />
      {/* chandelier */}
      <path d="M800 0 V90" stroke={NIGHT.ink} strokeWidth="5" />
      <path d="M700 110 Q800 170 900 110" fill="none" stroke="#c9a227" strokeWidth="8" />
      {[700, 750, 800, 850, 900].map((x) => (
        <Flame key={x} x={x} y={112 + (x === 800 ? 26 : x === 750 || x === 850 ? 18 : 0)} />
      ))}
    </Scene>
  );
}

/* ---------- 5 · Server Basement ---------- */

function Rack({ x }: { x: number }) {
  return (
    <g>
      <rect x={x} y="230" width="170" height="420" rx="8" fill="#1c2630" {...OUT} />
      {Array.from({ length: 9 }, (_, i) => (
        <g key={i}>
          <rect x={x + 14} y={250 + i * 44} width="142" height="34" rx="4" fill="#2b3946" stroke={NIGHT.ink} strokeWidth="3" />
          <circle cx={x + 32} cy={267 + i * 44} r="5" fill={i % 3 === 0 ? '#ff5a4a' : NIGHT.lime} className={i % 2 ? 'lab-flicker' : undefined} />
          <circle cx={x + 50} cy={267 + i * 44} r="5" fill={NIGHT.lime} opacity="0.6" />
          <path d={`M${x + 80} ${267 + i * 44} h60`} stroke="#0f161d" strokeWidth="6" />
        </g>
      ))}
    </g>
  );
}

function BasementScene({ className }: { className?: string }) {
  return (
    <Scene id="basement" label="Server Basement: humming racks, pipes and blinking lights" className={className}>
      <rect width={W} height={H} fill="#10282a" />
      {/* bricks */}
      {Array.from({ length: 12 }, (_, r) =>
        Array.from({ length: 17 }, (_, c) => <rect key={`${r}-${c}`} x={c * 100 - (r % 2) * 50} y={r * 52} width="96" height="48" fill="#173537" opacity="0.6" />),
      )}
      {/* pipes */}
      <path d="M0 110 H1600 M0 150 H1600" stroke="#5a6e74" strokeWidth="22" />
      <path d="M0 110 H1600 M0 150 H1600" stroke={NIGHT.ink} strokeWidth="26" opacity="0.3" />
      <path d="M1260 150 V320 Q1260 360 1300 360 H1600" fill="none" stroke="#5a6e74" strokeWidth="22" />
      {/* high barred window */}
      <rect x="120" y="190" width="200" height="90" fill="#0a1214" {...OUT} />
      <Moon cx={250} cy={235} r={28} />
      <path d="M160 190 V280 M200 190 V280 M240 190 V280 M280 190 V280" stroke={NIGHT.ink} strokeWidth="7" />
      <Floor y={650} fill="#0d1f20" line="#081415" />
      {[420, 620, 980, 1180].map((x) => (
        <Rack key={x} x={x} />
      ))}
      {/* drooping cables */}
      <path d="M590 300 Q620 420 650 300 M1150 300 Q1180 440 1210 300" fill="none" stroke="#e4572e" strokeWidth="6" />
      <path d="M760 640 Q880 700 980 640" fill="none" stroke={NIGHT.tealLight} strokeWidth="6" />
      {/* puddle reflection */}
      <ellipse cx="820" cy="790" rx="220" ry="34" fill={NIGHT.tealLight} opacity="0.25" />
      <ellipse cx="820" cy="790" rx="120" ry="12" fill={NIGHT.lime} opacity="0.12" className="lab-flicker" />
      <Eyes x={1440} y={560} />
    </Scene>
  );
}

/* ---------- 6 · Clock Tower ---------- */

function Gear({ cx, cy, r, teeth = 10 }: { cx: number; cy: number; r: number; teeth?: number }) {
  return (
    <g>
      {Array.from({ length: teeth }, (_, i) => (
        <rect key={i} x={cx - r * 0.16} y={cy - r - r * 0.22} width={r * 0.32} height={r * 0.4} fill="#8a6a2e" stroke={NIGHT.ink} strokeWidth="3" transform={`rotate(${(360 / teeth) * i} ${cx} ${cy})`} />
      ))}
      <circle cx={cx} cy={cy} r={r} fill="#a07c34" {...OUT} strokeWidth={4} />
      <circle cx={cx} cy={cy} r={r * 0.3} fill="#5a3a24" {...OUT} strokeWidth={3} />
    </g>
  );
}

function ClockScene({ className }: { className?: string }) {
  return (
    <Scene id="clock" label="Clock Tower: a giant clock frozen at midnight among the gears" className={className}>
      <Wall fill="#22162f" stripe={null} />
      {/* beams */}
      <path d="M0 80 H1600 M0 600 H1600" stroke="#4a2f1e" strokeWidth="40" />
      <path d="M120 0 V900 M1480 0 V900" stroke="#4a2f1e" strokeWidth="44" />
      <path d="M120 80 L520 600 M1480 80 L1080 600" stroke="#3a2416" strokeWidth="30" />
      <Gear cx={270} cy={300} r={110} teeth={12} />
      <Gear cx={400} cy={480} r={70} teeth={9} />
      <Gear cx={1330} cy={320} r={95} teeth={11} />
      <Gear cx={1220} cy={500} r={60} teeth={8} />
      {/* clock face (seen from behind, glowing) */}
      <circle cx="800" cy="320" r="270" fill="#3a2416" {...OUT} strokeWidth={8} />
      <circle cx="800" cy="320" r="236" fill={NIGHT.cream} opacity="0.9" {...OUT} />
      {Array.from({ length: 12 }, (_, i) => (
        <rect key={i} x="794" y="100" width="12" height={i % 3 === 0 ? 40 : 22} fill={NIGHT.ink} transform={`rotate(${i * 30} 800 320)`} />
      ))}
      <path d="M800 320 L800 150 M800 320 L790 200" stroke={NIGHT.ink} strokeWidth="14" strokeLinecap="round" />
      <circle cx="800" cy="320" r="16" fill={NIGHT.ink} />
      {/* pendulum */}
      <path d="M800 590 V780" stroke="#8a6a2e" strokeWidth="10" />
      <circle cx="800" cy="800" r="40" fill="#c9a227" {...OUT} />
      <Floor y={760} fill="#2a1a14" line="#1c110d" />
      <Eyes x={150} y={700} />
    </Scene>
  );
}

/* ---------- 7 · The Attic ---------- */

function AtticScene({ className }: { className?: string }) {
  return (
    <Scene id="attic" label="The Attic: slanted beams, sheet-covered furniture and cobwebs" className={className}>
      <rect width={W} height={H} fill="#1d1428" />
      {/* roof slopes */}
      <path d="M0 0 L620 0 L0 560 Z" fill="#3a2416" {...OUT} />
      <path d="M1600 0 L980 0 L1600 560 Z" fill="#3a2416" {...OUT} />
      {[120, 260, 400].map((y) => (
        <path key={y} d={`M0 ${y} L${620 - y * 1.1} ${y * 0.1}`} stroke="#5a3a24" strokeWidth="12" />
      ))}
      {[120, 260, 400].map((y) => (
        <path key={`r${y}`} d={`M1600 ${y} L${980 + y * 1.1} ${y * 0.1}`} stroke="#5a3a24" strokeWidth="12" />
      ))}
      {/* round window */}
      <circle cx="800" cy="230" r="130" fill="#0c0714" {...OUT} strokeWidth={10} />
      <Moon cx={840} cy={210} r={56} />
      <path d="M670 230 H930 M800 100 V360" stroke={NIGHT.ink} strokeWidth="10" />
      <path d="M800 360 L560 900 L1040 900 Z" fill={NIGHT.cream} opacity="0.05" />
      {/* floorboards */}
      <rect y="640" width={W} height="260" fill="#2e2016" />
      {Array.from({ length: 8 }, (_, i) => (
        <path key={i} d={`M0 ${660 + i * 34} H1600`} stroke="#1f150e" strokeWidth="4" />
      ))}
      {/* sheet-covered furniture */}
      <path d="M200 650 Q210 470 330 470 Q450 470 460 650 Q400 630 330 660 Q260 630 200 650 Z" fill={NIGHT.cream} opacity="0.85" {...OUT} />
      <path d="M1120 650 Q1120 420 1240 400 Q1380 420 1400 650 Q1330 620 1260 660 Q1190 620 1120 650 Z" fill={NIGHT.cream} opacity="0.8" {...OUT} />
      <Eyes x={1225} y={500} gap={30} r={6} />
      {/* trunk */}
      <rect x="560" y="600" width="200" height="110" rx="12" fill="#5a3a24" {...OUT} />
      <rect x="640" y="630" width="40" height="30" rx="4" fill="#c9a227" {...OUT} strokeWidth={3} />
      {/* cobwebs */}
      <g stroke={NIGHT.cream} strokeWidth="2" opacity="0.4" fill="none">
        <path d="M620 0 Q640 60 700 70 M620 0 L700 70 M650 0 Q660 40 700 40" />
        <path d="M980 0 Q960 60 900 70 M980 0 L900 70 M950 0 Q940 40 900 40" />
      </g>
      {/* bat */}
      <path d="M1000 160 q20 -20 40 0 q10 -10 20 0 q10 -10 20 0 q20 -20 40 0 q-30 0 -60 20 q-30 -20 -60 -20 z" fill={NIGHT.ink} className="lab-float" />
    </Scene>
  );
}

/* ---------- 8 · The Vault ---------- */

function VaultScene({ className }: { className?: string }) {
  return (
    <Scene id="vault" label="The Vault: a giant round door with three glowing keyholes" className={className}>
      <rect width={W} height={H} fill="#16202a" />
      {/* riveted steel panels */}
      {Array.from({ length: 4 }, (_, r) =>
        Array.from({ length: 6 }, (_, c) => (
          <g key={`${r}-${c}`}>
            <rect x={c * 270 - 20} y={r * 170} width="260" height="160" fill="#1f2c38" stroke="#0d141b" strokeWidth="5" />
            <circle cx={c * 270} cy={r * 170 + 16} r="5" fill="#5a6e74" />
            <circle cx={c * 270 + 220} cy={r * 170 + 16} r="5" fill="#5a6e74" />
          </g>
        )),
      )}
      <Floor y={680} fill="#10181f" line="#0a0f14" />
      {/* gold glow */}
      <g className="lab-flicker">
        <circle cx="800" cy="390" r="380" fill="#c9a227" opacity="0.1" />
      </g>
      {/* vault door */}
      <circle cx="800" cy="390" r="300" fill="#5a6e74" {...OUT} strokeWidth={10} />
      <circle cx="800" cy="390" r="250" fill="#7a8e94" {...OUT} />
      <circle cx="800" cy="390" r="190" fill="#5a6e74" {...OUT} strokeWidth={4} />
      {Array.from({ length: 16 }, (_, i) => (
        <circle key={i} cx={800 + 275 * Math.cos((i * Math.PI) / 8)} cy={390 + 275 * Math.sin((i * Math.PI) / 8)} r="9" fill="#3a4a50" stroke={NIGHT.ink} strokeWidth="3" />
      ))}
      {/* wheel handle */}
      <g stroke={NIGHT.ink} strokeWidth="5">
        <circle cx="800" cy="390" r="90" fill="none" stroke="#c9a227" strokeWidth="16" />
        {[0, 60, 120].map((a) => (
          <path key={a} d="M710 390 H890" stroke="#c9a227" strokeWidth="14" transform={`rotate(${a} 800 390)`} />
        ))}
        <circle cx="800" cy="390" r="28" fill="#c9a227" />
      </g>
      {/* three keyholes: one per chapter */}
      {[560, 800, 1040].map((x, i) => (
        <g key={x}>
          <circle cx={x} cy={i === 1 ? 640 : 610} r="34" fill="#0c0714" {...OUT} strokeWidth={5} />
          <path d={`M${x} ${(i === 1 ? 640 : 610) - 14} a10 10 0 1 1 0.1 0 l8 26 h-16 z`} fill={NIGHT.lime} className="lab-flicker" />
          <text x={x} y={(i === 1 ? 640 : 610) + 58} textAnchor="middle" fontSize="18" fontWeight="700" fill={NIGHT.cream} opacity="0.7">
            {i + 1}
          </text>
        </g>
      ))}
      {/* chains */}
      <path d="M0 250 Q300 330 500 300 M1600 250 Q1300 330 1100 300" fill="none" stroke="#8a8a8a" strokeWidth="10" strokeDasharray="22 10" />
    </Scene>
  );
}

const SCENES = [LobbyScene, HallScene, LibraryScene, PortraitScene, BasementScene, ClockScene, AtticScene, VaultScene];

/** Background for a room number (1–8). */
export function RoomScene({ room, className }: { room: number; className?: string }) {
  const S = SCENES[Math.min(Math.max(room, 1), 8) - 1];
  return <S className={className} />;
}
