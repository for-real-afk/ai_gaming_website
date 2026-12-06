'use client';
// §10 admin sections: Unmapped · Users · Score adjustments · Game control · Audit log. All talk to /api/admin/tools.
import Link from 'next/link';
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import type { Adjustment, UnmappedRow } from '@/lib/admin/tools';
import type { AuditEntry } from '@/lib/audit';

const API = '/api/admin/tools';
const GO_LIVE_PHRASE = 'RESET FOR GO-LIVE'; // same as lib/admin/tools.ts (server-only); the server checks it
export const field = 'h-10 rounded-xl border border-line bg-transparent px-3 text-sm';
export const btn = 'h-10 rounded-xl bg-ink px-4 text-sm font-semibold text-bg disabled:opacity-50';
export const smallBtn = 'rounded-lg border border-line px-2.5 py-1 text-xs font-medium hover:border-ink/40';

export async function post(body: object, api = API): Promise<string | null> {
  const res = await fetch(api, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (res.ok) return null;
  return ((await res.json().catch(() => null)) as { error?: { message?: string } } | null)?.error?.message ?? 'That didn’t work.';
}

export function useView<T>(query: string, api = API): { data: T | null; error: string | null; reload: () => Promise<void> } {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    const res = await fetch(`${api}?${query}`, { cache: 'no-store' });
    const body = await res.json().catch(() => null);
    if (!res.ok) return setError(body?.error?.message ?? 'Could not load.');
    setError(null);
    setData(body as T);
  }, [query, api]);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { data, error, reload };
}

export function Shell({ title, intro, children }: { title: string; intro: string; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-4xl">
      <Link href="/admin" className="text-sm text-muted hover:text-ink">
        ← Admin
      </Link>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight md:text-4xl">{title}</h1>
      <p className="mt-2 max-w-2xl text-muted">{intro}</p>
      <div className="mt-6">{children}</div>
    </div>
  );
}

/** Confirmation + required reason in one step. null = cancelled. lead: the warning line above the question. */
export function askReason(what: string, lead = 'This affects all players.'): string | null {
  const r = window.prompt(`${lead ? lead + '\n' : ''}${what}\n\nReason (required, kept in the audit log):`);
  if (r === null) return null;
  if (r.trim().length >= 3) return r.trim();
  window.alert('A reason of at least 3 characters is required.');
  return null;
}

export const Msg = ({ text, kind = 'error' }: { text: string | null; kind?: 'error' | 'ok' }) =>
  text ? <p className={`mt-3 text-sm ${kind === 'error' ? 'text-danger' : 'text-ink'}`} role={kind === 'error' ? 'alert' : 'status'}>{text}</p> : null;

/* ---------- Unmapped ---------- */

const SOURCE_LABEL: Record<UnmappedRow['sources'][number], string> = { registered: 'Registered', scanner: 'Scanned a booth', submitter: 'Logged a solution' };

