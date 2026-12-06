// DEV ONLY · Midnight at the Lab sign-off: cast sketches, Lobby play screen (static), question bank.
import { Creepster } from 'next/font/google';
import { notFound } from 'next/navigation';
import { Byte, NIGHT, Phantom, type ByteMood, type PhantomMood } from '@/components/escape/characters';
import { LobbyScene, RoomScene } from '@/components/escape/scenes';
import { UnmaskPreview } from './UnmaskPreview';
import { QUESTIONS, isCorrect } from '@/lib/escape/questions';
import { ROOMS } from '@/lib/escape/rooms';

const spooky = Creepster({ weight: '400', subsets: ['latin'], display: 'swap' });

function FlipClock({ time, danger = false }: { time: string; danger?: boolean }) {
  return (
    <span className="flex gap-1" aria-label={`Time left ${time}`}>
      {time.split('').map((c, i) =>
        c === ':' ? (
          <span key={i} className="px-0.5 text-xl font-bold" style={{ color: NIGHT.cream }}>
            :
          </span>
        ) : (
          <span
            key={i}
            className="relative grid h-9 w-7 place-items-center rounded-md text-xl font-bold tabular-nums"
            style={{ background: '#120b20', color: danger ? '#ff5a4a' : NIGHT.cream, boxShadow: `inset 0 -2px 0 ${NIGHT.ink}` }}
          >
            {c}
            <span className="absolute inset-x-0 top-1/2 h-px bg-black/60" />
          </span>
        ),
      )}
    </span>
  );
}

function Doors({ cleared, current }: { cleared: number; current: number }) {
  return (
    <span className="flex gap-1" aria-label={`Room ${current} of 8`}>
      {ROOMS.map((r) => (
        <svg key={r.number} viewBox="0 0 14 20" width="14" height="20" aria-hidden>
          <path d="M1 19 V6 a6 6 0 0 1 12 0 V19 Z" fill={r.number <= cleared ? NIGHT.lime : r.number === current ? NIGHT.purpleLight : 'transparent'} stroke={NIGHT.cream} strokeWidth="1.5" />
        </svg>
      ))}
    </span>
  );
}

function TimerRing({ left, total }: { left: number; total: number }) {
  const r = 46;
  const c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full -rotate-90" aria-label={`${left} seconds left in this room`}>
      <circle cx="50" cy="50" r={r} fill="none" stroke={NIGHT.purpleLight} strokeWidth="3" opacity="0.6" />
      <circle cx="50" cy="50" r={r} fill="none" stroke={NIGHT.lime} strokeWidth="3" strokeDasharray={c} strokeDashoffset={c * (1 - left / total)} strokeLinecap="round" />
    </svg>
  );
}

