import 'server-only';
// AI Adventure keys, per person: #1 Agent Breaker, #2 Honeyhollow Heist, #3 Midnight at the Lab. All three open the Final Treasure Chest.
import { memoryStore } from '@/lib/breaker/store';
import { serviceClient } from '@/lib/breaker/store-supabase';
import { IS_SUPABASE } from '@/lib/breaker/team';
import { escapeStore } from '@/lib/escape/store';
import { hasKey } from '@/lib/heist/service';
import { heistStore } from '@/lib/heist/store';

export type Keys = { 1: boolean; 2: boolean; 3: boolean };

/** playerKey = lowercase email (Supabase) or demo person id (mock). */
export async function playerKeys(playerKey: string): Promise<Keys> {
  if (IS_SUPABASE) {
    const { data, error } = await serviceClient().from('adventure_keys_people').select('key_number').eq('player_email', playerKey);
    if (error) throw new Error(`keys: ${error.message}`);
    const got = new Set((data ?? []).map((r) => Number(r.key_number)));
    return { 1: got.has(1), 2: got.has(2), 3: got.has(3) };
  }
  // mock: derive from each chapter's in-memory state
  const [breaker, heist, escape] = await Promise.all([
    memoryStore().getSessionByPlayer(playerKey),
    heistStore().then((s) => s.load(playerKey)),
    escapeStore().then((s) => s.get(playerKey)),
  ]);
  return { 1: breaker?.status === 'broken', 2: hasKey(heist.levels), 3: escape?.status === 'escaped' };
}

export const allKeys = (k: Keys) => k[1] && k[2] && k[3];
