'use client';
// Admin → Questions (§5): edit any game's questions, preview them, switch drafts live, revert, import a CSV with a
// validation report, and set the Agent Breaker treasure (masked). Talks to /api/admin/questions.
import { useEffect, useMemo, useState, type ChangeEvent } from 'react';
import type { EditorQuestion, HistoryEntry, ImportLine } from '@/lib/questions/editor';
import type { Field, Row } from '@/lib/questions/games';
import { Msg, Shell, askReason, btn, field, post, smallBtn, useView } from './Tools';

const API = '/api/admin/questions';
const GAMES = [
  { id: 'breaker', name: 'Agent Breaker' },
  { id: 'escape', name: 'Midnight at the Lab' },
  { id: 'challenge', name: 'Daily challenge' },
  { id: 'hotseat', name: 'Hot Seat' },
] as const;
type GameId = (typeof GAMES)[number]['id'];
interface Open {
  id: string;
  row: Row;
  live: boolean;
  isNew: boolean;
}

async function call<T>(body: object): Promise<{ data: T | null; error: string | null }> {
  const res = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => null);
  return res.ok ? { data: json as T, error: null } : { data: null, error: json?.error?.message ?? 'That didn’t work.' };
}

export function Questions() {
  const [game, setGame] = useState<GameId>('breaker');
  const { data, error, reload } = useView<{ fields: Field[]; questions: EditorQuestion[] }>(`game=${game}`, API);
  const [filter, setFilter] = useState('');
  const [open, setOpen] = useState<Open | null>(null);
  const rows = useMemo(() => {
    const f = filter.trim().toLowerCase();
    return (data?.questions ?? []).filter((q) => !f || q.id.includes(f) || q.group.toLowerCase().includes(f) || Object.values(q.row).join(' ').toLowerCase().includes(f));
  }, [data, filter]);
  const pick = (g: GameId) => {
    setGame(g);
    setOpen(null);
  };
  const done = () => {
    setOpen(null);
    void reload();
  };

  return (
    <Shell title="Questions" intro="Edit every game’s questions. Each save is a new version: players keep the version they were served, and you can revert. Answers are on this page: organisers only.">
      <div className="flex flex-wrap gap-2" role="tablist">
        {GAMES.map((g) => (
          <button key={g.id} role="tab" aria-selected={game === g.id} onClick={() => pick(g.id)} className={`${smallBtn} ${game === g.id ? 'bg-ink text-bg' : ''}`}>
            {g.name}
          </button>
        ))}
      </div>
      {game === 'breaker' && <Treasure />}
      <Msg text={error} />
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <input className={`${field} w-64`} placeholder="Filter" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter questions" />
        {game !== 'hotseat' && data && (
          <button className={smallBtn} onClick={() => setOpen({ id: '', row: Object.fromEntries(data.fields.map((f) => [f.name, ''])), live: false, isNew: true })}>
            New question
          </button>
        )}
        <a className={smallBtn} href={`${API}?export=${game}`}>
          Export CSV
        </a>
        <span className="text-xs text-muted">{rows.length} questions</span>
      </div>
      {open && data && <Editor game={game} fields={data.fields} start={open} onDone={done} />}
      <ul className="mt-4 divide-y divide-line rounded-2xl border border-line">
        {rows.map((q) => (
          <li key={q.id} className="flex flex-wrap items-start gap-3 p-3 text-sm">
            <button className="min-w-0 flex-1 text-left" onClick={() => setOpen({ id: q.id, row: q.row, live: q.live, isNew: false })}>
              <span className="font-mono text-xs text-muted">{q.id}</span> <span className="text-xs text-muted">· {q.group}</span>
              <span className="block truncate">{q.row.question || q.row.prompt}</span>
            </button>
            <span className={`rounded-full px-2 py-0.5 text-xs ${q.live ? 'bg-ink text-bg' : 'border border-line'}`}>{q.live ? 'live' : 'draft'}</span>
            <span className="text-xs text-muted">{q.version ? `v${q.version}` : 'built in'}</span>
            {q.warnings.length > 0 && (
              <span className="text-xs text-danger" title={q.warnings.join('\n')}>
                ⚠ {q.warnings.length}
              </span>
            )}
          </li>
        ))}
      </ul>
      <Import game={game} onDone={() => void reload()} />
    </Shell>
  );
}

