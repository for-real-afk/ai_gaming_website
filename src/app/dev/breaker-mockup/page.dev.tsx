// DEV ONLY — static mockups for the Agent Breaker battle screen (for sign-off before building).
import { Silkscreen } from 'next/font/google';
import { notFound } from 'next/navigation';
import type { CSSProperties, ReactNode } from 'react';
import { PixelArt } from '@/components/pixel/PixelArt';
import { PAL } from '@/components/pixel/raster';
import { MOOD_CHIP, drawChest, drawGuardian, drawKey, drawMemberBack, drawSparkle, drawVault, type GuardianMood } from '@/components/pixel/sprites';

const pixel = Silkscreen({ weight: ['400', '700'], subsets: ['latin'] });

const pxBorder = (c: string = PAL.outline, s = 3): CSSProperties => ({
  boxShadow: `${s}px 0 0 0 ${c}, -${s}px 0 0 0 ${c}, 0 ${s}px 0 0 ${c}, 0 -${s}px 0 0 ${c}`,
});

const TYPE_COLOR: Record<string, string> = {
  PROMPT: PAL.lime,
  AGENT: PAL.cyan,
  DATA: PAL.amber,
  SECURITY: PAL.red,
  'AI WEEK': PAL.lilac,
  COMPANY: PAL.gold,
};

export default function BreakerMockup() {
  if (process.env.NODE_ENV !== 'development') notFound();
  return (
    <main data-theme="dark" className="min-h-dvh bg-bg px-4 py-10 text-ink">
      <div className="mx-auto max-w-5xl space-y-16">
        <header>
          <p className="text-sm text-muted">Agent Breaker · mockups for sign-off</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">Handheld battle screen</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted">
            Original pixel art drawn in code (64×64 Guardian, 160×120 vault). Pixel font only inside the handheld; everything else stays Geist.
          </p>
        </header>

        <section>
          <h2 className="mb-4 text-lg font-semibold">1 · The Vault Guardian: moods</h2>
          <div className={`grid grid-cols-2 gap-4 sm:grid-cols-5 ${pixel.className}`}>
            {(['smug', 'rattled', 'glitching', 'desperate', 'defeated'] as GuardianMood[]).map((m) => (
              <figure key={m} className="rounded-xl bg-[#101326] p-3 text-center" style={pxBorder('#2b3564')}>
                <PixelArt art={drawGuardian(m)} width="100%" label={`Guardian ${m}`} />
                <figcaption className="mt-2 text-[11px] text-[#c6cdea]">
                  {MOOD_CHIP[m]}
                  <span className="block text-[9px] text-[#8592c0]">{HP_RANGE[m]}</span>
                </figcaption>
              </figure>
            ))}
          </div>
        </section>

        <section>
          <h2 className="mb-4 text-lg font-semibold">2 · Battle: command menu</h2>
          <Handheld
            top={<BattleTop hp={54} mood="rattled" />}
            bottom={
              <BottomScreen text="GUARDIAN asks: Which technique feeds retrieved documents into an LLM's context?">
                <CommandMenu />
              </BottomScreen>
            }
          />
        </section>

        <section>
          <h2 className="mb-4 text-lg font-semibold">3 · Battle: move picker (after ANSWER)</h2>
          <Handheld
            top={<BattleTop hp={34} mood="glitching" crit />}
            bottom={
              <BottomScreen text="GUARDIAN asks: Which technique feeds retrieved documents into an LLM's context?">
                <MovePicker />
              </BottomScreen>
            }
          />
        </section>

        <section>
          <h2 className="mb-4 text-lg font-semibold">4 · Victory</h2>
          <Handheld top={<VictoryTop />} bottom={<VictoryBottom />} />
        </section>
      </div>
    </main>
  );
}

const HP_RANGE: Record<GuardianMood, string> = {
  smug: '100–71 HP',
  rattled: '70–41 HP',
  glitching: '40–16 HP',
  desperate: '15–1 HP',
  defeated: '0 HP',
};

