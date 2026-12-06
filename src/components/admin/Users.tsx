'use client';
// Admin → Users (also on /admin/people): search the people list; edit company, role and VP; disable / enable an
// account; mark a test account; remove someone who never registered; reset a password; merge a duplicate.
// Every change asks for a reason (kept in the audit log). Talks to /api/admin/tools and /api/admin/people.
import { useState, type FormEvent } from 'react';
import type { UserRow } from '@/lib/admin/users';
import { Msg, Shell, askReason, btn, field, post, smallBtn, useView } from './Tools';

type Note = { text: string; kind: 'ok' | 'error' } | null;
type Edit = { company: string | null; roleLevel: string | null; vpEmail: string | null };

const signedIn = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + ' IST' : 'never signed in';

function EditPerson({ u, roleLevels, onSave, onCancel }: { u: UserRow; roleLevels: readonly string[]; onSave: (e: Edit) => void; onCancel: () => void }) {
  const [f, setF] = useState({ company: u.company ?? '', roleLevel: u.roleLevel ?? '', vpEmail: u.vpEmail ?? '' });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSave({ company: f.company.trim() || null, roleLevel: f.roleLevel || null, vpEmail: f.vpEmail.trim() || null });
  };
  return (
    <form onSubmit={submit} className="mt-2 flex w-full flex-wrap gap-2">
      <input className={`${field} min-w-0 flex-1`} placeholder="Company" value={f.company} onChange={(e) => setF({ ...f, company: e.target.value })} aria-label={`${u.name} company`} />
      <select className={field} value={f.roleLevel} onChange={(e) => setF({ ...f, roleLevel: e.target.value })} aria-label={`${u.name} role`}>
        <option value="">No role</option>
        {roleLevels.map((r) => (
          <option key={r} value={r}>
            {r}
          </option>
        ))}
      </select>
      <input className={`${field} min-w-0 flex-1`} type="email" placeholder="VP email (blank = none)" value={f.vpEmail} onChange={(e) => setF({ ...f, vpEmail: e.target.value })} aria-label={`${u.name} VP email`} />
      <button className={btn}>Save</button>
      <button type="button" className="h-10 px-3 text-sm text-muted" onClick={onCancel}>
        Cancel
      </button>
    </form>
  );
}

