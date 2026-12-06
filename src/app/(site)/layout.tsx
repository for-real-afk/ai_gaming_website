import { redirect } from 'next/navigation';
import { ChallengeMockSync } from '@/components/challenge/useChallenge';
import { GameControlProvider } from '@/components/games/GameCards';
import { MobileTabs, SiteHeader } from '@/components/SiteNav';
import { IS_SUPABASE_MODE } from '@/lib/auth';
import { currentPlayer } from '@/lib/breaker/team';
import { SITE } from '@/lib/event';
import { getFlags } from '@/lib/flags';
import { isDryRun } from '@/lib/gameWindow';
import { supabaseServer } from '@/lib/supabase/server';

/** Supabase mode: signed-in users who haven't finished onboarding go there first. (Middleware already ensures sign-in.) */
async function requireOnboarded() {
  if (!IS_SUPABASE_MODE) return;
  const supabase = await supabaseServer();
  const { data: auth } = await supabase.auth.getClaims();
  const userId = auth?.claims.sub;
  if (!userId) redirect('/login');
  const { data } = await supabase.from('profiles').select('onboarded').eq('user_id', userId).maybeSingle();
  if (!data?.onboarded) redirect('/onboarding');
}

export default async function SiteLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  await requireOnboarded();
  const me = await currentPlayer();
  const isAdmin = !!me?.isAdmin;
  const [dryRun, flags] = await Promise.all([isDryRun(), getFlags()]);
  return (
    <GameControlProvider value={{ dryRun, override: flags.gameOverride ?? {}, testMode: !!me?.testMode, windows: flags.windows }}>
      <SiteHeader isAdmin={isAdmin} />
      <main className="mx-auto max-w-6xl px-4 pb-10 pt-8 md:px-8 md:pt-12">{children}</main>
      <footer className="mx-auto max-w-6xl border-t border-line px-4 pb-28 pt-6 text-sm text-muted sm:pb-10 md:px-8">
        <p>
          {SITE.name} · {SITE.subtitle} · {SITE.dates} · All times IST
        </p>
        <p className="mt-1">{SITE.contact}</p>
      </footer>
      <MobileTabs />
      {/* Preview only: copies your mock challenge scores into the demo ladder. */}
      {!IS_SUPABASE_MODE && <ChallengeMockSync />}
    </GameControlProvider>
  );
}
