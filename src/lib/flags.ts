import 'server-only';
// Admin toggles stored in app_settings.flags (0019). Mock: memory. Every page and game action reads them, so each
// instance shares one read for FLAGS_TTL_MS (single-flight). A toggle shows at once on the instance that made it
// and within FLAGS_TTL_MS everywhere else.
import { IS_SUPABASE_MODE as IS_SUPABASE } from '@/lib/auth'; // not breaker/team: middleware imports this file too
import { serviceClient } from '@/lib/breaker/store-supabase';
import type { WindowEdit } from '@/lib/windowEdits';

export interface Flags {
  /** §8: each pre-event solution gives its owner VP the baseline points. */
  boothBaseline?: boolean;
  boothBaselineAt?: string;
  /** §10 game control: force a game open or closed regardless of its window. Missing = follow the window. */
  gameOverride?: Record<string, 'open' | 'closed'>;
  /** §11 dry run: windows open, everything written is is_test. Reset for go-live turns it off. */
  dryRun?: boolean;
  /** Admin → Games: edited windows (IST) by game id or challenge-mon…thu. Missing = lib/windows.ts default. */
  windows?: Record<string, WindowEdit>;
  /** Admin → Users: disabled emails (lowercase), mirrored from people.disabled so middleware can check them cheaply. */
  disabled?: string[];
  /** Admin dashboard checklist: the Hot Seat close time an organiser confirmed. A later window edit un-confirms it. */
  closeTimeConfirmed?: { closes: string; by: string; at: string };
}

const g = globalThis as unknown as { __flags?: Flags };

const FLAGS_TTL_MS = 5_000;
let shared: { at: number; flags: Promise<Flags> } | null = null;

async function readFlags(): Promise<Flags> {
  const { data, error } = await serviceClient().from('app_settings').select('flags').eq('id', true).maybeSingle();
  if (error) throw new Error(`flags: ${error.message}`);
  return ((data as { flags: Flags } | null)?.flags ?? {}) as Flags;
}

export async function getFlags(): Promise<Flags> {
  if (!IS_SUPABASE) return { ...(g.__flags ??= {}) };
  if (!shared || Date.now() - shared.at > FLAGS_TTL_MS) {
    const flags = readFlags();
    shared = { at: Date.now(), flags };
    flags.catch(() => (shared = null));
  }
  return { ...(await shared.flags) };
}

/** Merge `patch` into the flags (read-modify-write; organisers only, so no contention worth a lock). */
export async function setFlags(patch: Flags): Promise<Flags> {
  if (!IS_SUPABASE) {
    const next = { ...(await getFlags()), ...patch };
    g.__flags = next;
    return { ...next };
  }
  const next = { ...(await readFlags()), ...patch };
  const { error } = await serviceClient().from('app_settings').update({ flags: next }).eq('id', true);
  if (error) throw new Error(`flags: ${error.message}`);
  shared = { at: Date.now(), flags: Promise.resolve(next) };
  return next;
}