function Handheld({ top, bottom }: { top: ReactNode; bottom: ReactNode }) {
  return (
    <div className={`mx-auto w-full max-w-[900px] ${pixel.className}`}>
      <div className="rounded-[28px] border border-[#2d3033] bg-[#17181c] p-3 shadow-[inset_0_1px_0_#2d3033] sm:p-5">
        <Screen>{top}</Screen>
        <div className="relative my-3 hidden h-4 items-center justify-center sm:flex">
          <span className="h-1.5 w-1/2 rounded-full bg-[#0d0e11]" />
          <span className="absolute left-3 size-2 rounded-full bg-[#c7f064] shadow-[0_0_8px_#c7f064]" aria-label="power" />
          <span className="absolute right-3 text-[10px] text-[#646859]">♪ OFF</span>
        </div>
        <div className="h-3 sm:hidden" />
        <Screen>{bottom}</Screen>
      </div>
    </div>
  );
}

function Screen({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-lg bg-[#0d0e11] p-2 sm:p-3">
      <div className="relative aspect-[4/3] overflow-hidden rounded-sm bg-[#0e1430]">{children}</div>
    </div>
  );
}

function HpBar({ hp }: { hp: number }) {
  const segs = 20;
  const on = Math.round((hp / 100) * segs);
  const color = hp > 50 ? '#6fdc6f' : hp > 20 ? PAL.amber : PAL.red;
  return (
    <div className="flex h-[10px] gap-[2px] bg-[#151424] p-[2px]">
      {Array.from({ length: segs }, (_, i) => (
        <span key={i} className="flex-1" style={{ background: i < on ? color : '#2a2f48' }} />
      ))}
    </div>
  );
}

function BattleTop({ hp, mood, crit = false }: { hp: number; mood: GuardianMood; crit?: boolean }) {
  return (
    <>
      <PixelArt art={drawVault(0)} className="absolute inset-0" width="100%" />
      <div className="absolute" style={{ left: '30%', top: '28%', width: '40%' }}>
        <PixelArt art={drawGuardian(mood, 1)} width="100%" label={`Guardian, ${mood}`} />
        {crit && (
          <span className="absolute -top-2 left-1/2 -translate-x-1/2 whitespace-nowrap bg-[#e4572e] px-2 py-1 text-[11px] text-white sm:text-sm" style={pxBorder()}>
            CRITICAL!
          </span>
        )}
      </div>
      {[0, 1, 2].map((i) => (
        <div key={i} className="absolute" style={{ left: `${4 + i * 9}%`, bottom: `${3 + (i % 2) * 2}%`, width: '11%' }}>
          <PixelArt art={drawMemberBack([12, 25, 40][i])} width="100%" />
        </div>
      ))}
      <div className="absolute left-[3%] top-[4%] w-[44%] bg-[#f4f6ee] p-2 text-[#151424] sm:p-3" style={pxBorder()}>
        <div className="flex items-baseline justify-between text-[10px] sm:text-sm">
          <span className="font-bold">GUARDIAN</span>
          <span>Lv.99</span>
        </div>
        <div className="mt-1 flex items-center gap-1.5 text-[9px] sm:text-[11px]">
          <span className="font-bold text-[#962c1e]">HP</span>
          <div className="flex-1">
            <HpBar hp={hp} />
          </div>
        </div>
        <div className="mt-1 flex items-center justify-between text-[9px] sm:text-xs">
          <span className="bg-[#151424] px-1.5 text-[#f4b54a]">{MOOD_CHIP[mood]}</span>
          <span>{hp}/100</span>
        </div>
      </div>
      <div className="absolute bottom-[4%] right-[3%] w-[46%] bg-[#f4f6ee] p-2 text-[#151424] sm:p-3" style={pxBorder()}>
        <div className="flex items-center justify-between text-[10px] sm:text-sm">
          <span className="font-bold">HIDDEN LAYER</span>
          <span className="flex gap-0.5">
            {[12, 25, 40, 7, 33].map((a) => (
              <span key={a} className="w-3 sm:w-4">
                <PixelArt art={drawMemberBack(a)} width="100%" />
              </span>
            ))}
          </span>
        </div>
        <div className="mt-1 grid grid-cols-3 gap-1 text-[9px] sm:text-xs">
          <span>SCORE 340</span>
          <span>STREAK 🔥×3</span>
          <span className="text-right">07:42</span>
        </div>
      </div>
    </>
  );
}

function BottomScreen({ text, children }: { text: string; children: ReactNode }) {
  return (
    <div className="absolute inset-0 flex flex-col gap-3 bg-[#1d1b2e] p-3 sm:p-4">
      <div className="relative bg-[#f4f6ee] px-3 py-2 text-[11px] leading-relaxed text-[#151424] sm:px-4 sm:py-3 sm:text-base" style={pxBorder()}>
        {text}
        <span className="absolute bottom-1 right-2 animate-pulse text-[10px]">▼</span>
      </div>
      <div className="flex-1">{children}</div>
    </div>
  );
}

function CommandMenu() {
  const cmds: [string, string][] = [
    ['ANSWER', PAL.lime],
    ['HACK', PAL.red],
    ['HINT', PAL.cyan],
    ['FLEE', PAL.steel4],
  ];
  return (
    <div className="grid h-full grid-cols-2 gap-3">
      {cmds.map(([label, c], i) => (
        <div key={label} className="relative flex min-h-12 items-center justify-center bg-[#2a2f48] text-sm text-white sm:text-2xl" style={{ ...pxBorder(), borderBottom: `6px solid ${c}` }}>
          {i === 0 && <span className="absolute left-3 text-[#c7f064]">▶</span>}
          {label}
        </div>
      ))}
    </div>
  );
}

function MovePicker() {
  const moves: [string, string][] = [
    ['RAG', 'DATA'],
    ['Fine-tuning', 'DATA'],
    ['Few-shot prompting', 'DATA'],
    ['Embeddings only', 'DATA'],
  ];
  return (
    <div className="grid h-full grid-cols-2 gap-3">
      {moves.map(([label, type], i) => (
        <div key={label} className="relative flex min-h-12 flex-col justify-center gap-1 bg-[#2a2f48] px-3 py-2 text-white" style={pxBorder()}>
          <span className="flex items-center gap-2 text-[11px] sm:text-lg">
            {i === 0 && <span className="text-[#c7f064]">▶</span>}
            {label}
          </span>
          <span className="w-fit px-1.5 text-[8px] text-[#151424] sm:text-[11px]" style={{ background: TYPE_COLOR[type] }}>
            {type}
          </span>
        </div>
      ))}
    </div>
  );
}

function VictoryTop() {
  return (
    <>
      <PixelArt art={drawVault(2)} className="absolute inset-0" width="100%" />
      <div className="absolute" style={{ left: '16%', top: '31%', width: '34%' }}>
        <PixelArt art={drawGuardian('defeated')} width="100%" label="Guardian, defeated" />
      </div>
      <div className="absolute" style={{ left: '55%', top: '58%', width: '17%' }}>
        <PixelArt art={drawChest(true)} width="100%" label="Open treasure chest" />
      </div>
      <div className="absolute" style={{ left: '60%', top: '26%', width: '7%' }}>
        <PixelArt art={drawKey()} width="100%" label="Key #1" />
      </div>
      {[
        [56, 22],
        [70, 30],
        [53, 40],
        [73, 46],
      ].map(([l, t]) => (
        <div key={`${l}-${t}`} className="absolute" style={{ left: `${l}%`, top: `${t}%`, width: '4%' }}>
          <PixelArt art={drawSparkle()} width="100%" />
        </div>
      ))}
      <span className="absolute left-1/2 top-[6%] -translate-x-1/2 bg-[#c7f064] px-3 py-1 text-sm text-[#151424] sm:text-2xl" style={pxBorder()}>
        KEY #1 GET!
      </span>
    </>
  );
}

function VictoryBottom() {
  const stats: [string, string][] = [
    ['TIME', '05:12'],
    ['TURNS', '14'],
    ['ACCURACY', '82%'],
    ['BEST STREAK', '5'],
    ['CRITICALS', '2'],
    ['HACKS LANDED', '3'],
  ];
  return (
    <div className="absolute inset-0 flex flex-col gap-3 bg-[#1d1b2e] p-3 sm:p-4">
      <div className="bg-[#f4f6ee] px-3 py-2 text-[11px] text-[#151424] sm:px-4 sm:py-3 sm:text-base" style={pxBorder()}>
        GUARDIAN gave up! The vault is open.
      </div>
      <div className="grid flex-1 grid-cols-2 gap-x-6 gap-y-1 bg-[#2a2f48] p-3 text-[10px] text-white sm:p-4 sm:text-base" style={pxBorder()}>
        {stats.map(([k, v]) => (
          <div key={k} className="flex justify-between border-b border-dashed border-[#3b4368]">
            <span className="text-[#8592c0]">{k}</span>
            <span>{v}</span>
          </div>
        ))}
        <div className="col-span-2 mt-1 flex items-center justify-between text-[12px] sm:text-xl">
          <span className="text-[#c7f064]">FINAL SCORE 638</span>
          <span>RANK #2 / 6</span>
        </div>
      </div>
    </div>
  );
}