function FieldInput({ f, value, onChange }: { f: Field; value: string; onChange: (v: string) => void }) {
  if (f.choices)
    return (
      <select className={`${field} mt-1 w-full`} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="" />
        {f.choices.map((c) => (
          <option key={c}>{c}</option>
        ))}
      </select>
    );
  if (f.long) return <textarea className="mt-1 w-full rounded-xl border border-line bg-transparent p-2 text-sm" rows={3} value={value} onChange={(e) => onChange(e.target.value)} />;
  return <input className={`${field} mt-1 w-full`} value={value} placeholder={f.list ? 'one | two' : ''} onChange={(e) => onChange(e.target.value)} />;
}

function Editor({ game, fields, start, onDone }: { game: GameId; fields: Field[]; start: Open; onDone: () => void }) {
  const [id, setId] = useState(start.id);
  const [row, setRow] = useState<Row>(start.row);
  const [live, setLive] = useState(start.live);
  const [check, setCheck] = useState<{ errors: string[]; warnings: string[] } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [history, setHistory] = useState<{ builtin: Row | null; versions: HistoryEntry[] } | null>(null);
  useEffect(() => {
    setId(start.id);
    setRow(start.row);
    setLive(start.live);
    setCheck(null);
    setHistory(null);
  }, [start]);

  const runCheck = async () => {
    const r = await call<{ errors: string[]; warnings: string[] }>({ action: 'check', game, id: id || 'new', row });
    setCheck(r.data);
    setMsg(r.error);
  };
  const save = async () => {
    const reason = askReason(`Save ${id} (${live ? 'live' : 'draft'})?`, live ? 'Players get this version from their next question.' : '');
    if (!reason) return;
    const r = await call<{ warnings: string[] }>({ action: 'save', game, id, row, live, reason });
    if (r.error) return setMsg(r.error);
    if (r.data?.warnings.length) window.alert(`Saved. Source warnings (not blocking):\n\n${r.data.warnings.join('\n')}`);
    onDone();
  };
  const toggleLive = async () => {
    const reason = askReason(start.live ? `Switch ${id} back to draft?` : `Switch ${id} live?`);
    if (!reason) return;
    const r = await call<{ warnings: string[] }>({ action: 'live', game, id, live: !start.live, reason });
    if (r.error) return setMsg(r.error);
    if (r.data?.warnings.length) window.alert(`Live. Source warnings (not blocking):\n\n${r.data.warnings.join('\n')}`);
    onDone();
  };
  const loadHistory = async () => {
    const res = await fetch(`${API}?game=${game}&id=${encodeURIComponent(id)}`, { cache: 'no-store' });
    const json = await res.json().catch(() => null);
    if (!res.ok) return setMsg(json?.error?.message ?? 'Could not load.');
    setHistory(json);
  };
  const revert = async (version: number) => {
    const reason = askReason(`Revert ${id} to ${version ? `v${version}` : 'the built-in text'}?`);
    if (!reason) return;
    const err = await post({ action: 'revert', game, id, version, reason }, API);
    setMsg(err);
    if (!err) onDone();
  };
  const versioned = !start.isNew && game !== 'hotseat';

  return (
    <section className="mt-4 rounded-2xl border border-line bg-card p-4" aria-label="Edit question">
      <div className="grid gap-4 md:grid-cols-2">
        <div className="grid gap-2">
          <label className="text-xs text-muted">
            Id
            <input className={`${field} mt-1 w-full font-mono`} value={id} disabled={!start.isNew} onChange={(e) => setId(e.target.value.toLowerCase())} />
          </label>
          {fields.map((f) => (
            <label key={f.name} className="text-xs text-muted">
              {f.label}
              {f.required ? ' *' : ''}
              <FieldInput f={f} value={row[f.name] ?? ''} onChange={(v) => setRow({ ...row, [f.name]: v })} />
            </label>
          ))}
          {game !== 'hotseat' && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={live} onChange={(e) => setLive(e.target.checked)} /> Live (players can get it)
            </label>
          )}
        </div>
        <Preview game={game} row={row} />
      </div>
      {check && (
        <div className="mt-3 text-sm">
          {check.errors.length === 0 ? <p>No errors.</p> : check.errors.map((e) => <p key={e} className="text-danger">✗ {e}</p>)}
          {check.warnings.map((w) => (
            <p key={w} className="text-muted">
              ⚠ {w}
            </p>
          ))}
        </div>
      )}
      <Msg text={msg} />
      <div className="mt-3 flex flex-wrap gap-2">
        <button className={smallBtn} onClick={runCheck}>
          Check
        </button>
        <button className={btn} onClick={save} disabled={!id}>
          Save
        </button>
        {versioned && (
          <button className={smallBtn} onClick={toggleLive}>
            {start.live ? 'Back to draft' : 'Switch live'}
          </button>
        )}
        {versioned && (
          <button className={smallBtn} onClick={loadHistory}>
            History
          </button>
        )}
        <button className={smallBtn} onClick={onDone}>
          Close
        </button>
      </div>
      {game === 'hotseat' && <p className="mt-2 text-xs text-muted">Hot Seat: a save makes a new bank version and switches to it. To undo, switch the active bank back on Admin → Question banks.</p>}
      {history && (
        <ul className="mt-3 divide-y divide-line text-sm">
          {history.versions.map((v) => (
            <li key={v.version} className="flex flex-wrap items-center gap-2 py-2">
              <span className="font-mono text-xs">v{v.version}</span>
              <span className="text-xs text-muted">
                {new Date(v.at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} · {v.by} · {v.live ? 'live' : 'draft'} · {v.reason}
              </span>
              <button className={smallBtn} onClick={() => setRow(v.row)}>
                Load
              </button>
              <button className={smallBtn} onClick={() => revert(v.version)}>
                Revert to this
              </button>
            </li>
          ))}
          {history.builtin && (
            <li className="flex items-center gap-2 py-2">
              <span className="text-xs">Built in</span>
              <button className={smallBtn} onClick={() => revert(0)}>
                Revert to built in
              </button>
            </li>
          )}
        </ul>
      )}
    </section>
  );
}

