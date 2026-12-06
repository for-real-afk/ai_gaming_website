'use client';
// Admin → Adoption: scans per solution with a stacked bar. Double-click (or Enter on) a row for every scanner.
import { useEffect, useState } from 'react';
import type { AdoptionRow, ScanDetail } from '@/lib/scans/service';
import type { ScanChoice } from '@/lib/scans/model';

const API = '/api/admin/adoption';
const CHOICES: readonly { id: ScanChoice; label: string; bar: string }[] = [
  { id: 'adopt', label: 'Adopt', bar: 'bg-accent' },
  { id: 'adopt_changes', label: 'With changes', bar: 'bg-muted' },
  { id: 'no', label: 'Do not adopt', bar: 'bg-line' },
];
const LABEL = Object.fromEntries(CHOICES.map((c) => [c.id, c.label])) as Record<ScanChoice, string>;

export function Adoption() {
  const [rows, setRows] = useState<AdoptionRow[] | null>(null);
  const [open, setOpen] = useState<AdoptionRow | null>(null);
  const [detail, setDetail] = useState<ScanDetail[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetch(API, { cache: 'no-store' })
      .then(async (r) => {
        const body = await r.json().catch(() => null);
        if (!r.ok) throw new Error(body?.error?.message ?? 'Could not load adoption.');
        setRows(body.rows);
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  useEffect(() => {
    if (!open) return;
    setDetail(null);
    void fetch(`${API}?solution=${encodeURIComponent(open.id)}`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((b) => setDetail(b.rows ?? []))
      .catch(() => setDetail([]));
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(null);
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [open]);

  return (
    <div className="mx-auto max-w-6xl">
      <p className="text-sm text-muted">Admin · organisers only</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight md:text-5xl">Adoption</h1>
      <p className="mt-3 max-w-2xl text-muted">What leads and managers said at each booth. Double-click a row to see every scanner.</p>
      <div className="mt-6 flex flex-wrap items-center gap-4 text-sm">
        <a href={`${API}?format=csv`} className="rounded-xl border border-line px-4 py-2 font-medium">
          Export CSV
        </a>
        <span className="flex flex-wrap gap-3 text-muted">
          {CHOICES.map((c) => (
            <span key={c.id} className="flex items-center gap-1.5">
              <span className={`h-2.5 w-2.5 rounded-sm ${c.bar}`} /> {c.label}
            </span>
          ))}
        </span>
      </div>
      {error && (
        <p role="alert" className="mt-4 text-danger">
          {error}
        </p>
      )}

      <div className="mt-6 overflow-x-auto rounded-2xl border border-line">
        <table className="w-full min-w-[680px] text-left text-sm">
          <thead className="bg-surface text-muted">
            <tr>
              <th className="px-3 py-2 font-medium">Solution</th>
              <th className="px-3 py-2 font-medium">Scans</th>
              {CHOICES.map((c) => (
                <th key={c.id} className="px-3 py-2 font-medium">
                  {c.label}
                </th>
              ))}
              <th className="w-1/3 px-3 py-2 font-medium">Split</th>
            </tr>
          </thead>
          <tbody>
            {rows === null && !error && (
              <tr>
                <td colSpan={6} className="px-3 py-6 text-muted">
                  Loading…
                </td>
              </tr>
            )}
            {rows?.map((r) => (
              <tr
                key={r.id}
                tabIndex={0}
                onDoubleClick={() => setOpen(r)}
                onKeyDown={(e) => e.key === 'Enter' && setOpen(r)}
                className="cursor-pointer select-none border-t border-line hover:bg-surface focus:bg-surface focus:outline-none"
                title="Double-click for details"
              >
                <td className="px-3 py-2">
                  <span className="font-semibold">{r.name}</span>
                  {r.team && <span className="block text-xs text-muted">{r.team}</span>}
                </td>
                <td className="px-3 py-2 tabular-nums">{r.total}</td>
                {CHOICES.map((c) => (
                  <td key={c.id} className="px-3 py-2 tabular-nums">
                    {r.counts[c.id]}
                  </td>
                ))}
                <td className="px-3 py-2">
                  <div className="flex h-3 w-full overflow-hidden rounded-full bg-surface" aria-label={CHOICES.map((c) => `${c.label} ${r.counts[c.id]}`).join(', ')}>
                    {r.total > 0 && CHOICES.map((c) => <span key={c.id} className={c.bar} style={{ width: `${(100 * r.counts[c.id]) / r.total}%` }} />)}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {open && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/30" onClick={() => setOpen(null)}>
          <aside
            role="dialog"
            aria-modal="true"
            aria-label={`Scans for ${open.name}`}
            className="h-full w-full max-w-2xl overflow-y-auto bg-bg p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-xl font-semibold">{open.name}</h2>
                <p className="text-sm text-muted">{open.total} scans</p>
              </div>
              <button className="rounded-lg border border-line px-3 py-1 text-sm" onClick={() => setOpen(null)} autoFocus>
                Close
              </button>
            </div>
            <a href={`${API}?solution=${encodeURIComponent(open.id)}&format=csv`} className="mt-4 inline-block text-sm underline underline-offset-4">
              Export these scans (CSV)
            </a>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead className="text-muted">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Name</th>
                    <th className="py-2 pr-3 font-medium">Role</th>
                    <th className="py-2 pr-3 font-medium">VP</th>
                    <th className="py-2 pr-3 font-medium">Choice</th>
                    <th className="py-2 pr-3 font-medium">Comment</th>
                    <th className="py-2 font-medium">Time</th>
                  </tr>
                </thead>
                <tbody>
                  {detail === null && (
                    <tr>
                      <td colSpan={6} className="py-4 text-muted">
                        Loading…
                      </td>
                    </tr>
                  )}
                  {detail?.map((d) => (
                    <tr key={d.email} className="border-t border-line align-top">
                      <td className="py-2 pr-3">
                        {d.name}
                        <span className="block text-xs text-muted">{d.email}</span>
                      </td>
                      <td className="py-2 pr-3 capitalize">{d.role || '—'}</td>
                      <td className="py-2 pr-3">{d.vp}</td>
                      <td className="py-2 pr-3">{LABEL[d.choice]}</td>
                      <td className="py-2 pr-3">{d.comment || <span className="text-muted">—</span>}</td>
                      <td className="whitespace-nowrap py-2 tabular-nums text-muted">
                        {new Date(d.at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                        {d.isTest ? ' · test' : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
