import type { Metadata, Viewport } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import { headers } from 'next/headers';
import { Providers } from '@/components/Providers';
import { currentPlayer } from '@/lib/breaker/team';
import { isDryRun } from '@/lib/gameWindow';
import './globals.css';

const geistSans = Geist({ variable: '--font-geist-sans', subsets: ['latin'] });
const geistMono = Geist_Mono({ variable: '--font-geist-mono', subsets: ['latin'] });

export const metadata: Metadata = {
  title: { default: 'AI Week · 7–11 December 2026', template: '%s · AI Week' },
  description: 'See real AI builds, learn to use AI safely, play for points, and tell us which builds you want to adopt. MediaMint AI Week, 7–11 December 2026.',
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#fbfbf8' },
    { media: '(prefers-color-scheme: dark)', color: '#0b0b0e' },
  ],
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  await headers(); // render per request: the CSP nonce in middleware only reaches dynamically rendered pages
  const dryRun = await isDryRun().catch(() => false); // a flags read failure must not take the site down
  const testMode = !!(await currentPlayer().catch(() => null))?.testMode;
  return (
    <html lang="en">
      <body className={`${geistSans.variable} ${geistMono.variable} antialiased`}>
        {dryRun && (
          <div role="status" className="sticky top-0 z-50 bg-danger px-4 py-1.5 text-center text-sm font-bold tracking-wide text-white">
            DRY RUN · test data only, it will be deleted before go-live
          </div>
        )}
        {testMode && (
          <div role="status" className="sticky top-0 z-50 bg-danger px-4 py-1.5 text-center text-sm font-bold tracking-wide text-white">
            TEST MODE: scores not counted ·{' '}
            <a href="/admin" className="underline">
              switch off
            </a>
          </div>
        )}
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
