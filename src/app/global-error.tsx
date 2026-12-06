'use client';
// The root layout itself failed: no styles or layout to lean on, so plain markup and a full reload.
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: 'system-ui, sans-serif', textAlign: 'center', padding: '6rem 1.5rem' }}>
        <main role="alert">
          <h1>Something went wrong</h1>
          <p>Your progress is saved on the server. Reconnect to pick up where you were.</p>
          {error.digest && <p style={{ fontFamily: 'monospace' }}>Reference: {error.digest}</p>}
          <button type="button" onClick={() => window.location.reload()} style={{ marginTop: '1.5rem', padding: '0.5rem 1rem', borderRadius: 999 }}>
            Reconnect
          </button>
        </main>
      </body>
    </html>
  );
}
