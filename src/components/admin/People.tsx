'use client';
// AI Week allowlist admin (rendered by app/(site)/admin/people). Types only from the server modules.
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ColumnMapping, PeoplePreview, Person, PersonField } from '@/lib/people/model';

interface Field {
  key: PersonField;
  required: boolean;
}
type Preview = PeoplePreview & { total: number };
type Run = (fn: () => Promise<void>) => Promise<void>;
type Message = { kind: 'ok' | 'error'; text: string };

async function call<T>(init?: RequestInit): Promise<T> {
  const res = await fetch('/api/admin/people', { cache: 'no-store', ...init, headers: { 'content-type': 'application/json' } });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error?.message ?? `Request failed (${res.status}).`);
  return body as T;
}
const post = <T,>(payload: object) => call<T>({ method: 'POST', body: JSON.stringify(payload) });
const input = 'h-10 w-full rounded-xl border border-line bg-transparent px-3 text-sm';

export function People({ fields, roleLevels }: { fields: Field[]; roleLevels: string[] }) {
  const [people, setPeople] = useState<Person[] | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setPeople((await call<{ people: Person[] }>()).people);
    } catch (e) {
      setMessage({ kind: 'error', text: (e as Error).message });
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const run: Run = async (fn) => {
    setBusy(true);
    setMessage(null);
    try {
      await fn();
    } catch (e) {
      setMessage({ kind: 'error', text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  const done = (text: string) => {
    setMessage({ kind: 'ok', text });
    void load();
  };

  return (
    <div className="mx-auto max-w-5xl">
      <p className="text-sm text-muted">Admin · organisers only</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight md:text-5xl">People</h1>
      <p className="mt-3 max-w-2xl text-muted">Only people on this list can register. Import the HRMS export, add anyone it misses, and reset passwords.</p>
      {message && (
        <p role="status" className={`mt-6 rounded-xl px-4 py-3 text-sm ${message.kind === 'ok' ? 'bg-surface text-live-ink' : 'bg-danger/15 text-danger'}`}>
          {message.text}
        </p>
      )}
      <Import fields={fields} busy={busy} run={run} onDone={done} />
      <AddOne fields={fields} roleLevels={roleLevels} busy={busy} run={run} onDone={done} />
      <List people={people} busy={busy} run={run} onMessage={setMessage} />
    </div>
  );
}

function Import({ fields, busy, run, onDone }: { fields: Field[]; busy: boolean; run: Run; onDone: (msg: string) => void }) {
  const [text, setText] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping | null>(null);

  const refresh = (t: string, m?: ColumnMapping) =>
    run(async () => {
      const p = (await post<{ preview: Preview }>({ action: 'preview', text: t, mapping: m })).preview;
      setPreview(p);
      setMapping(p.mapping);
    });

  const onFile = async (f: File | undefined) => {
    setPreview(null);
    setMapping(null);
    if (!f) return setText(null);
    const t = await f.text();
    setText(t);
    await refresh(t);
  };

  const doImport = () =>
    run(async () => {
      if (!text || !mapping) return;
      const r = await post<{ added: number; updated: number; warnings: number; inferred: number }>({ action: 'import', text, mapping });
      onDone(`Imported: ${r.added} added, ${r.updated} updated${r.inferred ? `, ${r.inferred} with an inferred role level` : ''}${r.warnings ? `, ${r.warnings} warnings` : ''}.`);
      setText(null);
      setPreview(null);
      setMapping(null);
    });

  return (
    <section className="mt-10">
      <h2 className="text-xl font-semibold">Import the HRMS export (CSV)</h2>
      <input type="file" accept=".csv,text/csv" disabled={busy} onChange={(e) => void onFile(e.target.files?.[0])} className="mt-3 block text-sm" />
      {preview && mapping && text && (
        <div className="mt-6 space-y-5">
          <div>
            <h3 className="text-sm font-semibold">1 · Match the columns</h3>
            <p className="text-xs text-muted">Guessed from the headers. Change any that are wrong; the report below updates.</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {fields.map((f) => (
                <label key={f.key} className="text-sm">
                  <span className="text-muted">
                    {f.key}
                    {f.required ? ' *' : ''}
                  </span>
                  <select
                    value={mapping[f.key] ?? ''}
                    disabled={busy}
                    onChange={(e) => {
                      const next = { ...mapping, [f.key]: e.target.value === '' ? null : Number(e.target.value) };
                      setMapping(next);
                      void refresh(text, next);
                    }}
                    className={`${input} mt-1`}
                  >
                    <option value="">— not in this file —</option>
                    {preview.headers.map((h, i) => (
                      <option key={i} value={i}>
                        {h}
                        {preview.sample[0]?.[i] ? `  (e.g. ${preview.sample[0][i].slice(0, 30)})` : ''}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          </div>
          <div>
            <h3 className="text-sm font-semibold">2 · Check the report</h3>
            <p className="mt-1 text-sm">
              {preview.errors.length ? `${preview.errors.length} error(s): fix the mapping first.` : `${preview.total} people ready`}
              {preview.inferredRows.length ? ` · ${preview.inferredRows.length} role levels inferred from designation (marked ◆)` : ''}
              {preview.warnings.length ? ` · ${preview.warnings.length} warning(s)` : ''}.
            </p>
            {preview.errors.length > 0 && (
              <ul className="mt-2 list-disc pl-5 text-sm text-danger">
                {preview.errors.map((e, i) => (
                  <li key={i}>{e.message}</li>
                ))}
              </ul>
            )}
            {preview.warnings.length > 0 && (
              <details className="mt-2 text-sm">
                <summary className="cursor-pointer">Warnings</summary>
                <ul className="mt-1 list-disc pl-5">
                  {preview.warnings.map((w, i) => (
                    <li key={i}>{w.row === null ? w.message : `Row ${w.row}: ${w.message}`}</li>
                  ))}
                </ul>
              </details>
            )}
            {preview.people.length > 0 && <PeopleTable people={preview.people} caption={`First ${preview.people.length} of ${preview.total}`} />}
          </div>
          <button type="button" disabled={busy || preview.errors.length > 0} onClick={doImport} className="h-10 rounded-xl bg-accent px-5 text-sm font-semibold text-accent-ink disabled:opacity-40">
            3 · Import {preview.total} people
          </button>
        </div>
      )}
    </section>
  );
}

function AddOne({ fields, roleLevels, busy, run, onDone }: { fields: Field[]; roleLevels: string[]; busy: boolean; run: Run; onDone: (msg: string) => void }) {
  const [form, setForm] = useState<Partial<Record<PersonField, string>>>({});
  const submit = () =>
    run(async () => {
      const r = await post<{ person: Person }>({ action: 'add', person: Object.fromEntries(Object.entries(form).filter(([, v]) => v)) });
      onDone(`Added ${r.person.name} (${r.person.email}).${r.person.roleInferred ? ` Role level inferred: ${r.person.roleLevel}.` : ''}`);
      setForm({});
    });
  return (
    <section className="mt-12">
      <h2 className="text-xl font-semibold">Add one person</h2>
      <p className="mt-1 text-sm text-muted">For anyone missing from the export.</p>
      <form
        className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        {fields.map((f) => (
          <label key={f.key} className="text-sm">
            <span className="text-muted">
              {f.key}
              {f.required ? ' *' : ''}
            </span>
            {f.key === 'role_level' ? (
              <select value={form.role_level ?? ''} onChange={(e) => setForm({ ...form, role_level: e.target.value })} className={`${input} mt-1`}>
                <option value="">Infer from designation</option>
                {roleLevels.map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
            ) : (
              <input
                required={f.required}
                type={f.key.endsWith('email') ? 'email' : 'text'}
                value={form[f.key] ?? ''}
                onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                className={`${input} mt-1`}
              />
            )}
          </label>
        ))}
        <div className="flex items-end">
          <button type="submit" disabled={busy} className="h-10 rounded-xl bg-accent px-5 text-sm font-semibold text-accent-ink disabled:opacity-40">
            Add to the list
          </button>
        </div>
      </form>
    </section>
  );
}

function List({ people, busy, run, onMessage }: { people: Person[] | null; busy: boolean; run: Run; onMessage: (m: Message) => void }) {
  const [q, setQ] = useState('');
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (people ?? []).filter((p) => !s || `${p.name} ${p.email} ${p.vpName ?? ''} ${p.department ?? ''}`.toLowerCase().includes(s));
  }, [people, q]);
  const reset = (p: Person) =>
    run(async () => {
      if (!window.confirm(`Set a new temporary password for ${p.name}? Their current password stops working.`)) return;
      const r = await post<{ tempPassword: string }>({ action: 'reset', email: p.email });
      onMessage({ kind: 'ok', text: `Temporary password for ${p.email}: ${r.tempPassword} (shown once: send it to them privately).` });
    });
  return (
    <section className="mt-12">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="text-xl font-semibold">On the list {people ? `(${people.length})` : ''}</h2>
        <input placeholder="Search name, email, VP…" value={q} onChange={(e) => setQ(e.target.value)} className={`${input} max-w-xs`} />
      </div>
      {!people ? (
        <p className="mt-3 text-sm text-muted">Loading…</p>
      ) : (
        <PeopleTable people={shown.slice(0, 200)} caption={shown.length > 200 ? `First 200 of ${shown.length}` : undefined} onReset={busy ? undefined : reset} />
      )}
    </section>
  );
}

function PeopleTable({ people, caption, onReset }: { people: Person[]; caption?: string; onReset?: (p: Person) => void }) {
  return (
    <div className="mt-3 overflow-x-auto rounded-2xl border border-line">
      <table className="w-full text-left text-sm">
        {caption && <caption className="px-3 py-2 text-left text-xs text-muted">{caption}</caption>}
        <thead className="text-xs text-muted">
          <tr>
            <th className="px-3 py-2 font-normal">Name</th>
            <th className="px-3 py-2 font-normal">Email</th>
            <th className="px-3 py-2 font-normal">Role</th>
            <th className="px-3 py-2 font-normal">VP</th>
            <th className="px-3 py-2 font-normal">Company · Dept</th>
            {onReset && <th className="px-3 py-2" />}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {people.map((p) => (
            <tr key={p.email}>
              <td className="px-3 py-2">{p.name}</td>
              <td className="px-3 py-2 font-mono text-xs">{p.email}</td>
              <td className="px-3 py-2" title={p.roleInferred ? `Inferred from “${p.designation ?? ''}”` : (p.designation ?? '')}>
                {p.roleLevel ?? '—'}
                {p.roleInferred ? ' ◆' : ''}
              </td>
              <td className="px-3 py-2">{p.vpName ?? p.vpEmail ?? '—'}</td>
              <td className="px-3 py-2 text-muted">{[p.company, p.department].filter(Boolean).join(' · ') || '—'}</td>
              {onReset && (
                <td className="px-3 py-2 text-right">
                  <button type="button" onClick={() => onReset(p)} className="text-xs underline underline-offset-4">
                    Reset password
                  </button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
