'use client';
// Admin → Solutions log: every logged solution with its VP. Filter by VP, tool and date; reject with a reason
// (points drop to 0) or change the tool (points recalculate); CSV export of the filtered view.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { SOLUTION_TOOL_LABEL, SOLUTION_TOOLS, type SolutionTool } from '@/lib/points';
import type { AdminCreation } from '@/lib/creations/service';

const API = '/api/admin/solutions-log';
const field = 'h-10 rounded-xl border border-line bg-transparent px-3 text-sm';

export function SolutionsLog() {
  const [filter, setFilter] = useState({ vp: '', tool: '', from: '', to: '' });
  const [data, setData] = useState<{ rows: AdminCreation[]; vps: { email: string; name: string }[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const qs = useMemo(() => new URLSearchParams(Object.entries(filter).filter(([, v]) => v)).toString(), [filter]);

  const load = useCallback(async () => {
    const res = await fetch(`${API}?${qs}`, { cache: 'no-store' });
    const body = await res.json().catch(() => null);
    if (!res.ok) return setError(body?.error?.message ?? 'Could not load the log.');
    setError(null);
    setData(body);
  }, [qs]);
  useEffect(() => {
    void load();
  }, [load]);

  async function act(payload: object) {
    const res = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
    const body = await res.json().catch(() => null);
    if (!res.ok) return setError(body?.error?.message ?? 'That didn’t work.');
    await load();
  }
  const reject = (c: AdminCreation) => {
    const reason = window.prompt(`Reject “${c.description.slice(0, 60)}”? Reason (shown to ${c.submitterName}):`);
    if (reason?.trim()) void act({ action: 'reject', id: c.id, reason });
  };
  const set = (k: keyof typeof filter) => (e: { target: { value: string } }) => setFilter((f) => ({ ...f, [k]: e.target.value }));
  const total = data?.rows.reduce((s, r) => s + r.points, 0) ?? 0;

  return (
    <div className="mx-auto max-w-6xl">
      <p className="text-sm text-muted">Admin · organisers only</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight md:text-5xl">Solutions log</h1>
      <p className="mt-3 max-w-2xl text-muted">Solutions people logged this week. Points go to the submitter’s VP.</p>

      <div className="mt-6 flex flex-wrap items-end gap-3 text-sm">
        <label>
          VP
          <select className={`${field} block`} value={filter.vp} onChange={set('vp')}>
            <option value="">All VPs</option>
            {data?.vps.map((v) => (
              <option key={v.email} value={v.email}>
                {v.name}
              </option>
            ))}
            <option value="unmapped">Unmapped</option>
          </select>
        </label>
        <label>
          Tool
          <select className={`${field} block`} value={filter.tool} onChange={set('tool')}>
            <option value="">All tools</option>
            {SOLUTION_TOOLS.map((t) => (
              <option key={t} value={t}>
                {SOLUTION_TOOL_LABEL[t]}
              </option>
            ))}
          </select>
        </label>
        <label>
          From
          <input type="date" className={`${field} block`} value={filter.from} onChange={set('from')} />
        </label>
        <label>
          To
          <input type="date" className={`${field} block`} value={filter.to} onChange={set('to')} />
        </label>
        <a href={`${API}?${qs}${qs ? '&' : ''}format=csv`} className="rounded-xl border border-line px-4 py-2 font-medium">
          Export CSV
        </a>
      </div>
      {error && (
        <p role="alert" className="mt-4 text-danger">
          {error}
        </p>
      )}
      {data && (
        <p className="mt-4 text-sm text-muted">
          {data.rows.length} solutions · {total} VP points
        </p>
      )}

      <div className="mt-3 overflow-x-auto rounded-2xl border border-line">
        <table className="w-full min-w-[860px] text-left text-sm">
          <thead className="bg-surface text-muted">
            <tr>
              <th className="px-3 py-2 font-medium">Solution</th>
              <th className="px-3 py-2 font-medium">Person</th>
              <th className="px-3 py-2 font-medium">VP</th>
              <th className="px-3 py-2 font-medium">Tool</th>
              <th className="px-3 py-2 font-medium">Points</th>
              <th className="px-3 py-2 font-medium">Logged</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {!data && !error && (
              <tr>
                <td colSpan={7} className="px-3 py-6 text-muted">
                  Loading…
                </td>
              </tr>
            )}
            {data?.rows.length === 0 && (
              <tr>
                <td colSpan={7} className="px-3 py-6 text-muted">
                  No solutions match.
                </td>
              </tr>
            )}
            {data?.rows.map((c) => (
              <tr key={c.id} className="border-t border-line align-top">
                <td className="max-w-sm px-3 py-2">
                  <span className={c.status === 'rejected' ? 'text-muted line-through' : ''}>{c.description}</span>
                  {c.link && (
                    <a href={c.link} target="_blank" rel="noreferrer noopener" className="ml-1 text-xs underline">
                      link
                    </a>
                  )}
                  {c.status === 'rejected' && <span className="block text-xs text-danger">Rejected: {c.rejectReason}</span>}
                  {c.isTest && <span className="block text-xs text-muted">test</span>}
                </td>
                <td className="px-3 py-2">
                  {c.submitterName}
                  <span className="block text-xs text-muted">{c.team || c.submitterEmail}</span>
                </td>
                <td className="px-3 py-2">{c.vpEmail ? c.vpName : <span className="text-danger">Unmapped</span>}</td>
                <td className="px-3 py-2">
                  <select
                    aria-label="Tool"
                    className="rounded-lg border border-line bg-transparent px-2 py-1"
                    value={c.tool}
                    onChange={(e) => void act({ action: 'tool', id: c.id, tool: e.target.value as SolutionTool })}
                  >
                    {SOLUTION_TOOLS.map((t) => (
                      <option key={t} value={t}>
                        {SOLUTION_TOOL_LABEL[t]}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="px-3 py-2 font-semibold tabular-nums">{c.points}</td>
                <td className="whitespace-nowrap px-3 py-2 text-muted tabular-nums">
                  {new Date(c.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                </td>
                <td className="px-3 py-2 text-right">
                  {c.status === 'active' ? (
                    <button className="rounded-lg border border-line px-3 py-1 text-xs font-medium" onClick={() => reject(c)}>
                      Reject
                    </button>
                  ) : (
                    <button className="rounded-lg border border-line px-3 py-1 text-xs font-medium" onClick={() => void act({ action: 'restore', id: c.id })}>
                      Restore
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
