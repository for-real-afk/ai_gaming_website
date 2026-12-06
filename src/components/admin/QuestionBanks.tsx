'use client';
// Hot Seat question banks admin (rendered by app/(site)/admin/question-banks). Types only from the server modules.
import { useCallback, useEffect, useState } from 'react';
import type { ImportReport } from '@/lib/hotseat/bank';
import type { BankMeta } from '@/lib/hotseat/store';

const LETTERS = 'ABCD';
const TEMPLATE_URL = '/templates/hot-seat-questions-template.csv';

async function call<T>(init?: RequestInit): Promise<T> {
  const res = await fetch('/api/hotseat/banks', { cache: 'no-store', ...init, headers: { 'content-type': 'application/json' } });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error?.message ?? `Request failed (${res.status}).`);
  return body as T;
}
const post = <T,>(payload: object) => call<T>({ method: 'POST', body: JSON.stringify(payload) });

interface QuestionBanksProps {
  required: string[];
  optional: string[];
}

export function QuestionBanks({ required, optional }: QuestionBanksProps) {
  const [banks, setBanks] = useState<BankMeta[] | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [file, setFile] = useState<{ name: string; text: string; format: 'csv' | 'json' } | null>(null);
  const [name, setName] = useState('');
  const [report, setReport] = useState<ImportReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await call<{ banks: BankMeta[]; activeId: string }>();
      setBanks(r.banks);
      setActiveId(r.activeId);
    } catch (e) {
      setMessage({ kind: 'error', text: (e as Error).message });
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const run = async (fn: () => Promise<void>) => {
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

  const onFile = async (f: File | undefined) => {
    setReport(null);
    setMessage(null);
    if (!f) return setFile(null);
    const format = f.name.toLowerCase().endsWith('.json') ? 'json' : 'csv';
    const text = await f.text();
    setFile({ name: f.name, text, format });
    if (!name) setName(f.name.replace(/\.(csv|json)$/i, ''));
    await run(async () => setReport((await post<{ report: ImportReport }>({ action: 'preview', format, text })).report));
  };

  const doImport = () =>
    run(async () => {
      if (!file) return;
      const r = await post<{ bank: BankMeta }>({ action: 'import', format: file.format, text: file.text, name });
      setMessage({ kind: 'ok', text: `Imported “${r.bank.name}” (${r.bank.questionCount} questions). It is not live until you make it active.` });
      setFile(null);
      setReport(null);
      await load();
    });

  const activate = (id: string) =>
    run(async () => {
      await post({ action: 'activate', id });
      await load();
      setMessage({ kind: 'ok', text: 'Active bank switched. New Hot Seat runs draw from it; runs already started keep their bank.' });
    });

  return (
    <div className="mx-auto max-w-5xl">
      <p className="text-sm text-muted">Admin · organisers only</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight md:text-5xl">Question banks</h1>
      <p className="mt-3 max-w-2xl text-muted">
        The Hot Seat draws one question per level from the active bank. Import a CSV or JSON file, check the report, then switch the active bank. The built-in bank is
        always there as the fallback and test bank.
      </p>

      {message && (
        <p role="status" className={`mt-6 rounded-xl px-4 py-3 text-sm ${message.kind === 'ok' ? 'bg-surface text-live-ink' : 'bg-danger/15 text-danger'}`}>
          {message.text}
        </p>
      )}

      <section className="mt-8">
        <h2 className="text-xl font-semibold">Banks</h2>
        {!banks ? (
          <p className="mt-3 text-sm text-muted">Loading…</p>
        ) : (
          <ul className="mt-3 divide-y divide-line rounded-2xl border border-line">
            {banks.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    {b.name} {b.id === activeId && <span className="ml-2 rounded-full bg-accent px-2 py-0.5 text-xs font-semibold text-accent-ink">Active</span>}
                  </p>
                  <p className="text-xs text-muted">
                    {b.questionCount} questions · {b.id} · {new Date(b.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })}
                    {b.createdBy ? ` · ${b.createdBy}` : ''}
                  </p>
                </div>
                {b.id !== activeId && (
                  <button type="button" disabled={busy} onClick={() => activate(b.id)} className="h-10 rounded-xl border border-line px-4 text-sm font-medium hover:bg-surface disabled:opacity-50">
                    Make active
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-10">
        <h2 className="text-xl font-semibold">Import a new bank</h2>
        <p className="mt-2 text-sm text-muted">
          Required columns: <code>{required.join(', ')}</code>. Optional: <code>{optional.join(', ')}</code>. In an AI hint, name an option as <code>{'{B}'}</code> (not a
          bare B): players see the options shuffled, so the server swaps in each player’s own letter.{' '}
          <a href={TEMPLATE_URL} download className="underline underline-offset-4">
            Download the CSV template
          </a>
          .
        </p>
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <label className="text-sm">
            <span className="block text-muted">File (.csv or .json)</span>
            <input type="file" accept=".csv,.json,text/csv,application/json" disabled={busy} onChange={(e) => void onFile(e.target.files?.[0])} className="mt-1 block text-sm" />
          </label>
          <label className="text-sm">
            <span className="block text-muted">Bank name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className="mt-1 h-10 w-64 rounded-xl border border-line bg-transparent px-3" />
          </label>
          <button
            type="button"
            disabled={busy || !file || !report || report.errors.length > 0 || !name.trim()}
            onClick={doImport}
            className="h-10 rounded-xl bg-accent px-5 text-sm font-semibold text-accent-ink disabled:opacity-40"
          >
            Import as new version
          </button>
        </div>
        {report && file && <Report report={report} fileName={file.name} />}
      </section>
    </div>
  );
}

function Report({ report, fileName }: { report: ImportReport; fileName: string }) {
  const where = (row: number | null) => (row === null ? 'Bank' : `Row ${row}`);
  const n = report.errors.length;
  return (
    <div className="mt-6 space-y-5">
      <p className="text-sm">
        <span className="font-semibold">{fileName}</span>: {n ? `${n} error${n > 1 ? 's' : ''}; nothing can be imported yet` : `${report.questions.length} questions ready`}
        {report.warnings.length ? ` · ${report.warnings.length} warning${report.warnings.length > 1 ? 's' : ''}` : ''}.
      </p>
      <table className="text-sm">
        <thead className="text-left text-muted">
          <tr>
            <th className="pr-3 font-normal">Level</th>
            {report.perLevel.map((_, i) => (
              <th key={i} className="w-9 text-center font-normal">
                {i + 1}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="pr-3 text-muted">Questions</td>
            {report.perLevel.map((count, i) => (
              <td key={i} className={`text-center tabular-nums ${count === 0 ? 'font-bold text-danger' : count < 3 ? 'font-bold underline decoration-dotted' : ''}`}>
                {count}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
      {n > 0 && <Issues title="Errors" tone="text-danger" items={report.errors.map((e) => `${where(e.row)}: ${e.message}`)} />}
      {report.warnings.length > 0 && <Issues title="Warnings" tone="text-ink" items={report.warnings.map((e) => `${where(e.row)}: ${e.message}`)} />}
      {report.questions.length > 0 && (
        <details className="rounded-2xl border border-line p-4">
          <summary className="cursor-pointer text-sm font-semibold">Preview all {report.questions.length} questions</summary>
          <ol className="mt-3 space-y-3 text-sm">
            {report.questions.map((q) => (
              <li key={q.id}>
                <p>
                  <span className="font-mono text-xs text-muted">{q.id}</span> {q.question}
                </p>
                <p className="text-muted">
                  {q.options.map((o, i) => (
                    <span key={o.id} className={o.id === q.correctId ? 'font-semibold text-live-ink' : ''}>
                      {LETTERS[i]}. {o.text}
                      {i < 3 ? ' · ' : ''}
                    </span>
                  ))}
                </p>
                <p className="text-xs text-muted">
                  crowd {Math.round(q.crowdBias * 100)}% · {q.aiHint ? `AI ${q.aiHint.isWrong ? 'WRONG' : 'right'}, ${q.aiHint.confidence}%` : 'AI: hedged hint'}
                </p>
              </li>
            ))}
          </ol>
        </details>
      )}
    </div>
  );
}

function Issues({ title, tone, items }: { title: string; tone: string; items: string[] }) {
  return (
    <div>
      <h3 className={`text-sm font-semibold ${tone}`}>{title}</h3>
      <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm">
        {items.map((t, i) => (
          <li key={i}>{t}</li>
        ))}
      </ul>
    </div>
  );
}

/* ---------- §10: every other game's bank (read-only, CSV export) ---------- */

export interface BankRow {
  id: string;
  group: string;
  question: string;
  answer: string;
  options: string;
}

const csvCell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

export function GameBanks({ banks }: { banks: Record<string, BankRow[]> }) {
  const names = Object.keys(banks);
  const [game, setGame] = useState(names[0]);
  const rows = banks[game] ?? [];
  const download = () => {
    const csv = ['id,group,question,options,answer', ...rows.map((r) => [r.id, r.group, r.question, r.options, r.answer].map(csvCell).join(','))].join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = `${game.toLowerCase().replace(/\W+/g, '-')}-questions.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  return (
    <section className="mx-auto mt-14 max-w-5xl" aria-labelledby="game-banks">
      <h2 id="game-banks" className="text-2xl font-semibold tracking-tight">
        Other games
      </h2>
      <p className="mt-1 max-w-2xl text-sm text-muted">The questions each game plays from now, with answers. Organisers only. Changes ship with the code (or the breaker_questions table on Supabase).</p>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {names.map((n) => (
          <button
            key={n}
            type="button"
            aria-pressed={n === game}
            onClick={() => setGame(n)}
            className={`rounded-full border px-3 py-1 text-sm ${n === game ? 'border-ink font-semibold' : 'border-line text-muted hover:text-ink'}`}
          >
            {n} <span className="tabular-nums text-muted">{banks[n].length}</span>
          </button>
        ))}
        <button type="button" onClick={download} className="ml-auto rounded-xl border border-line px-3 py-1.5 text-sm font-medium">
          Download CSV
        </button>
      </div>
      <ul className="mt-4 divide-y divide-line rounded-2xl border border-line text-sm">
        {rows.map((r) => (
          <li key={r.id} className="px-3 py-2.5">
            <p className="text-xs text-muted">
              {r.id} · {r.group}
            </p>
            <p className="mt-0.5 whitespace-pre-line">{r.question}</p>
            <p className="mt-1">
              <span className="text-muted">Answer: </span>
              <span className="font-medium">{r.answer}</span>
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
