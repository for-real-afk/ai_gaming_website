// Public booth scan page (no login). The QR code on a solution's last slide links here with ?k=<qr_token>.
import type { Metadata } from 'next';
import { ScanForm } from '@/components/scan/ScanForm';
import { solutionForScan } from '@/lib/scans/service';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Booth feedback', robots: { index: false } };

export default async function ScanPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ k?: string }> }) {
  const [{ id }, { k }] = await Promise.all([params, searchParams]);
  const solution = await solutionForScan(id, k ?? '');
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col px-5 pb-10 pt-8">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">AI Week · Booth feedback</p>
      {solution ? (
        <ScanForm solution={solution} token={k ?? ''} />
      ) : (
        <div className="mt-8">
          <h1 className="text-2xl font-semibold">This link isn’t valid</h1>
          <p className="mt-2 text-muted">Scan the QR code on the presentation’s last slide again, or ask the presenter for help.</p>
        </div>
      )}
    </main>
  );
}
