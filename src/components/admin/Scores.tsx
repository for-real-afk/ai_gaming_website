'use client';
// Admin → Scores (§4): runs per game with filters, a player drill-down (runs, ledger, adjust), void / un-void,
// allow a replay, CSV exports, recompute and reconcile. Every change asks for a reason (audit log).
import { useState, type FormEvent } from 'react';
import type { LedgerRow, ReconcileRow, RunRow } from '@/lib/admin/scores';
import { Msg, Shell, askReason, btn, field, post, smallBtn, useView } from './Tools';

const API = '/api/admin/scores';
type Note = { text: string; kind: 'ok' | 'error' } | null;
const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const CHECK_LABEL: Record<string, string> = {
  score_without_run: 'Scores with no run behind them',
  score_not_on_people_list: 'Scores for people not on the people list',
  ladder_differs_from_ledger: 'Ladder totals that differ from the ledger',
};

function Reconcile({ rows }: { rows: ReconcileRow[] }) {
  return (
    <ul className="mt-2 divide-y divide-line rounded-2xl border border-line text-sm">
      {rows.map((r) => (
        <li key={r.check} className="px-3 py-2">
          <span className={r.problems ? 'font-semibold text-danger' : ''}>
            {CHECK_LABEL[r.check] ?? r.check}: {r.problems}
          </span>
          {r.sample && <span className="block break-all text-xs text-muted">{r.sample}</span>}
        </li>
      ))}
    </ul>
  );
}

function Player({ email, games, onChange }: { email: string; games: ReadonlyMap<string, string>; onChange: () => void }) {
  const { data, error, reload } = useView<{ runs: RunRow[]; ledger: LedgerRow[]; total: number }>(`view=player&email=${encodeURIComponent(email)}`, API);
  const [adj, setAdj] = useState({ delta: '', reason: '' });
  const [msg, setMsg] = useState<Note>(null);
  const adjust = async (e: FormEvent) => {
    e.preventDefault();
    if (!window.confirm(`${Number(adj.delta) > 0 ? 'Add' : 'Take away'} ${Math.abs(Number(adj.delta))} points for ${email}?`)) return;
    const err = await post({ action: 'adjust', kind: 'person', target: email, delta: Number(adj.delta), reason: adj.reason });
    setMsg(err ? { kind: 'error', text: err } : { kind: 'ok', text: 'Adjustment saved.' });
    if (!err) {
      setAdj({ delta: '', reason: '' });
      await reload();
      onChange();
    }
  };
  return (
    <section className="mt-4 rounded-2xl border border-line bg-card p-4 text-sm" aria-label={`Player ${email}`}>
      <h3 className="break-all font-semibold">{email}</h3>
      <Msg text={error} />
      {data && (
        <>
          <p className="mt-1">
            Ledger total: <strong>{data.total}</strong> points
          </p>
          <h4 className="mt-3 font-medium">Runs</h4>
          <ul className="mt-1 space-y-1">
            {data.runs.map((r) => (
              <li key={r.activityId}>
                {games.get(r.activityId) ?? r.activityId}: score {r.score}, {r.points} points{r.voided ? ' (voided)' : ''}
                {r.isTest ? ' (test)' : ''}
              </li>
            ))}
            {data.runs.length === 0 && <li className="text-muted">No runs.</li>}
          </ul>
          <h4 className="mt-3 font-medium">Ledger</h4>
          <ul className="mt-1 space-y-1">
            {data.ledger.map((l, i) => (
              <li key={i}>
                {when(l.at)} · {l.source} {l.activityId ? (games.get(l.activityId) ?? l.activityId) : ''} · {l.points > 0 ? '+' : ''}
                {l.points}
                {l.note ? ` · ${l.note}` : ''}
              </li>
            ))}
          </ul>
        </>
      )}
      <form onSubmit={adjust} className="mt-3 flex flex-wrap gap-2">
        <input className={`${field} w-28`} type="number" required step={1} placeholder="± points" value={adj.delta} onChange={(e) => setAdj({ ...adj, delta: e.target.value })} aria-label="Points to add or take away" />
        <input className={`${field} min-w-0 flex-1`} required minLength={3} maxLength={300} placeholder="Reason" value={adj.reason} onChange={(e) => setAdj({ ...adj, reason: e.target.value })} aria-label="Adjustment reason" />
        <button className={btn}>Adjust</button>
      </form>
      {msg && <Msg text={msg.text} kind={msg.kind} />}
    </section>
  );
}

