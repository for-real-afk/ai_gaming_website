'use client';
// Admin → Games: one row per game and challenge day. State (Scheduled / Force open / Force closed), the window in IST
// (stored in app_settings.flags; lib/windows.ts is the default), the dry run, and resetting one player's run.
// Every change affects all players, so each asks for confirmation and a reason, and goes in the audit log.
import { useState, type FormEvent } from 'react';
import type { GameControlView, GameRow } from '@/lib/admin/tools';
import type { WindowEdit } from '@/lib/windowEdits';
import { Msg, Shell, askReason, btn, field, post, smallBtn, useView } from './Tools';

type Override = GameRow['override'];
const STATES: readonly { id: Override; label: string }[] = [
  { id: null, label: 'Scheduled' },
  { id: 'open', label: 'Force open' },
  { id: 'closed', label: 'Force closed' },
];

const fmtWindow = (w: WindowEdit) => `${w.opens} → ${w.closes}${w.closesNextDay ? ' next day' : ''}`;

function WindowEditor({ row, onSave }: { row: GameRow; onSave: (w: WindowEdit | null) => void }) {
  const [w, setW] = useState<WindowEdit>(row.window);
  const changed = w.opens !== row.window.opens || w.closes !== row.window.closes || w.closesNextDay !== row.window.closesNextDay;
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <label className="flex items-center gap-1">
        <span className="text-muted">Opens</span>
        <input type="time" className={`${field} h-9 w-28`} value={w.opens} onChange={(e) => setW({ ...w, opens: e.target.value })} aria-label={`${row.name} opens (IST)`} />
      </label>
      <label className="flex items-center gap-1">
        <span className="text-muted">Closes</span>
        <input type="time" className={`${field} h-9 w-28`} value={w.closes} onChange={(e) => setW({ ...w, closes: e.target.value })} aria-label={`${row.name} closes (IST)`} />
      </label>
      <label className="flex items-center gap-1">
        <input type="checkbox" checked={w.closesNextDay === 1} onChange={(e) => setW({ ...w, closesNextDay: e.target.checked ? 1 : 0 })} />
        <span>next day</span>
      </label>
      <button type="button" className={smallBtn} disabled={!changed} onClick={() => onSave(w)}>
        Save window
      </button>
      {row.edited && (
        <button type="button" className={smallBtn} onClick={() => onSave(null)}>
          Back to default ({fmtWindow(row.defaultWindow)})
        </button>
      )}
    </div>
  );
}

