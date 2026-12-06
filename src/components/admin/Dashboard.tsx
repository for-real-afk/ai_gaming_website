'use client';
// §7 /admin dashboard: game states now, IST time, counts, and the pre-event checklist (data from lib/admin/dashboard.ts).
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { DashboardView } from '@/lib/admin/dashboard';
import { Msg, askReason, post, smallBtn } from './Tools';

const STATE_TONE: Record<string, string> = { open: 'bg-ink text-bg', 'open (dry run)': 'bg-ink text-bg' };

export function Dashboard({ view }: { view: DashboardView }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const confirmClose = async () => {
    const reason = askReason('Confirm the Hot Seat close time shown?', 'Awards are final only after the Hot Seat closes.');
    if (!reason) return;
    const err = await post({ action: 'confirm_close', reason });
    setMsg(err);
    if (!err) router.refresh();
  };
  const passed = view.checklist.filter((c) => c.ok).length;
  return (
    <section className="grid gap-4" aria-label="Dashboard">
      <p className="text-sm text-muted">
        Server time {view.now.date} {view.now.time} IST · test mode {view.testMode ? 'ON' : 'off'} · {view.counts.people} people, {view.counts.registered} registered ·{' '}
        {view.counts.runsToday === null ? 'runs today: needs the database' : `${view.counts.runsToday} runs today`} ·{' '}
        <a className="underline" href="/api/ready">
          Health check
        </a>
      </p>
      <div className="rounded-2xl border border-line p-4">
        <h2 className="font-semibold">
          Pre-event checklist <span className="text-sm font-normal text-muted">· {passed} of {view.checklist.length}</span>
        </h2>
        <ul className="mt-2 grid gap-1.5 text-sm">
          {view.checklist.map((c) => (
            <li key={c.label} className="flex flex-wrap items-baseline gap-2">
              <span aria-hidden>{c.ok === null ? '·' : c.ok ? '✓' : '✗'}</span>
              <Link href={c.href} className={`font-medium hover:underline ${c.ok === false ? 'text-danger' : ''}`}>
                {c.label}
              </Link>
              <span className="text-xs text-muted">
                {c.ok === null ? "can't check here: " : ''}
                {c.detail}
              </span>
              {c.label === 'Hot Seat close time confirmed' && !c.ok && (
                <button className={smallBtn} onClick={confirmClose}>
                  Confirm
                </button>
              )}
            </li>
          ))}
        </ul>
        <Msg text={msg} />
      </div>
      <div className="rounded-2xl border border-line p-4">
        <h2 className="font-semibold">Games now</h2>
        <ul className="mt-2 grid gap-1 text-sm sm:grid-cols-2">
          {view.games.map((g) => (
            <li key={g.id} className="flex items-center justify-between gap-2">
              <span>{g.name}</span>
              <span className={`rounded-full px-2 py-0.5 text-xs ${STATE_TONE[g.state] ?? (g.state.startsWith('forced') ? 'border border-danger text-danger' : 'border border-line')}`}>{g.state}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