export function Unmapped() {
  const { data, error } = useView<{ rows: UnmappedRow[] }>('view=unmapped');
  return (
    <Shell title="Unmapped" intro="People who registered, scanned a booth or logged a solution but have no VP, or whose reporting line breaks. Their VP points wait here and attach as soon as HR records are fixed (People → import).">
      <Msg text={error} />
      {!data ? (
        <p className="text-muted">Loading…</p>
      ) : data.rows.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line p-6 text-muted">Everyone is linked to a VP.</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-line">
          <table className="w-full text-left text-sm">
            <thead className="bg-surface text-muted">
              <tr>
                <th className="px-3 py-2 font-medium">Person</th>
                <th className="px-3 py-2 font-medium">Why</th>
                <th className="px-3 py-2 font-medium">Seen as</th>
                <th className="px-3 py-2 text-right font-medium">Waiting</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r) => (
                <tr key={r.email} className="border-t border-line align-top">
                  <td className="px-3 py-2">
                    <span className="font-medium">{r.name ?? '—'}</span>
                    <span className="block text-xs text-muted">{r.email}</span>
                  </td>
                  <td className="px-3 py-2">{r.reason}</td>
                  <td className="px-3 py-2 text-muted">{r.sources.map((s) => SOURCE_LABEL[s]).join(', ')}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{r.pendingPoints} pts</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Shell>
  );
}

/* ---------- Score adjustments ---------- */

export function Adjustments() {
  const { data, error, reload } = useView<{ rows: Adjustment[] }>('view=adjustments');
  const [form, setForm] = useState({ kind: 'person' as 'person' | 'vp', target: '', delta: '', reason: '' });
  const [msg, setMsg] = useState<{ text: string; kind: 'ok' | 'error' } | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const err = await post({ action: 'adjust', kind: form.kind, target: form.target, delta: Number(form.delta), reason: form.reason });
    setMsg(err ? { kind: 'error', text: err } : { kind: 'ok', text: `Saved: ${Number(form.delta) > 0 ? '+' : ''}${form.delta} to ${form.target}.` });
    if (!err) {
      setForm((f) => ({ ...f, target: '', delta: '', reason: '' }));
      await reload();
    }
  };
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  return (
    <Shell title="Score adjustments" intro="Add or take away points with a reason. A person’s adjustment counts on The Ladder (overall, not a single day); a VP’s counts on the VP board. Every change is in the audit log.">
      <form onSubmit={submit} className="grid gap-3 rounded-2xl border border-line bg-card p-4 sm:grid-cols-[auto_1fr_8rem]">
        <select className={field} value={form.kind} onChange={set('kind')} aria-label="Who">
          <option value="person">Person</option>
          <option value="vp">VP</option>
        </select>
        <input className={field} type="email" required placeholder={form.kind === 'vp' ? 'VP email' : 'Person email'} value={form.target} onChange={set('target')} aria-label="Email" />
        <input className={field} type="number" required step={1} placeholder="± points" value={form.delta} onChange={set('delta')} aria-label="Points" />
        <input className={`${field} sm:col-span-2`} required minLength={3} maxLength={300} placeholder="Reason" value={form.reason} onChange={set('reason')} aria-label="Reason" />
        <button className={btn}>Save</button>
      </form>
      <Msg text={error} />
      {msg && <Msg text={msg.text} kind={msg.kind} />}
      {data && data.rows.length > 0 && (
        <ul className="mt-6 divide-y divide-line rounded-2xl border border-line text-sm">
          {data.rows.map((a) => (
            <li key={a.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-3 py-2.5">
              <span className={`w-14 font-semibold tabular-nums ${a.delta < 0 ? 'text-danger' : ''}`}>{a.delta > 0 ? `+${a.delta}` : a.delta}</span>
              <span className="min-w-0 flex-1">
                <span className="font-medium">{a.target}</span> <span className="text-muted">({a.kind === 'vp' ? 'VP' : 'person'})</span>
                <span className="block text-muted">{a.reason}</span>
              </span>
              <span className="text-xs text-muted">
                {a.actor} · {new Date(a.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })}
                {a.isTest && ' · test'}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Shell>
  );
}

/* ---------- Game control ---------- */

/* ---------- §11 Dry run and reset for go-live ---------- */

export function DryRun() {
  const { data, error, reload } = useView<{ on: boolean; forcedByEnv: boolean }>('view=dryrun');
  const [msg, setMsg] = useState<{ text: string; kind: 'ok' | 'error' } | null>(null);
  const [phrase, setPhrase] = useState('');
  const [busy, setBusy] = useState(false);
  const toggle = async (on: boolean) => {
    const reason = window.prompt(`This affects all players: turn the dry run ${on ? 'ON' : 'off'}? Reason (required):`);
    if (!reason?.trim()) return;
    const err = await post({ action: 'dry_run', on, reason });
    setMsg(err ? { kind: 'error', text: err } : { kind: 'ok', text: on ? 'Dry run is on. Everything written now is test data.' : 'Dry run is off.' });
    await reload();
    if (!err) window.location.reload(); // the banner lives in the root layout
  };
  const reset = async (e: FormEvent) => {
    e.preventDefault();
    if (!window.confirm('Delete every test row (game runs, scores, keys, challenge attempts, scans, logged solutions, adjustments) and turn the dry run off? This cannot be undone.')) return;
    setBusy(true);
    const res = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'go_live_reset', phrase }) });
    const body = (await res.json().catch(() => null)) as { deleted?: Record<string, number>; error?: { message?: string } } | null;
    setBusy(false);
    if (!res.ok) return setMsg({ kind: 'error', text: body?.error?.message ?? 'That didn’t work.' });
    const parts = Object.entries(body?.deleted ?? {}).filter(([, n]) => n > 0).map(([t, n]) => `${n} ${t.replaceAll('_', ' ')}`);
    setMsg({ kind: 'ok', text: `Reset done. Deleted ${parts.length ? parts.join(', ') : 'nothing'}. Dry run is off.` });
    setPhrase('');
    await reload();
  };
  return (
    <Shell title="Dry run and go-live" intro="During the dry run every game window is open and everything written is marked as test data. Reset for go-live deletes all of it; users, the people list and booth solutions stay. Both go in the audit log.">
      <Msg text={error} />
      {msg && <Msg text={msg.text} kind={msg.kind} />}
      {data && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-line px-4 py-3">
          <span className="min-w-0 flex-1 font-medium">
            Dry run is <strong className={data.on ? 'text-danger' : ''}>{data.on ? 'ON' : 'off'}</strong>
            {data.forcedByEnv && <span className="block text-xs text-muted">DRY_RUN=on is set on the server, so it stays on until that is removed.</span>}
          </span>
          <button type="button" className={btn} disabled={data.forcedByEnv && data.on} onClick={() => void toggle(!data.on)}>
            {data.on ? 'Turn dry run off' : 'Turn dry run on'}
          </button>
        </div>
      )}
      <h2 className="mt-8 text-lg font-semibold">Reset for go-live</h2>
      <p className="mt-1 text-sm text-muted">
        Type <span className="font-mono font-semibold text-ink">{GO_LIVE_PHRASE}</span> to confirm.
      </p>
      <form onSubmit={reset} className="mt-3 flex flex-wrap gap-2">
        <input className={`${field} min-w-0 flex-1`} value={phrase} onChange={(e) => setPhrase(e.target.value)} aria-label="Confirmation phrase" autoComplete="off" />
        <button className={`${btn} bg-danger`} disabled={busy || phrase.trim() !== GO_LIVE_PHRASE}>
          {busy ? 'Resetting…' : 'Reset for go-live'}
        </button>
      </form>
    </Shell>
  );
}