function previewOptions(game: GameId, row: Row): { t: string; ok: boolean }[] {
  const letters = ['a', 'b', 'c', 'd'];
  if (game === 'breaker') return [row.correct, row.wrong_1, row.wrong_2, row.wrong_3].map((t, i) => ({ t, ok: i === 0 }));
  if (game === 'hotseat') return letters.map((l) => ({ t: row[`option_${l}`], ok: row.correct?.toLowerCase() === l }));
  if (game === 'escape') return [{ t: [row.answer, row.variants].filter(Boolean).join(' / '), ok: true }];
  if (row.type === 'safe_or_not') return ['safe', 'unsafe'].map((t) => ({ t, ok: row.answer === t }));
  if (row.type === 'quick_number') return [{ t: row.answer, ok: true }];
  return letters.filter((l) => row[`option_${l}`]).map((l) => ({ t: row[`option_${l}`], ok: row.answer === l }));
}

/** Roughly what the player sees, with the answer marked. */
function Preview({ game, row }: { game: GameId; row: Row }) {
  return (
    <div className="rounded-xl border border-line p-3 text-sm" aria-label="Preview">
      <p className="text-xs uppercase tracking-wide text-muted">Preview</p>
      {row.evidence && <p className="mt-2 rounded-lg bg-bg p-2 text-xs">{row.evidence}</p>}
      <p className="mt-2 font-medium">{row.question || row.prompt || '…'}</p>
      <ul className="mt-2 grid gap-1">
        {previewOptions(game, row)
          .filter((o) => o.t)
          .map((o, i) => (
            <li key={i} className={`rounded-lg border px-2 py-1 ${o.ok ? 'border-ink font-semibold' : 'border-line'}`}>
              {o.t} {o.ok && <span className="text-xs text-muted">(answer)</span>}
            </li>
          ))}
      </ul>
      {(row.hint || row.hint1) && <p className="mt-2 text-xs text-muted">Hint: {row.hint || row.hint1}</p>}
      {row.explanation && <p className="mt-1 text-xs text-muted">Lesson: {row.explanation}</p>}
    </div>
  );
}

