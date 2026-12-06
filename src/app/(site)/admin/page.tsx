// Organisers only: the admin sections.
import { requireAdminPage } from '@/lib/admin/page-guard';
import type { Metadata } from 'next';
import Link from 'next/link';
import { TestModeCard } from '@/components/admin/TestMode';
import { Dashboard } from '@/components/admin/Dashboard';
import { dashboard } from '@/lib/admin/dashboard';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Admin' };

const SECTIONS: readonly { href: string; title: string; body: string }[] = [
  { href: '/admin/people', title: 'People', body: 'The HRMS allowlist: import, add one person, reset a password.' },
  { href: '/admin/solutions', title: 'Solutions and QR codes', body: 'Booth solutions, QR codes, booth baseline.' },
  { href: '/admin/adoption', title: 'Adoption', body: 'What leads and managers said at each booth.' },
  { href: '/admin/solutions-log', title: 'Solutions log', body: 'Solutions people logged: reject, change the tool, export.' },
  { href: '/admin/unmapped', title: 'Unmapped', body: 'People with no VP or a broken reporting line, and the points waiting for them.' },
  { href: '/admin/users', title: 'Users', body: 'Search; edit company, role and VP; disable; test accounts; reset a password; merge.' },
  { href: '/admin/scores', title: 'Scores', body: 'Every run and the ledger: filter, drill into a player, void a run, allow a replay, CSV, reconcile.' },
  { href: '/admin/adjustments', title: 'Score adjustments', body: '± points for a person or a VP, with a reason.' },
  { href: '/admin/games', title: 'Games', body: 'Scheduled, force open or closed, windows in IST, dry run; allow a replay.' },
  { href: '/admin/questions', title: 'Questions', body: 'Edit, preview, draft → live, revert, CSV import; the treasure.' },
  { href: '/admin/question-banks', title: 'Question banks', body: 'Every game’s questions; upload and switch Hot Seat banks.' },
  { href: '/admin/dry-run', title: 'Dry run and go-live', body: 'Test with real accounts, then delete every test row before go-live.' },
  { href: '/admin/audit', title: 'Audit log', body: 'Every organiser change, newest first.' },
  { href: '/live', title: 'Venue screen', body: 'Full-screen rotating boards for the venue.' },
];

export default async function AdminPage() {
  const view = await dashboard(await requireAdminPage());
  return (
    <div className="mx-auto max-w-4xl">
      <p className="text-sm text-muted">Organisers only</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight md:text-5xl">Admin</h1>
      <div className="mt-6 grid gap-4">
        <Dashboard view={view} />
        <TestModeCard />
      </div>
      <ul className="mt-8 grid gap-3 sm:grid-cols-2">
        {SECTIONS.map((s) => (
          <li key={s.href}>
            <Link href={s.href} className="block h-full rounded-2xl border border-line bg-card p-4 hover:border-ink/30">
              <span className="font-semibold">{s.title}</span>
              <span className="mt-1 block text-sm text-muted">{s.body}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
