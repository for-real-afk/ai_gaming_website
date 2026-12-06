import 'server-only';
// Who is playing? The AI Adventure games are solo: one person per session.
// Mock: the demo person (DEMO_ME). Real: the signed-in user, keyed by lowercase email.
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { AUTH_COOKIE_OPTIONS } from '@/lib/auth';
import { cache } from 'react';
import { DEMO_ME, PEOPLE } from '@/lib/demo/seed';
import { serviceClient } from './store-supabase';
import { ensureTestProfile, readTestMode, testIdentity } from '@/lib/testMode';
import { isDisabled } from '@/lib/disabled';

export const IS_SUPABASE = process.env.NEXT_PUBLIC_DATA_SOURCE === 'supabase';

export interface Player {
  email: string | null;
  /** Identity every game session is keyed by: lowercase email (Supabase) or demo person id (mock). */
  playerKey: string;
  displayName: string;
  isAdmin: boolean;
  /** Organiser test mode (lib/testMode.ts): playerKey is the test identity, windows open, rows off the boards. */
  testMode?: boolean;
  /** In test mode: the organiser's own key (email / demo id); playerKey is then the test identity. */
  realKey?: string;
}

export interface PlayerProfile {
  name: string;
  avatarId: number;
}

/** Mock-mode rivals for the venue boards: a handful of demo people other than the demo user. */
export const MOCK_RIVAL_KEYS: readonly string[] = PEOPLE.filter((p, i) => p.id !== DEMO_ME && i % 4 === 1).map((p) => p.id);

/** Admins: ADMIN_EMAILS (comma-separated). BREAKER_ADMIN_EMAILS is the old name, still read. */
export const adminEmails = (): string[] =>
  (process.env.ADMIN_EMAILS || process.env.BREAKER_ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

/**
 * Returns the email of the signed-in user, or null. getClaims verifies the JWT locally against the project's JWKS
 * (asymmetric signing keys), so no Auth round trip; with legacy symmetric keys it falls back to getUser.
 * cache(): one check per request, however many components ask.
 */
export const signedInEmail = cache(async (): Promise<string | null> => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) return null;
  const store = await cookies();
  const supabase = createServerClient(url, anon, {
    cookieOptions: AUTH_COOKIE_OPTIONS,
    cookies: {
      getAll: () => store.getAll(),
      setAll: () => {
        /* route handlers here only read the session */
      },
    },
  });
  const { data } = await supabase.auth.getClaims();
  const email = data?.claims.email;
  return typeof email === 'string' ? email.toLowerCase() : null;
});

/** Display name + avatar per player key. Unknown keys fall back to the email's local part. */
export async function playerProfiles(keys: readonly string[]): Promise<Map<string, PlayerProfile>> {
  const fallback = (k: string): PlayerProfile => ({ name: k.split('@')[0], avatarId: 0 });
  if (!IS_SUPABASE) {
    return new Map(keys.map((k) => {
      const p = PEOPLE.find((x) => x.id === k);
      return [k, p ? { name: p.name, avatarId: p.avatarId } : fallback(k)];
    }));
  }
  if (!keys.length) return new Map();
  const { data, error } = await serviceClient().from('profiles').select('email, display_name, avatar_id').in('email', [...keys]);
  if (error) throw new Error(`profiles: ${error.message}`);
  const rows = new Map((data ?? []).map((r) => [r.email as string, r]));
  return new Map(keys.map((k) => {
    const r = rows.get(k);
    return [k, r ? { name: (r.display_name as string | null) ?? fallback(k).name, avatarId: (r.avatar_id as number | null) ?? 0 } : fallback(k)];
  }));
}

export async function playerProfile(key: string): Promise<PlayerProfile> {
  return (await playerProfiles([key])).get(key)!;
}

/** null = not signed in. No team needed: the games are solo. */
export const currentPlayer = cache(async (): Promise<Player | null> => {
  if (!IS_SUPABASE) {
    // Preview: the demo player is an organiser, unless MOCK_PLAYER_ROLE=player (the security checks act as a normal
    // player) or MOCK_PLAYER_ROLE=anon (signed out).
    if (process.env.MOCK_PLAYER_ROLE === 'anon') return null;
    return withTestMode({ email: null, playerKey: DEMO_ME, displayName: (await playerProfile(DEMO_ME)).name, isAdmin: process.env.MOCK_PLAYER_ROLE !== 'player' });
  }
  const email = await signedInEmail();
  // Disabled (Admin → Users): no player, so every game / admin route refuses. Flags cache: no query on a hit.
  if (!email || (await isDisabled(email))) return null;
  return withTestMode({ email, playerKey: email, displayName: (await playerProfile(email)).name, isAdmin: adminEmails().includes(email) });
});

/** Admins only: in test mode the games see the test identity. email stays the organiser's (audit, solutions, scans). */
async function withTestMode(p: Player): Promise<Player> {
  if (!p.isAdmin || !(await readTestMode(p.playerKey))) return p;
  const key = testIdentity(p.playerKey);
  await ensureTestProfile(key, p.displayName);
  return { ...p, playerKey: key, displayName: `${p.displayName} (test)`, testMode: true, realKey: p.playerKey };
}
