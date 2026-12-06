// DEV ONLY · The Hot Seat sign-off: Dr. Token's states, static stage mockups (desktop + 390px), the question bank.
import { notFound } from 'next/navigation';
import { DrToken, type HostState } from '@/components/hotseat/DrToken';
import { AiCall, CrowdPulse, Stage, STUDIO, type OptionState } from '@/components/hotseat/Stage';
import { LADDER, LIFELINES, EVENT_POINTS_ANCHORS, suspenseMs, toEventPoints } from '@/lib/hotseat/config';
import { HOST_LINES } from '@/lib/hotseat/lines';
import { OPTION_IDS } from '@/lib/hotseat/bank';
import { renderHint } from '@/lib/hotseat/engine';
import { HOTSEAT_QUESTIONS, type HotSeatQuestion } from '@/lib/hotseat/questions';

const KEY_STATES: readonly HostState[] = ['intro', 'asking', 'suspense', 'correct', 'wrong', 'lifeline'];
const MORE_STATES: readonly HostState[] = ['waiting', 'checkpoint', 'final_win', 'walk_away'];
const LETTERS = 'ABCD';
const fmt = (n: number) => n.toLocaleString('en-US');
const line = (s: HostState) => HOST_LINES[s][0].replace('{n}', '7').replace('{points}', '4,000').replace('{keep}', '8,000');

function HostTile({ state, big }: { state: HostState; big?: boolean }) {
  return (
    <figure className="flex flex-col items-center rounded-3xl p-4 text-center" style={{ background: `radial-gradient(90% 70% at 50% 20%, ${STUDIO.bg2}, ${STUDIO.bg})`, color: STUDIO.text }}>
      <DrToken state={state} size={big ? 170 : 120} talking={state === 'asking'} />
      <figcaption className="mt-2">
        <p className="font-mono text-xs" style={{ color: STUDIO.accent }}>
          {state}
        </p>
        <p className="mt-1 text-sm">“{line(state)}”</p>
      </figcaption>
    </figure>
  );
}

function stateFor(q: HotSeatQuestion, kind: 'asking' | 'locked' | 'wrong', pick: number, removed: number[] = []): OptionState[] {
  return q.options.map((_, i) => {
    if (removed.includes(i)) return 'removed';
    if (kind === 'asking') return i === pick ? 'selected' : 'idle';
    if (kind === 'locked') return i === pick ? 'locked' : 'dim';
    return i === pick ? 'wrong' : i === q.correctIndex ? 'correct' : 'dim';
  });
}

function QuestionCard({ q }: { q: HotSeatQuestion }) {
  return (
    <li className="rounded-2xl border border-line p-4 text-sm">
      <p className="flex flex-wrap items-center gap-2 text-xs text-muted">
        <span className="font-mono">{q.id}</span>
        <span>crowd sim on correct: {Math.round(q.crowdBias * 100)}%</span>
      </p>
      {q.evidence && <p className="mt-2 rounded-lg bg-surface px-3 py-2 text-muted">{q.evidence}</p>}
      <p className="mt-2 font-semibold">{q.question}</p>
      <ol className="mt-2 grid gap-1 sm:grid-cols-2">
        {q.options.map((o, i) => (
          <li key={i} className={i === q.correctIndex ? 'font-semibold text-live-ink' : ''}>
            {LETTERS[i]}. {o} {i === q.correctIndex && '✓'}
          </li>
        ))}
      </ol>
      <p className="mt-2 text-muted">💡 {q.explanation}</p>
      <p className="mt-2">
        🤖 <span className="italic">“{renderHint(q.aiHintText, OPTION_IDS)}”</span>{' '}
        {q.aiHintIsWrong ? <span className="rounded bg-danger/15 px-1.5 py-0.5 text-xs font-bold text-danger">AI WRONG</span> : <span className="text-xs text-muted">AI right</span>}
      </p>
    </li>
  );
}

