'use client';
// §7 Solution Creation: "Built something with AI this week? Log it." Form prefilled from HRMS + your logged solutions.
// MySolutions is also shown on the profile.
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { SOLUTION_TOOL_LABEL, SOLUTION_TOOLS, VP_POINTS, type SolutionTool } from '@/lib/points';
import type { CreationsPage, MyCreation } from '@/lib/creations/service';

const API = '/api/solutions';
const DESCRIPTION_MAX = 280;
const input = 'mt-1 h-11 w-full rounded-xl border border-line bg-card px-3 text-base';

function useCreations() {
  const [data, setData] = useState<CreationsPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    const res = await fetch(API, { cache: 'no-store' });
    const body = await res.json().catch(() => null);
    if (!res.ok) return setError(body?.error?.message ?? 'Could not load your solutions.');
    setData(body);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  return { data, error, load };
}

export function SolutionCreation() {
  const { data, error, load } = useCreations();
  const [form, setForm] = useState({ name: '', team: '', manager: '', description: '', link: '' });
  const [tool, setTool] = useState<SolutionTool | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const key = useRef('');

  useEffect(() => {
    if (data) setForm((f) => (f.name || f.team || f.manager ? f : { ...f, ...data.prefill }));
  }, [data]);

  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!tool) return setMessage({ kind: 'error', text: 'Pick the tool you built it with.' });
    setBusy(true);
    setMessage(null);
    key.current ||= crypto.randomUUID();
    try {
      const res = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...form, tool, key: key.current }) });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        if (res.status !== 429 && res.status < 500) key.current = '';
        return setMessage({ kind: 'error', text: body?.error?.message ?? 'Something went wrong. Try again.' });
      }
      key.current = '';
      setForm((f) => ({ ...f, description: '', link: '' }));
      setTool(null);
      setMessage({ kind: 'ok', text: `Logged! ${body.creation.points} points for your VP’s team.` });
      await load();
    } catch {
      setMessage({ kind: 'error', text: 'No connection. Try again.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-3xl font-semibold tracking-tight md:text-5xl">Built something with AI this week? Log it.</h1>
      <p className="mt-3 text-muted">Each solution adds points to your VP’s team on the VP board. Up to 5 a day.</p>

      <form onSubmit={submit} className="mt-8 grid gap-4 rounded-2xl border border-line bg-card p-4 md:p-6">
        <div className="grid gap-4 md:grid-cols-3">
          <label className="text-sm font-medium">
            Your name
            <input className={input} maxLength={80} value={form.name} onChange={set('name')} />
          </label>
          <label className="text-sm font-medium">
            Team
            <input className={input} maxLength={80} value={form.team} onChange={set('team')} />
          </label>
          <label className="text-sm font-medium">
            Manager
            <input className={input} maxLength={80} value={form.manager} onChange={set('manager')} />
          </label>
        </div>
        <label className="text-sm font-medium">
          What did you build?
          <textarea
            required
            rows={3}
            maxLength={DESCRIPTION_MAX}
            value={form.description}
            onChange={set('description')}
            className="mt-1 w-full rounded-xl border border-line bg-card px-3 py-2 text-base"
            placeholder="A sheet that flags missing UTM tags before launch."
          />
          <span className="mt-1 block text-right text-xs font-normal text-muted tabular-nums">
            {form.description.length}/{DESCRIPTION_MAX}
          </span>
        </label>
        <fieldset>
          <legend className="text-sm font-medium">Built with</legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            {SOLUTION_TOOLS.map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={tool === t}
                onClick={() => setTool(t)}
                className={`rounded-xl border-2 px-3 py-3 text-left transition-colors ${tool === t ? 'border-ink bg-ink text-bg' : 'border-line bg-card'}`}
              >
                <span className="block font-semibold">{SOLUTION_TOOL_LABEL[t]}</span>
                <span className={`text-sm ${tool === t ? 'text-bg/80' : 'text-muted'}`}>{VP_POINTS.solution[t]} points</span>
              </button>
            ))}
          </div>
        </fieldset>
        <label className="text-sm font-medium">
          Link <span className="font-normal text-muted">(optional)</span>
          <input className={input} type="url" inputMode="url" maxLength={500} value={form.link} onChange={set('link')} placeholder="https://" />
        </label>
        {message && (
          <p role={message.kind === 'error' ? 'alert' : 'status'} className={message.kind === 'error' ? 'text-danger' : 'font-medium'}>
            {message.text}
          </p>
        )}
        <button disabled={busy} className="h-12 rounded-xl bg-accent font-semibold text-accent-ink disabled:opacity-50">
          {busy ? 'Logging…' : 'Log it'}
        </button>
      </form>

      <section className="mt-10">
        <h2 className="text-xl font-semibold">Your solutions</h2>
        {error && <p className="mt-2 text-danger">{error}</p>}
        <MySolutionsList mine={data?.mine ?? null} />
      </section>
    </div>
  );
}

function MySolutionsList({ mine }: { mine: MyCreation[] | null }) {
  if (!mine) return <p className="mt-2 text-sm text-muted">Loading…</p>;
  if (!mine.length) return <p className="mt-2 text-sm text-muted">Nothing logged yet.</p>;
  return (
    <ul className="mt-3 divide-y divide-line rounded-2xl border border-line">
      {mine.map((c) => (
        <li key={c.id} className="flex items-start justify-between gap-4 p-3">
          <div className="min-w-0">
            <p className={c.status === 'rejected' ? 'text-muted line-through' : ''}>{c.description}</p>
            <p className="mt-1 text-xs text-muted">
              {SOLUTION_TOOL_LABEL[c.tool]} · {new Date(c.createdAt).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short' })}
              {c.link && (
                <>
                  {' · '}
                  <a href={c.link} target="_blank" rel="noreferrer noopener" className="underline">
                    link
                  </a>
                </>
              )}
            </p>
            {c.status === 'rejected' && <p className="mt-1 text-xs text-danger">Not counted: {c.rejectReason}</p>}
          </div>
          <span className="shrink-0 font-semibold tabular-nums">+{c.points}</span>
        </li>
      ))}
    </ul>
  );
}

/** Profile card: your logged solutions. */
export function MySolutions() {
  const { data, error } = useCreations();
  return (
    <section className="mt-10">
      <h2 className="text-xl font-semibold">Your solutions</h2>
      {error && <p className="mt-2 text-danger">{error}</p>}
      <MySolutionsList mine={data?.mine ?? null} />
    </section>
  );
}