function LobbyScreen({ narrow = false }: { narrow?: boolean }) {
  const lobbyQ = QUESTIONS.find((q) => q.id === 'r1-chatbot')!;
  return (
    <div className="overflow-hidden rounded-2xl border-4" style={{ borderColor: NIGHT.ink, background: '#120b20' }}>
      {/* top bar */}
      <div className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 ${narrow ? 'text-sm' : ''}`} style={{ background: NIGHT.ink, color: NIGHT.cream }}>
        <span className="flex items-center gap-3">
          <span className={`${spooky.className} text-2xl tracking-wide`} style={{ color: NIGHT.lime }}>
            The Lobby
          </span>
          <Doors cleared={0} current={1} />
        </span>
        <FlipClock time="14:32" />
        {!narrow && <span className="font-semibold">Hidden Layer</span>}
      </div>
      {/* scene */}
      <div className="relative aspect-video">
        <LobbyScene className="absolute inset-0 h-full w-full" />
        <div className={`absolute left-1/2 top-[8%] -translate-x-1/2 ${narrow ? 'w-[46%]' : 'w-[22%]'}`}>
          <div className="relative aspect-square">
            <TimerRing left={64} total={90} />
            <div className="absolute inset-[8%] grid place-items-center">
              <Phantom mood="taunt" size={narrow ? 120 : 190} />
            </div>
          </div>
        </div>
        {!narrow && (
          <div className="absolute left-[60%] top-[10%] max-w-[30%] rounded-2xl border-4 p-4 text-lg font-semibold" style={{ background: NIGHT.cream, borderColor: NIGHT.ink, color: NIGHT.ink }}>
            {lobbyQ.question}
            <span className="absolute -left-4 top-8 size-6 rotate-45 border-b-4 border-l-4" style={{ background: NIGHT.cream, borderColor: NIGHT.ink }} />
          </div>
        )}
        <div className="absolute bottom-[4%] left-[3%]">
          <Byte mood="shiver" size={narrow ? 70 : 120} />
        </div>
      </div>
      {narrow && (
        <p className="border-y-4 p-3 text-base font-semibold" style={{ background: NIGHT.cream, borderColor: NIGHT.ink, color: NIGHT.ink }}>
          {lobbyQ.question}
        </p>
      )}
      {/* answer panel */}
      <div className="space-y-3 p-4" style={{ background: NIGHT.purple }}>
        <div className="flex gap-2">
          <input
            readOnly
            defaultValue="chatgpt"
            aria-label="Your answer"
            className="min-w-0 flex-1 rounded-xl border-4 px-4 py-3 text-lg"
            style={{ background: '#120b20', borderColor: NIGHT.ink, color: NIGHT.cream }}
          />
          <button className="rounded-xl border-4 px-5 font-bold" style={{ background: NIGHT.lime, borderColor: NIGHT.ink, color: NIGHT.ink }}>
            Unlock
          </button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm" style={{ color: NIGHT.cream }}>
          <span className="flex flex-wrap gap-2">
            {['robot', 'siri'].map((w) => (
              <span key={w} className="rounded-full border px-2 line-through opacity-50" style={{ borderColor: NIGHT.cream }}>
                {w}
              </span>
            ))}
          </span>
          <button className="rounded-lg border-2 px-3 py-1" style={{ borderColor: NIGHT.tealLight }}>
            🐾 Ask Byte (−20s)
          </button>
        </div>
      </div>
    </div>
  );
}

export default function EscapeMockup() {
  if (process.env.NODE_ENV !== 'development') notFound();
  const byRoom = ROOMS.map((r) => ({ room: r, qs: QUESTIONS.filter((q) => q.room === r.number) }));
  return (
    <main className="min-h-dvh px-4 py-10" style={{ background: '#0c0714', color: NIGHT.cream }}>
      <div className="mx-auto max-w-6xl space-y-16">
        <header>
          <p className="text-sm opacity-70">Chapter 3 · mockups for sign-off</p>
          <h1 className={`${spooky.className} mt-1 text-5xl tracking-wide`} style={{ color: NIGHT.lime }}>
            Midnight at the Lab
          </h1>
        </header>

        <section>
          <h2 className="mb-4 text-lg font-semibold">1 · Cast sketches</h2>
          <div className="grid gap-4 md:grid-cols-2">
            <figure className="rounded-2xl p-4" style={{ background: NIGHT.purple }}>
              <figcaption className="mb-3 font-semibold">PHANTOM: glitchy code-ghost, one glowing eye</figcaption>
              <div className="grid grid-cols-4 gap-2">
                {(['idle', 'taunt', 'cackle', 'foiled'] as PhantomMood[]).map((m) => (
                  <div key={m} className="flex flex-col items-center rounded-xl py-2 text-xs" style={{ background: '#120b20' }}>
                    <Phantom mood={m} size={100} />
                    {m}
                  </div>
                ))}
              </div>
            </figure>
            <figure className="rounded-2xl p-4" style={{ background: NIGHT.purple }}>
              <figcaption className="mb-3 font-semibold">Byte: nervous robo-pup, screen face, gives hints</figcaption>
              <div className="grid grid-cols-4 gap-2">
                {(['shiver', 'hide', 'cheer', 'hint'] as ByteMood[]).map((m) => (
                  <div key={m} className="flex flex-col items-center rounded-xl py-4 text-xs" style={{ background: '#120b20' }}>
                    <Byte mood={m} size={96} />
                    {m}
                  </div>
                ))}
              </div>
            </figure>
          </div>
        </section>

        <section>
          <h2 className="mb-4 text-lg font-semibold">2 · Room 1 · The Lobby (desktop, mid-room: 64 s left on the room ring, two wrong tries)</h2>
          <LobbyScreen />
          <h3 className="mb-3 mt-8 font-semibold">Mobile (390 px): scene on top, question and input below</h3>
          <div className="max-w-[390px]">
            <LobbyScreen narrow />
          </div>
        </section>

        <section>
          <h2 className="mb-4 text-lg font-semibold">2b · All eight rooms</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {ROOMS.map((r) => (
              <figure key={r.number} className="overflow-hidden rounded-xl border-4" style={{ borderColor: NIGHT.ink }}>
                <RoomScene room={r.number} className="block aspect-video w-full" />
                <figcaption className="flex items-baseline justify-between px-3 py-2 text-sm" style={{ background: NIGHT.ink }}>
                  <span className={`${spooky.className} text-lg`} style={{ color: NIGHT.lime }}>
                    {r.number} · {r.name}
                  </span>
                  <span className="text-xs uppercase opacity-70">{r.difficulty}</span>
                </figcaption>
              </figure>
            ))}
          </div>
        </section>

        <section>
          <h2 className="mb-4 text-lg font-semibold">2c · Ending preview (all three keys held → chest opens)</h2>
          <div className="overflow-hidden rounded-2xl border-4" style={{ borderColor: NIGHT.ink }}>
            <UnmaskPreview />
          </div>
        </section>

        <section>
          <h2 className="mb-1 text-lg font-semibold">3 · Question bank ({QUESTIONS.length} questions, 4 per room)</h2>
          <p className="mb-4 text-sm opacity-70">
            Answers match ignoring case, spaces and punctuation. ✓ = canonical and every variant pass the matcher. This page is dev-only; answers stay server-side in play.
          </p>
          <div className="space-y-6">
            {byRoom.map(({ room, qs }) => (
              <div key={room.number} className="overflow-hidden rounded-xl border" style={{ borderColor: NIGHT.purpleLight }}>
                <div className="flex items-baseline justify-between px-4 py-2" style={{ background: NIGHT.purple }}>
                  <span className={`${spooky.className} text-xl tracking-wide`} style={{ color: NIGHT.lime }}>
                    {room.number} · {room.name}
                  </span>
                  <span className="text-xs uppercase tracking-wider opacity-70">
                    {room.difficulty} · {room.theme}
                  </span>
                </div>
                <table className="w-full text-left text-sm">
                  <thead className="text-xs opacity-60">
                    <tr>
                      <th className="px-4 py-2 font-medium">Question</th>
                      <th className="px-2 py-2 font-medium">Answer · variants</th>
                      <th className="px-2 py-2 font-medium">Byte’s hints</th>
                      <th className="px-4 py-2 font-medium">Lesson</th>
                    </tr>
                  </thead>
                  <tbody>
                    {qs.map((q) => {
                      const ok = [q.canonical, ...q.variants].every((v) => isCorrect(q, v));
                      return (
                        <tr key={q.id} className="border-t align-top" style={{ borderColor: '#2f2240' }}>
                          <td className="w-[34%] px-4 py-2">{q.question}</td>
                          <td className="w-[20%] px-2 py-2">
                            <b style={{ color: NIGHT.lime }}>{q.canonical}</b> {ok ? '✓' : '✗'}
                            {q.variants.length > 0 && <span className="block text-xs opacity-70">{q.variants.join(' · ')}</span>}
                          </td>
                          <td className="w-[20%] px-2 py-2 text-xs opacity-80">
                            1: {q.hint1}
                            <br />
                            2: {q.hint2}
                          </td>
                          <td className="px-4 py-2 text-xs opacity-80">{q.explanation}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