export function Scores({ games }: { games: readonly { id: string; name: string }[] }) {
  const names = new Map(games.map((g) => [g.id, g.name]));
  const [filter, setFilter] = useState({ activityId: '', player: '', test: false });
  const [query, setQuery] = useState('view=runs');
  const { data, error, reload } = useView<{ rows: RunRow[] }>(query, API);
  const [msg, setMsg] = useState<Note>(null);
  const [checks, setChecks] = useState<ReconcileRow[] | null>(null);
  const [player, setPlayer] = useState<string | null>(null);

  const search = (e: FormEvent) => {
    e.preventDefault();
    setQuery(`view=runs&activityId=${encodeURIComponent(filter.activityId)}&player=${encodeURIComponent(filter.player)}${filter.test ? '&test=1' : ''}`);
  };
  const act = async (body: object, ok: string) => {
    const err = await post(body, API);
    setMsg(err ? { kind: 'error', text: err } : { kind: 'ok', text: ok });
    await reload();
  };
  const voidRun = (r: RunRow) => {
    const game = names.get(r.activityId) ?? r.activityId;
    const what = r.voided
      ? `Un-void ${r.playerEmail}’s ${game} run? It goes back on the boards and the ledger.`
      : `Void ${r.playerEmail}’s ${game} run? It leaves every board and ${r.points} points come off the ledger. They can’t replay unless you allow it.`;
    const reason = askReason(what, '');
    if (reason) void act({ action: 'void', activityId: r.activityId, player: r.playerEmail, void: !r.voided, reason }, r.voided ? 'Run restored.' : 'Run voided.');
  };
  const replay = (r: RunRow) => {
    const reason = askReason(`Allow ${r.playerEmail} to replay ${names.get(r.activityId) ?? r.activityId}? Their run, score and key are deleted.`, '');
    if (reason) void act({ action: 'replay', activityId: r.activityId, player: r.playerEmail, reason }, 'Replay allowed.');
  };
  const runChecks = async (recompute: boolean) => {
    const res = recompute
      ? await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'recompute' }) })
      : await fetch(`${API}?view=reconcile`, { cache: 'no-store' });
    const body = await res.json().catch(() => null);
    if (!res.ok) return setMsg({ kind: 'error', text: body?.error?.message ?? 'That didn’t work.' });
    setChecks(body.rows);
    setMsg({ kind: 'ok', text: recompute ? 'Boards recomputed on this server; the others refresh within 15 seconds.' : 'Reconcile done.' });
  };

  return (
    <Shell title="Scores" intro="Every scored run, the ledger behind The Ladder, and the fixes: void a run, allow a replay, adjust points. Every change asks for a reason and goes in the audit log.">
      <form onSubmit={search} className="flex flex-wrap gap-2">
        <select className={field} value={filter.activityId} onChange={(e) => setFilter({ ...filter, activityId: e.target.value })} aria-label="Game">
          <option value="">All games</option>
          {games.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
        <input className={`${field} min-w-0 flex-1`} placeholder="Player email (part)" value={filter.player} onChange={(e) => setFilter({ ...filter, player: e.target.value })} aria-label="Player" />
        <label className="flex items-center gap-1 text-sm">
          <input type="checkbox" checked={filter.test} onChange={(e) => setFilter({ ...filter, test: e.target.checked })} /> test runs
        </label>
        <button className={btn}>Show</button>
      </form>
      <div className="mt-3 flex flex-wrap gap-2 text-sm">
        <a className={smallBtn} href={`${API}?export=runs`} download>
          Runs CSV
        </a>
        <a className={smallBtn} href={`${API}?export=ledger`} download>
          Ledger CSV
        </a>
        <button type="button" className={smallBtn} onClick={() => void runChecks(false)}>
          Reconcile
        </button>
        <button type="button" className={smallBtn} onClick={() => void runChecks(true)}>
          Recompute boards
        </button>
      </div>
      <Msg text={error} />
      {msg && <Msg text={msg.text} kind={msg.kind} />}
      {checks && <Reconcile rows={checks} />}
      {player && <Player key={player} email={player} games={names} onChange={() => void reload()} />}
      {data && (
        <>
          <p className="mt-4 text-sm text-muted">{data.rows.length} runs</p>
          <ul className="mt-2 divide-y divide-line rounded-2xl border border-line">
            {data.rows.map((r) => (
              <li key={`${r.activityId}:${r.playerEmail}`} className="flex flex-wrap items-center gap-2 px-3 py-2.5 text-sm">
                <div className="min-w-0 flex-1 basis-56">
                  <button type="button" className="max-w-full truncate text-left font-medium underline-offset-2 hover:underline" onClick={() => setPlayer(r.playerEmail)}>
                    {r.playerEmail}
                  </button>
                  <p className="text-xs text-muted">
                    {names.get(r.activityId) ?? r.activityId} · score {r.score} · {r.rank ? `#${r.rank}` : 'unranked'} · {r.points} points · {when(r.reachedAt)}
                    {r.voided && <span className="ml-2 font-bold text-danger">VOIDED</span>}
                    {r.isTest && <span className="ml-2 text-danger">test</span>}
                  </p>
                </div>
                <div className="flex gap-1.5">
                  <button type="button" className={`${smallBtn} ${r.voided ? '' : 'border-danger text-danger'}`} onClick={() => voidRun(r)}>
                    {r.voided ? 'Un-void' : 'Void'}
                  </button>
                  <button type="button" className={smallBtn} onClick={() => replay(r)}>
                    Allow replay
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </Shell>
  );
}
