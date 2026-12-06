'use client';
// Organiser test mode (0025): the switch and "reset my test runs". Talks to /api/admin/tools.
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { post, useView } from './Tools';

const TARGETS: readonly { id: string; label: string }[] = [
  { id: 'agent-breaker', label: 'Agent Breaker' },
  { id: 'honeyhollow-heist', label: 'Heist' },
  { id: 'escape-room', label: 'Midnight at the Lab' },
  { id: 'hot-seat', label: 'Hot Seat' },
  { id: 'challenge-mon', label: 'Challenge Mon' },
  { id: 'challenge-tue', label: 'Challenge Tue' },
  { id: 'challenge-wed', label: 'Challenge Wed' },
  { id: 'challenge-thu', label: 'Challenge Thu' },
];
const smallBtn = 'rounded-lg border border-line px-2.5 py-1 text-xs font-medium hover:border-ink/40 disabled:opacity-50';

export function TestModeCard() {
  const router = useRouter();
  const { data, error, reload } = useView<{ on: boolean; testKey: string }>('view=testmode');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (body: object, ok: string) => {
    setBusy(true);
    const err = await post(body);
    setBusy(false);
    setMsg(err ?? ok);
    await reload();
    router.refresh(); // the banner and the game cards follow the new mode
  };
  const toggle = () => {
    if (!data) return;
    const on = !data.on;
    if (!on && !window.confirm('Turn test mode off? Your games will then be REAL runs: they follow the windows, count on the boards and can’t be replayed.')) return;
    void run({ action: 'test_mode', on }, on ? 'Test mode on.' : 'Test mode off: you are playing for real.');
  };
  const reset = (activityId: string | null, label: string) => {
    if (!window.confirm(`Delete your test runs for ${label}? Real players’ runs are not touched.`)) return;
    void run({ action: 'reset_test', activityId }, `Reset your test runs: ${label}.`);
  };

  return (
    <section aria-labelledby="test-mode" className={`rounded-2xl border p-4 ${data?.on ? 'border-danger' : 'border-line'} bg-card`}>
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="test-mode" className="flex-1 font-semibold">
          Test mode {data && <span className={data.on ? 'text-danger' : 'text-muted'}>{data.on ? 'ON' : 'off'}</span>}
        </h2>
        <button type="button" role="switch" aria-checked={!!data?.on} disabled={!data || busy} onClick={toggle} className="h-10 rounded-xl bg-ink px-4 text-sm font-semibold text-bg disabled:opacity-50">
          {data?.on ? 'Turn off' : 'Turn on'}
        </button>
      </div>
      <p className="mt-2 text-sm text-muted">
        While on, you can start any game or challenge day at any time (timers run as normal). Your runs are test runs: they never appear on a board, the ledger, the VP board, awards or /live. Only your account is affected.
      </p>
      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Reset my test runs">
        {TARGETS.map((t) => (
          <button key={t.id} type="button" disabled={busy} onClick={() => reset(t.id, t.label)} className={smallBtn}>
            Replay {t.label}
          </button>
        ))}
        <button type="button" disabled={busy} onClick={() => reset(null, 'every game')} className={`${smallBtn} border-danger text-danger`}>
          Reset all my test runs
        </button>
      </div>
      {(error || msg) && (
        <p className="mt-3 text-sm" role="status">
          {error ?? msg}
        </p>
      )}
    </section>
  );
}