export function Users({ roleLevels }: { roleLevels: readonly string[] }) {
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('view=users&q=');
  const { data, error, reload } = useView<{ rows: UserRow[]; total: number }>(query);
  const [msg, setMsg] = useState<Note>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [mergeFrom, setMergeFrom] = useState<UserRow | null>(null);
  const [mergeTo, setMergeTo] = useState('');

  const act = async (body: object, ok: string): Promise<boolean> => {
    const err = await post(body);
    setMsg(err ? { kind: 'error', text: err } : { kind: 'ok', text: ok });
    await reload();
    return !err;
  };
  const search = (e: FormEvent) => {
    e.preventDefault();
    setQuery(`view=users&q=${encodeURIComponent(q)}`);
  };
  const save = async (u: UserRow, e: Edit) => {
    const reason = askReason(`Change ${u.name}: company ${e.company ?? 'none'}, role ${e.roleLevel ?? 'none'}, VP ${e.vpEmail ?? 'none'}.`, '');
    if (reason && (await act({ action: 'person_update', email: u.email, ...e, reason }, `Saved ${u.email}.`))) setEditing(null);
  };
  const FLAG_TEXT = {
    disabled: [`Enable this account again?`, `Disable this account? They can’t sign in or register until enabled again. Their history stays.`],
    testAccount: [`Make this a real account again? Their runs count on the boards again.`, `Mark this as a test account? Everything they do is hidden from every board.`],
  } as const;
  const flag = (u: UserRow, f: 'disabled' | 'testAccount', on: boolean) => {
    const reason = askReason(`${u.email}: ${FLAG_TEXT[f][on ? 1 : 0]}`, '');
    if (reason) void act({ action: 'person_flag', email: u.email, flag: f, on, reason }, `${u.email}: saved.`);
  };
  const remove = (u: UserRow) => {
    const reason = askReason(`Remove ${u.email} from the people list? They can no longer register.`, '');
    if (reason) void act({ action: 'person_remove', email: u.email, reason }, `Removed ${u.email}.`);
  };
  const reset = async (u: UserRow) => {
    if (!window.confirm(`Set a new temporary password for ${u.name}? Their current password stops working.`)) return;
    const res = await fetch('/api/admin/people', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'reset', email: u.email }) });
    const body = await res.json().catch(() => null);
    setMsg(res.ok ? { kind: 'ok', text: `Temporary password for ${u.email}: ${body.tempPassword} (shown once: send it to them privately).` } : { kind: 'error', text: body?.error?.message ?? 'Reset failed.' });
  };
  const merge = async (e: FormEvent) => {
    e.preventDefault();
    if (!mergeFrom) return;
    if (!window.confirm(`Merge ${mergeFrom.email} into ${mergeTo}? Everything ${mergeFrom.name} did moves across and ${mergeFrom.email} is removed. This cannot be undone.`)) return;
    if (await act({ action: 'merge', from: mergeFrom.email, to: mergeTo }, `Merged ${mergeFrom.email} into ${mergeTo}.`)) {
      setMergeFrom(null);
      setMergeTo('');
    }
  };

  return (
    <Shell title="Users" intro="Find anyone on the people list. Edit company, role and VP, disable an account, mark a test account, reset a password or merge a duplicate. Every change asks for a reason and goes in the audit log.">
      <form onSubmit={search} className="flex flex-wrap gap-2">
        <input className={`${field} min-w-0 flex-1`} placeholder="Name, email or employee ID" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search people" />
        <button className={btn}>Search</button>
      </form>
      <Msg text={error} />
      {msg && <Msg text={msg.text} kind={msg.kind} />}
      {mergeFrom && (
        <form onSubmit={merge} className="mt-4 rounded-2xl border border-line bg-card p-4">
          <p className="text-sm">
            Merge <span className="font-semibold">{mergeFrom.email}</span> into:
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <input className={`${field} min-w-0 flex-1`} type="email" required placeholder="The right person’s email" value={mergeTo} onChange={(e) => setMergeTo(e.target.value)} aria-label="Merge into" />
            <button className={btn}>Merge</button>
            <button type="button" className="h-10 px-3 text-sm text-muted" onClick={() => setMergeFrom(null)}>
              Cancel
            </button>
          </div>
        </form>
      )}
      {data && (
        <>
          <p className="mt-4 text-sm text-muted">{data.total > data.rows.length ? `First ${data.rows.length} of ${data.total}` : `${data.total} people`}</p>
          <ul className="mt-2 divide-y divide-line rounded-2xl border border-line">
            {data.rows.map((u) => (
              <li key={u.email} className="flex flex-wrap items-center gap-2 px-3 py-2.5 text-sm">
                <div className="min-w-0 flex-1 basis-56">
                  <p className="truncate font-medium">
                    {u.name}
                    {u.disabled && <span className="ml-2 rounded-full bg-danger px-2 py-0.5 text-xs font-bold text-white">Disabled</span>}
                    {u.testAccount && <span className="ml-2 rounded-full border border-danger px-2 py-0.5 text-xs text-danger">Test account</span>}
                  </p>
                  <p className="truncate text-xs text-muted">{u.email}</p>
                  <p className="text-xs text-muted">
                    {u.company ?? 'no company'} · {u.roleLevel ?? 'no role'} · VP {u.vpName ?? u.vpEmail ?? 'none'} · {u.registered ? 'registered' : 'not registered'} · {signedIn(u.lastSignIn)}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" className={smallBtn} onClick={() => setEditing(editing === u.email ? null : u.email)}>
                    Edit…
                  </button>
                  <button type="button" className={smallBtn} onClick={() => flag(u, 'disabled', !u.disabled)}>
                    {u.disabled ? 'Enable' : 'Disable'}
                  </button>
                  <button type="button" className={smallBtn} onClick={() => flag(u, 'testAccount', !u.testAccount)}>
                    {u.testAccount ? 'Real account' : 'Test account'}
                  </button>
                  <button type="button" className={smallBtn} onClick={() => void reset(u)}>
                    Reset password
                  </button>
                  <button type="button" className={smallBtn} onClick={() => setMergeFrom(u)}>
                    Merge…
                  </button>
                  {!u.registered && (
                    <button type="button" className={`${smallBtn} border-danger text-danger`} onClick={() => remove(u)}>
                      Remove
                    </button>
                  )}
                </div>
                {editing === u.email && <EditPerson u={u} roleLevels={roleLevels} onSave={(e) => void save(u, e)} onCancel={() => setEditing(null)} />}
              </li>
            ))}
          </ul>
        </>
      )}
    </Shell>
  );
}
