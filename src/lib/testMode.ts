import 'server-only';
// Organiser test mode (0025). While it is on, an organiser's games are keyed by a separate test identity, so real runs
// and test runs never share a row; the database stamps every test-identity row is_test and the boards skip them.
// The flag lives on the organiser's own profile (profiles.admin_test_mode; null = on, the default). Only admins
// (ADMIN_EMAILS) can ever be in test mode: currentPlayer() checks that first, and nothing from the client sets it.
import { serviceClient } from '@/lib/breaker/store-supabase';

const IS_SUPABASE = process.env.NEXT_PUBLIC_DATA_SOURCE === 'supabase';

/** Reserved TLD (RFC 2606): no real person can sign in with an address here. Matched by is_test_email() in SQL. */
export const TEST_DOMAIN = 'aiweek-test.invalid';

/** jane@mediamint.com → jane+mediamint.com@aiweek-test.invalid. Mock keys (no @) → key@aiweek-test.invalid. */
export function testIdentity(key: string): string {
  const k = key.trim().toLowerCase();
  const at = k.lastIndexOf('@');
  return at > 0 ? `${k.slice(0, at)}+${k.slice(at + 1)}@${TEST_DOMAIN}` : `${k}@${TEST_DOMAIN}`;
}
export const isTestIdentity = (key: string | null | undefined): boolean => !!key && key.toLowerCase().endsWith(`@${TEST_DOMAIN}`);

const g = globalThis as unknown as { __testMode?: Map<string, boolean>; __testProfiles?: Set<string> };
const mem = (g.__testMode ??= new Map());
const ensured = (g.__testProfiles ??= new Set());

/**
 * Is this admin in test mode? Default on (a new session never pollutes the board by accident). Mock mode defaults
 * to MOCK_TEST_MODE (off unless set) so the local preview and the checks play as the demo person.
 */
export async function readTestMode(realKey: string): Promise<boolean> {
  if (!IS_SUPABASE) return mem.get(realKey) ?? process.env.MOCK_TEST_MODE === 'on';
  const { data, error } = await serviceClient().from('profiles').select('admin_test_mode').eq('email', realKey).maybeSingle();
  if (error) return true; // fail safe: test mode keeps an organiser's play off the boards
  return (data?.admin_test_mode as boolean | null | undefined) ?? true;
}

export async function writeTestMode(realKey: string, on: boolean): Promise<void> {
  if (!IS_SUPABASE) {
    mem.set(realKey, on);
    return;
  }
  const { error } = await serviceClient().from('profiles').update({ admin_test_mode: on }).eq('email', realKey);
  if (error) throw new Error(`profiles: ${error.message}`);
}

/** The test identity needs its own profiles row (game tables reference profiles). Created once. */
export async function ensureTestProfile(testKey: string, name: string): Promise<void> {
  if (!IS_SUPABASE || ensured.has(testKey)) return;
  const { error } = await serviceClient()
    .from('profiles')
    .upsert({ email: testKey, display_name: `${name} (test)`.slice(0, 60), onboarded: true }, { onConflict: 'email', ignoreDuplicates: true });
  if (error) throw new Error(`test profile: ${error.message}`);
  ensured.add(testKey);
}