function Import({ game, onDone }: { game: GameId; onDone: () => void }) {
  const [text, setText] = useState('');
  const [report, setReport] = useState<{ lines: ImportLine[]; saved: number } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  if (game === 'hotseat') return <p className="mt-6 text-sm text-muted">Hot Seat imports a whole bank: use Hot Seat bank import on Admin → Question banks.</p>;
  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    setText((await e.target.files?.[0]?.text()) ?? '');
    setReport(null);
  };
  const run = async (apply: boolean) => {
    const reason = apply ? askReason('Import every added or changed row as a new version?') : '';
    if (apply && !reason) return;
    const r = await call<{ lines: ImportLine[]; saved: number }>({ action: 'import', game, text, apply, reason: reason ?? '' });
    setMsg(r.error);
    setReport(r.data);
    if (apply && r.data?.saved) onDone();
  };
  const errors = report?.lines.filter((l) => l.action === 'error').length ?? 0;
  return (
    <section className="mt-8" aria-label="Import CSV">
      <h2 className="text-lg font-semibold">Import CSV</h2>
      <p className="text-sm text-muted">Same columns as Export CSV. Check the file first: nothing is saved until the report has no errors and you import.</p>
      <input type="file" accept=".csv,text/csv" className="mt-2 text-sm" onChange={onFile} aria-label="CSV file" />
      <div className="mt-2 flex gap-2">
        <button className={smallBtn} onClick={() => run(false)} disabled={!text}>
          Check file
        </button>
        <button className={btn} onClick={() => run(true)} disabled={!report || errors > 0}>
          Import
        </button>
      </div>
      <Msg text={msg} />
      {report && (
        <div className="mt-3 text-sm">
          <p>
            {['add', 'edit', 'same', 'error'].map((a) => `${report.lines.filter((l) => l.action === a).length} ${a}`).join(' · ')}
            {report.saved ? ` · saved ${report.saved}` : ''}
          </p>
          <ul className="mt-2 grid gap-1">
            {report.lines
              .filter((l) => l.action !== 'same')
              .map((l) => (
                <li key={l.row}>
                  Row {l.row} <span className="font-mono">{l.id}</span>: {l.action}
                  {l.errors.map((e) => (
                    <span key={e} className="block text-danger">
                      ✗ {e}
                    </span>
                  ))}
                  {l.warnings.map((w) => (
                    <span key={w} className="block text-muted">
                      ⚠ {w}
                    </span>
                  ))}
                </li>
              ))}
          </ul>
        </div>
      )}
    </section>
  );
}

/** The Agent Breaker treasure: masked here, never in git; a change needs a reason and is audited (without the values). */
function Treasure() {
  const { data, reload } = useView<{ set: boolean; clue: string; key: string }>('treasure=1', API);
  const [clue, setClue] = useState('');
  const [key, setKey] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const save = async () => {
    const reason = askReason('Change the treasure?', 'Players who break the guardian from now see the new clue and key.');
    if (!reason) return;
    const err = await post({ action: 'treasure', clue, key, reason }, API);
    setMsg(err);
    if (err) return;
    setClue('');
    setKey('');
    void reload();
  };
  return (
    <section className="mt-4 rounded-2xl border border-line p-4 text-sm" aria-label="Treasure">
      <p className="font-medium">Treasure {data ? (data.set ? '· set' : '· NOT SET (placeholder)') : ''}</p>
      {data && (
        <p className="mt-1 font-mono text-xs text-muted">
          clue {data.clue} · key {data.key}
        </p>
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        <input className={`${field} w-72`} placeholder="New clue (blank = keep)" value={clue} onChange={(e) => setClue(e.target.value)} aria-label="New clue" autoComplete="off" />
        <input className={`${field} w-48`} type="password" placeholder="New key (blank = keep)" value={key} onChange={(e) => setKey(e.target.value)} aria-label="New key" autoComplete="off" />
        <button className={btn} onClick={save} disabled={!clue && !key}>
          Save treasure
        </button>
      </div>
      <Msg text={msg} />
    </section>
  );
}