/* ---------- Audit log ---------- */

const show = (v: unknown) => (v === undefined ? '—' : typeof v === 'string' ? v : JSON.stringify(v));
/** One level of nesting flattened ("row.question"), so an edit's before/after compares field by field. */
function flat(v: unknown, prefix = ''): Record<string, unknown> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return { [prefix || 'value']: v };
  return Object.fromEntries(
    Object.entries(v as Record<string, unknown>).flatMap(([k, x]) => (x && typeof x === 'object' && !Array.isArray(x) && !prefix ? Object.entries(flat(x, k)) : [[prefix ? `${prefix}.${k}` : k, x]])),
  );
}

/** Before → after, changed fields only. */
function Changes({ before, after }: { before: unknown; after: unknown }) {
  const b = flat(before);
  const a = flat(after);
  const keys = [...new Set([...Object.keys(b), ...Object.keys(a)])].filter((k) => JSON.stringify(b[k]) !== JSON.stringify(a[k]));
  if (!keys.length) return <p className="mt-1 text-xs text-muted">No field changed.</p>;
  return (
    <ul className="mt-1 grid gap-0.5 text-xs">
      {keys.map((k) => (
        <li key={k} className="break-words">
          <span className="font-mono">{k}</span>: <span className="text-muted line-through">{show(b[k])}</span> → <span>{show(a[k])}</span>
        </li>
      ))}
    </ul>
  );
}

/** §6: read-only. Time, admin, action, target, reason, before/after; filter by admin, action type and date (IST). */
export function AuditLog() {
  const [f, setF] = useState({ actor: '', type: '', from: '', to: '' });
  const query = `view=audit&${new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString()}`;
  const { data, error } = useView<{ rows: AuditEntry[]; actors: string[]; types: string[] }>(query);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <Shell title="Audit log" intro="Every organiser change, newest first. Read-only: nothing here can be edited or deleted.">
      <div className="flex flex-wrap items-end gap-2 text-xs text-muted">
        <label>
          Admin
          <select className={`${field} mt-1 block`} value={f.actor} onChange={set('actor')}>
            <option value="">All</option>
            {data?.actors.map((a) => <option key={a}>{a}</option>)}
          </select>
        </label>
        <label>
          Action type
          <select className={`${field} mt-1 block`} value={f.type} onChange={set('type')}>
            <option value="">All</option>
            {data?.types.map((t) => <option key={t}>{t}</option>)}
          </select>
        </label>
        <label>
          From (IST)
          <input type="date" className={`${field} mt-1 block`} value={f.from} onChange={set('from')} />
        </label>
        <label>
          To (IST)
          <input type="date" className={`${field} mt-1 block`} value={f.to} onChange={set('to')} />
        </label>
      </div>
      <Msg text={error} />
      {!data ? (
        <p className="mt-4 text-muted">Loading…</p>
      ) : data.rows.length === 0 ? (
        <p className="mt-4 rounded-2xl border border-dashed border-line p-6 text-muted">Nothing matches.</p>
      ) : (
        <ul className="mt-4 divide-y divide-line rounded-2xl border border-line text-sm">
          {data.rows.map((e) => {
            const { reason, before, after, ...rest } = e.detail;
            return (
              <li key={e.id} className="px-3 py-2.5">
                <div className="flex flex-wrap items-baseline gap-x-3">
                  <span className="text-xs text-muted">{new Date(e.at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'medium' })}</span>
                  <span className="text-xs">{e.actor}</span>
                  <span className="font-mono text-xs">{e.action}</span>
                  <span className="min-w-0 flex-1 truncate font-medium">{e.target ?? ''}</span>
                </div>
                {reason !== undefined && <p className="mt-0.5 text-xs">Reason: {show(reason)}</p>}
                {(before !== undefined || after !== undefined) && <Changes before={before} after={after} />}
                {Object.keys(rest).length > 0 && (
                  <p className="mt-0.5 break-words text-xs text-muted">{Object.entries(rest).map(([k, v]) => `${k}: ${show(v)}`).join(' · ')}</p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Shell>
  );
}
