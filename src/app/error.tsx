'use client';
import { useRouter } from 'next/navigation';
import { startTransition } from 'react';

/**
 * Any render error below the root layout. Reconnect re-fetches the server parts of the page and re-renders; games
 * read their state back from the server, so a run picks up where it was. The digest matches the server log line.
 */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const router = useRouter();
  const reconnect = () =>
    startTransition(() => {
      router.refresh();
      reset();
    });
  return (
    <main role="alert" className="mx-auto max-w-md px-6 py-24 text-center">
      <h1 className="text-xl font-semibold">Something went wrong</h1>
      <p className="mt-2 text-sm text-muted">Your progress is saved on the server. Reconnect to pick up where you were. If it keeps happening, tell an organiser this reference:</p>
      {error.digest && <p className="mt-2 font-mono text-sm">{error.digest}</p>}
      <button type="button" onClick={reconnect} className="mt-6 rounded-full bg-accent px-4 py-2 text-sm font-semibold text-accent-ink">
        Reconnect
      </button>
    </main>
  );
}