export function GameControl() {
  const { data, error, reload } = useView<GameControlView>('view=games');
  const [msg, setMsg] = useState<{ text: string; kind: 'ok' | 'error' } | null>(null);
  const [reset, setReset] = useState({ activityId: '', player: '' });

  const act = async (body: object, ok: string): Promise<boolean> => {
    const err = await post(body);
    setMsg(err ? { kind: 'error', text: err } : { kind: 'ok', text: ok });
    await reload();
    return !err;
  };
  const label = (o: Override) => STATES.find((s) => s.id === o)?.label ?? '';
  const setState = (r: GameRow, override: Override) => {
    if (r.override === override) return;
    const reason = askReason(`${r.name}: ${label(override)}.`);
    if (reason) void act({ action: 'override', activityId: r.id, override, reason }, `${r.name}: ${label(override)}.`);
  };
  const saveWindow = (r: GameRow, w: WindowEdit | null) => {
    const reason = askReason(`${r.name} window: ${w ? fmtWindow(w) : `back to ${fmtWindow(r.defaultWindow)}`} (IST).`);
    if (reason) void act({ action: 'window', activityId: r.id, window: w, reason }, `${r.name}: window saved.`);
  };
  const dryRun = async (on: boolean) => {
    const reason = askReason(`Turn the dry run ${on ? 'ON' : 'off'}.`);
    if (reason && (await act({ action: 'dry_run', on, reason }, on ? 'Dry run is on.' : 'Dry run is off.'))) window.location.reload(); // banner
  };
  const doReset = async (e: FormEvent) => {
    e.preventDefault();
    const name = data?.rows.find((g) => g.id === reset.activityId)?.name ?? reset.activityId;
    const reason = askReason(`Delete ${reset.player}’s ${name} run, score and key so they can play again.`);
    if (!reason) return;
    if (await act({ action: 'reset_run', ...reset, reason }, `Reset ${reset.player} on ${name}.`)) setReset((r) => ({ ...r, player: '' }));
  };

  return (
    <Shell title="Games" intro="When each game and challenge day is open, for everyone. All times are IST. Every change asks for a reason and goes in the audit log.">
      <Msg text={error} />
      {msg && <Msg text={msg.text} kind={msg.kind} />}
      {data && (
        <>
          <p className="text-sm">
            Server time: <strong className="font-mono">{data.now.time} IST</strong> · {data.now.date}
          </p>
          {data.warnings.length > 0 && (
            <div role="alert" className="mt-3 rounded-2xl border border-danger px-4 py-3 text-sm">
              <span className="rounded-full bg-danger px-2 py-0.5 text-xs font-bold text-white">Not normal</span>
              <ul className="mt-2 list-disc pl-5">
                {data.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          )}
          <ul className="mt-4 divide-y divide-line rounded-2xl border border-line">
            {data.rows.map((r) => (
              <li key={r.id} className="space-y-2 px-4 py-3">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="min-w-0 flex-1 font-medium">
                    {r.name}
                    <span className="block text-xs font-normal text-muted">
                      {fmtWindow(r.window)} IST{r.edited ? ' (edited)' : ''}
                    </span>
                  </span>
                  <div role="group" aria-label={`${r.name} state`} className="flex rounded-xl bg-surface p-1 text-sm">
                    {STATES.map((s) => (
                      <button
                        key={s.label}
                        type="button"
                        aria-pressed={r.override === s.id}
                        onClick={() => setState(r, s.id)}
                        className={`rounded-lg px-2.5 py-1 ${r.override === s.id ? 'bg-card font-semibold shadow-sm' : 'text-muted hover:text-ink'}`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>
                <WindowEditor key={`${r.id}-${fmtWindow(r.window)}`} row={r} onSave={(w) => saveWindow(r, w)} />
              </li>
            ))}
          </ul>

          <h2 className="mt-8 text-lg font-semibold">Dry run</h2>
          <p className="mt-1 text-sm text-muted">
            For a rehearsal before go-live: every game and challenge day opens for everyone, and everything written is marked as test data. Test data shows on the boards during the dry run and is deleted by “Reset for go-live” (Admin → Dry run and go-live).
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <span>
              Dry run is <strong className={data.dryRun.on ? 'text-danger' : ''}>{data.dryRun.on ? 'ON' : 'off'}</strong>
              {data.dryRun.forcedByEnv && <span className="block text-xs text-muted">DRY_RUN=on is set on the server.</span>}
            </span>
            <button type="button" className={btn} disabled={data.dryRun.forcedByEnv && data.dryRun.on} onClick={() => void dryRun(!data.dryRun.on)}>
              {data.dryRun.on ? 'Turn dry run off' : 'Turn dry run on'}
            </button>
          </div>

          <h2 className="mt-8 text-lg font-semibold">Allow a replay</h2>
          <form onSubmit={doReset} className="mt-3 flex flex-wrap gap-2">
            <select className={field} required value={reset.activityId} onChange={(e) => setReset((r) => ({ ...r, activityId: e.target.value }))} aria-label="Game">
              <option value="">Game or challenge day…</option>
              {data.rows.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
            <input className={`${field} min-w-0 flex-1`} required placeholder="Player email" value={reset.player} onChange={(e) => setReset((r) => ({ ...r, player: e.target.value }))} aria-label="Player email" />
            <button className={btn}>Reset run</button>
          </form>
        </>
      )}
    </Shell>
  );
}
