'use client';
// Admin → Solutions and QR codes: add/edit booths, CSV bulk import, QR code per solution (PNG/SVG), all QR codes as a ZIP.
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { AdminSolution, BaselineStatus } from '@/lib/scans/service';
import { VP_POINTS } from '@/lib/points';

type Form = Record<'id' | 'name' | 'description' | 'presenting_team' | 'owner_vp_email' | 'booth_day', string> & { pre_event: boolean; active: boolean };
const EMPTY: Form = { id: '', name: '', description: '', presenting_team: '', owner_vp_email: '', booth_day: '', pre_event: false, active: true };
const API = '/api/admin/solutions';
const input = 'h-10 w-full rounded-xl border border-line bg-transparent px-3 text-sm';

const toForm = (s: AdminSolution): Form => ({
  id: s.id,
  name: s.name,
  description: s.description,
  presenting_team: s.team,
  owner_vp_email: s.ownerVpEmail ?? '',
  booth_day: s.boothDay ? String(s.boothDay) : '',
  pre_event: s.preEvent,
  active: s.active,
});

export function Solutions() {
  const [list, setList] = useState<AdminSolution[] | null>(null);
  const [form, setForm] = useState<Form>(EMPTY);
  const [editing, setEditing] = useState<string | null>(null);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [baseline, setBaselineState] = useState<BaselineStatus | null>(null);

  const load = useCallback(async () => {
    const res = await fetch(API, { cache: 'no-store' });
    const body = await res.json().catch(() => null);
    if (!res.ok) return setMessage({ kind: 'error', text: body?.error?.message ?? 'Could not load solutions.' });
    setList(body.solutions);
    setBaselineState(body.baseline);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  async function post(payload: object): Promise<Record<string, unknown>> {
    const res = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
    const body = await res.json().catch(() => null);
    if (!res.ok) throw new Error(body?.error?.message ?? `Request failed (${res.status}).`);
    return body;
  }
  async function run(fn: () => Promise<string>) {
    setBusy(true);
    setMessage(null);
    try {
      setMessage({ kind: 'ok', text: await fn() });
      await load();
    } catch (e) {
      setMessage({ kind: 'error', text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  const save = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const { pre_event, active, ...text } = form;
      await post({ action: 'save', editing, solution: { ...text, pre_event: String(pre_event), active: String(active) } });
      setForm(EMPTY);
      setEditing(null);
      return editing ? `Saved ${form.name}.` : `Added ${form.name}. Its QR code is ready.`;
    });
  };
  const importCsv = (file: File) =>
    run(async () => {
      const r = (await post({ action: 'import', text: await file.text() })) as { added: number; updated: number; errors: string[] };
      return `Imported: ${r.added} added, ${r.updated} updated.${r.errors.length ? ` Skipped ${r.errors.length}: ${r.errors.slice(0, 3).join(' · ')}` : ''}`;
    });

  const toggleBaseline = (on: boolean) =>
    run(async () => {
      await post({ action: 'baseline', on });
      return on ? 'Booth baseline applied with the current pre-event solutions.' : 'Booth baseline removed.';
    });

  const set = (k: keyof Form) => (e: { target: { value: string; checked?: boolean; type?: string } }) =>
    setForm((f) => ({ ...f, [k]: e.target.type === 'checkbox' ? Boolean(e.target.checked) : e.target.value }));

  return (
    <div className="mx-auto max-w-6xl">
      <p className="text-sm text-muted">Admin · organisers only</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight md:text-5xl">Solutions and QR codes</h1>
      <p className="mt-3 max-w-2xl text-muted">Each booth gets a QR code for its last slide. Leads and managers scan it to record their adoption choice; their VP gets the points.</p>

      <div className="mt-6 flex flex-wrap items-center gap-3 text-sm">
        <a href={`${API}?zip=1`} className="rounded-xl bg-accent px-4 py-2 font-semibold text-accent-ink">
          Download all QR codes (ZIP)
        </a>
        <label className="cursor-pointer rounded-xl border border-line px-4 py-2 font-medium">
          Import CSV
          <input type="file" accept=".csv,text/csv" className="sr-only" disabled={busy} onChange={(e) => e.target.files?.[0] && void importCsv(e.target.files[0])} />
        </label>
        <a href={`${API}?template=1`} className="text-muted underline underline-offset-4">
          CSV template
        </a>
      </div>
      {message && (
        <p role={message.kind === 'error' ? 'alert' : 'status'} className={`mt-4 text-sm ${message.kind === 'error' ? 'text-danger' : ''}`}>
          {message.text}
        </p>
      )}

      {baseline && (
        <section className="mt-8 rounded-2xl border border-line bg-card p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">Booth baseline</h2>
              <p className="mt-1 max-w-xl text-sm text-muted">
                Each solution built before AI Week gives its owner VP {VP_POINTS.baseline} points. It shows as “Booth baseline” in the VP board breakdown and
                always uses the current list, so edits here update it.
              </p>
            </div>
            <div className="flex gap-2">
              <button disabled={busy} onClick={() => void toggleBaseline(true)} className="rounded-xl bg-ink px-4 py-2 text-sm font-semibold text-bg disabled:opacity-50">
                {baseline.on ? 'Recalculate' : 'Apply'}
              </button>
              {baseline.on && (
                <button disabled={busy} onClick={() => void toggleBaseline(false)} className="rounded-xl border border-line px-4 py-2 text-sm font-medium disabled:opacity-50">
                  Remove
                </button>
              )}
            </div>
          </div>
          <p className="mt-3 text-sm">
            <span className={`font-semibold ${baseline.on ? '' : 'text-muted'}`}>{baseline.on ? 'On' : 'Off'}</span>
            {baseline.on && baseline.appliedAt && (
              <span className="text-muted"> · applied {new Date(baseline.appliedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
            )}
            {' · '}
            {baseline.vps.length
              ? baseline.vps.map((v) => `${v.name} ${v.points}`).join(' · ')
              : 'No pre-event solutions yet'}
          </p>
          {baseline.unowned.length > 0 && (
            <p className="mt-2 text-sm text-danger">No owner VP, so no points: {baseline.unowned.join(', ')}</p>
          )}
        </section>
      )}

      <form onSubmit={save} className="mt-8 grid gap-3 rounded-2xl border border-line bg-card p-4 md:grid-cols-6">
        <h2 className="text-lg font-semibold md:col-span-6">{editing ? `Edit ${editing}` : 'Add a solution'}</h2>
        <label className="md:col-span-2 text-sm">
          Name
          <input className={input} required maxLength={80} value={form.name} onChange={set('name')} />
        </label>
        <label className="text-sm">
          Id <span className="text-muted">(optional)</span>
          <input className={input} value={form.id} onChange={set('id')} disabled={!!editing} placeholder="from the name" />
        </label>
        <label className="text-sm">
          Presenting team
          <input className={input} maxLength={80} value={form.presenting_team} onChange={set('presenting_team')} />
        </label>
        <label className="text-sm">
          Owner VP email
          <input className={input} type="email" value={form.owner_vp_email} onChange={set('owner_vp_email')} />
        </label>
        <label className="text-sm">
          Booth day <span className="text-muted">(1–5)</span>
          <input className={input} inputMode="numeric" value={form.booth_day} onChange={set('booth_day')} />
        </label>
        <label className="md:col-span-4 text-sm">
          Short description
          <input className={input} maxLength={280} value={form.description} onChange={set('description')} />
        </label>
        <label className="flex items-center gap-2 self-end text-sm">
          <input type="checkbox" checked={form.pre_event} onChange={set('pre_event')} /> Built before AI Week
        </label>
        <label className="flex items-center gap-2 self-end text-sm">
          <input type="checkbox" checked={form.active} onChange={set('active')} /> Active
        </label>
        <div className="flex gap-3 md:col-span-6">
          <button disabled={busy} className="rounded-xl bg-ink px-4 py-2 text-sm font-semibold text-bg disabled:opacity-50">
            {editing ? 'Save' : 'Add'}
          </button>
          {editing && (
            <button type="button" className="text-sm text-muted underline" onClick={() => (setEditing(null), setForm(EMPTY))}>
              Cancel
            </button>
          )}
        </div>
      </form>

      <div className="mt-8 overflow-x-auto rounded-2xl border border-line">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="bg-surface text-muted">
            <tr>
              <th className="px-3 py-2 font-medium">QR</th>
              <th className="px-3 py-2 font-medium">Solution</th>
              <th className="px-3 py-2 font-medium">Owner VP</th>
              <th className="px-3 py-2 font-medium">Day</th>
              <th className="px-3 py-2 font-medium">Pre-event</th>
              <th className="px-3 py-2 font-medium">Scans</th>
              <th className="px-3 py-2 font-medium">Download</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {list === null && (
              <tr>
                <td colSpan={8} className="px-3 py-6 text-muted">
                  Loading…
                </td>
              </tr>
            )}
            {list?.length === 0 && (
              <tr>
                <td colSpan={8} className="px-3 py-6 text-muted">
                  No solutions yet. Add one above or import a CSV.
                </td>
              </tr>
            )}
            {list?.map((s) => (
              <tr key={s.id} className={`border-t border-line align-middle ${s.active ? '' : 'opacity-50'}`}>
                <td className="px-3 py-2">
                  {/* eslint-disable-next-line @next/next/no-img-element -- generated per request */}
                  <img src={`${API}?qr=${s.id}&format=svg`} alt={`QR code for ${s.name}`} width={56} height={64} className="rounded bg-white" />
                </td>
                <td className="px-3 py-2">
                  <span className="font-semibold">{s.name}</span>
                  <span className="block text-xs text-muted">
                    {s.id}
                    {s.team ? ` · ${s.team}` : ''}
                    {s.active ? '' : ' · inactive'}
                  </span>
                </td>
                <td className="px-3 py-2">{s.ownerVpName ?? s.ownerVpEmail ?? <span className="text-muted">—</span>}</td>
                <td className="px-3 py-2 tabular-nums">{s.boothDay ?? '—'}</td>
                <td className="px-3 py-2">{s.preEvent ? 'Yes' : 'No'}</td>
                <td className="px-3 py-2 tabular-nums">{s.scans}</td>
                <td className="whitespace-nowrap px-3 py-2">
                  <a className="underline underline-offset-4" href={`${API}?qr=${s.id}&format=png`}>
                    PNG
                  </a>{' '}
                  ·{' '}
                  <a className="underline underline-offset-4" href={`${API}?qr=${s.id}&format=svg`}>
                    SVG
                  </a>
                </td>
                <td className="px-3 py-2 text-right">
                  <button
                    className="rounded-lg border border-line px-3 py-1 text-xs font-medium"
                    onClick={() => {
                      setEditing(s.id);
                      setForm(toForm(s));
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                  >
                    Edit
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