export default function HotSeatMockup() {
  if (process.env.NODE_ENV !== 'development') notFound();
  const q7 = HOTSEAT_QUESTIONS.find((q) => q.id === 'h7-1')!;
  const q10 = HOTSEAT_QUESTIONS.find((q) => q.id === 'h10-2')!;
  const q3 = HOTSEAT_QUESTIONS.find((q) => q.id === 'h3-1')!;
  const split7 = [0, 3]; // Split Circuit removed A and D in the mock

  return (
    <div className="mx-auto max-w-6xl space-y-14 py-6">
      <header>
        <p className="text-sm text-muted">Dev · sign-off · step 1</p>
        <h1 className="text-4xl font-black tracking-tight">The Hot Seat: AI Edition</h1>
        <p className="mt-2 max-w-2xl text-muted">Dr. Token (6 key states + 4 more), static stage mockups, and the 36-question bank with lifeline data. Nothing here is wired yet.</p>
      </header>

      <section>
        <h2 className="text-2xl font-bold">1 · Dr. Token</h2>
        <p className="mt-1 text-sm text-muted">Original quizmaster bot: cream robot head, teal jacket, coral bow tie, cue cards, antenna glows lime while he thinks. Reload to replay the intro walk-in.</p>
        <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3">
          {KEY_STATES.map((s) => (
            <HostTile key={s} state={s} big />
          ))}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
          {MORE_STATES.map((s) => (
            <HostTile key={s} state={s} />
          ))}
        </div>
      </section>

      <section className="space-y-6">
        <h2 className="text-2xl font-bold">2 · Stage</h2>
        <div>
          <p className="mb-2 text-sm text-muted">Desktop · Q7 asking · Split Circuit used (A, D zapped) · Crowd Pulse open · B selected, “Lock it” showing</p>
          <Stage
            host="lifeline"
            hostLine={line('lifeline')}
            level={7}
            timerLeft={31}
            timerTotal={45}
            evidence={q7.evidence}
            question={q7.question}
            options={q7.options}
            optionStates={stateFor(q7, 'asking', 1, split7)}
            lifelinesUsed={['split', 'crowd']}
            overlay={<CrowdPulse shares={[0, 0.38, 0.62, 0]} players={23} />}
            canLock
          />
        </div>
        <div>
          <p className="mb-2 text-sm text-muted">Desktop · Q10 locked (B) · suspense: lights dimmed, 2.5 s · Ask the AI used earlier</p>
          <Stage
            host="suspense"
            hostLine={line('suspense')}
            level={10}
            timerLeft={22}
            timerTotal={45}
            evidence={q10.evidence}
            question={q10.question}
            options={q10.options}
            optionStates={stateFor(q10, 'locked', 1)}
            lifelinesUsed={['split', 'crowd', 'ask_ai']}
            dim
          />
        </div>
        <div className="flex flex-wrap items-start gap-6">
          <div className="w-[390px] shrink-0">
            <p className="mb-2 text-sm text-muted">390px · Q3 asking · Ask the AI on the call (this one is confidently wrong)</p>
            <Stage
              host="lifeline"
              hostLine={line('lifeline')}
              level={3}
              timerLeft={8}
              timerTotal={30}
              evidence={q3.evidence}
              question={q3.question}
              options={q3.options}
              optionStates={stateFor(q3, 'asking', 0)}
              lifelinesUsed={['ask_ai']}
              overlay={<AiCall text={renderHint(q3.aiHintText, OPTION_IDS)} secondsLeft={14} />}
              canLock
            />
          </div>
          <div className="w-[390px] shrink-0">
            <p className="mb-2 text-sm text-muted">390px · Q7 wrong reveal (picked B; C was right) · explanation line</p>
            <Stage
              host="wrong"
              hostLine={line('wrong')}
              level={7}
              timerLeft={18}
              timerTotal={45}
              evidence={q7.evidence}
              question={q7.question}
              options={q7.options}
              optionStates={stateFor(q7, 'wrong', 1)}
              lifelinesUsed={['split', 'crowd']}
              explanation={q7.explanation}
            />
          </div>
        </div>
      </section>

      <section>
        <h2 className="text-2xl font-bold">3 · Numbers (all in lib/hotseat/config.ts)</h2>
        <div className="mt-3 grid gap-6 md:grid-cols-2">
          <table className="w-full text-sm">
            <thead className="text-left text-muted">
              <tr>
                <th className="py-1">Q</th>
                <th>Points</th>
                <th>Timer</th>
                <th>Suspense</th>
                <th>Event pts if you stop here</th>
              </tr>
            </thead>
            <tbody>
              {LADDER.map((r) => (
                <tr key={r.level} className={`border-t border-line ${r.checkpoint ? 'font-bold' : ''}`}>
                  <td className="py-1">{r.level}</td>
                  <td className="tabular-nums">{fmt(r.points)}{r.checkpoint ? ' 🛡' : ''}</td>
                  <td>{r.timerSec}s</td>
                  <td>{suspenseMs(r.level) / 1000}s</td>
                  <td className="tabular-nums">{toEventPoints(r.points)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="space-y-3 text-sm">
            <p>
              <span className="font-semibold">Event points</span> (linear between anchors; % of GAME_MAX_POINTS):{' '}
              {EVENT_POINTS_ANCHORS.map(([a, b]) => `${fmt(a)} → ${b}`).join(' · ')}
            </p>
            <ul className="space-y-1">
              {LIFELINES.map((l) => (
                <li key={l.id}>
                  {l.icon} <span className="font-semibold">{l.name}</span>: {l.blurb}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section>
        <h2 className="text-2xl font-bold">4 · Question bank (36)</h2>
        <p className="mt-1 text-sm text-muted">3 per level; each player gets one at random, Swap draws another. AI hint is wrong on 9 (mostly hard levels).</p>
        {LADDER.map((r) => (
          <div key={r.level} className="mt-6">
            <h3 className="font-semibold">
              Q{r.level} · {fmt(r.points)} pts{r.checkpoint ? ' · checkpoint' : ''}
            </h3>
            <ul className="mt-2 grid gap-3 lg:grid-cols-3">
              {HOTSEAT_QUESTIONS.filter((q) => q.level === r.level).map((q) => (
                <QuestionCard key={q.id} q={q} />
              ))}
            </ul>
          </div>
        ))}
      </section>
    </div>
  );
}
