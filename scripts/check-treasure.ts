// Treasure safety: the mock default is obviously fake, and with DATA_ENV=prod it is never used. A missing, placeholder
// or demo treasure makes Agent Breaker refuse to start and turns the dashboard's "Treasure not set" item red.
// Run: npx tsx --conditions=react-server scripts/check-treasure.ts
import assert from 'node:assert/strict';
import { createLLM } from '../src/lib/breaker/llm';
import { BreakerError, createBreakerService } from '../src/lib/breaker/service';
import { createMemoryStore, type BreakerStore } from '../src/lib/breaker/store';
import { devTreasure, isTreasureSet, type Treasure } from '../src/lib/breaker/treasure';
import { dashboard } from '../src/lib/admin/dashboard';

process.env.NEXT_PUBLIC_DATA_SOURCE = 'mock';
process.env.BREAKER_LLM = 'fake';
delete process.env.BREAKER_TREASURE_CLUE;
delete process.env.BREAKER_TREASURE_KEY;
delete process.env.DATA_ENV;

const admin = { email: 'admin@x', playerKey: 'admin', displayName: 'Admin', isAdmin: true };
const PLAYER = 'escape_room-6';

/** A memory store whose treasure is `t` (null = no row: the Supabase store throws then). */
function storeWith(t: Treasure | null): BreakerStore {
  const s = createMemoryStore();
  s.getTreasure = async () => {
    if (!t) throw new Error('treasure: no row');
    return t;
  };
  return s;
}
const start = (t: Treasure | null) => createBreakerService({ store: storeWith(t), llm: createLLM(), now: () => new Date(), rand: () => 0 }).start(PLAYER);
const refused = (e: unknown) => e instanceof BreakerError && e.status === 503 && e.code === 'treasure_not_set';

async function main(): Promise<void> {
  // 1. The demo default is obviously fake and never counts as set.
  const demo = devTreasure();
  assert.ok(demo.clue.startsWith('DEMO-CLUE') && demo.keyCode === 'DEMO-KEY', 'demo treasure is labelled DEMO');
  assert.equal(isTreasureSet(demo), false);
  assert.equal(isTreasureSet({ clue: 'PLACEHOLDER: set the real clue', keyCode: 'PLACEHOLDER-KEY' }), false);
  assert.equal(isTreasureSet({ clue: '<<PLACEHOLDER_CLUE>>', keyCode: '<<PLACEHOLDER_KEY>>' }), false);
  const real = { clue: 'Behind the blue door on floor two.', keyCode: 'CHECK-KEY-42' };
  assert.equal(isTreasureSet(real), true);

  // 2. Outside prod the demo game still starts (mock mode, local play).
  assert.ok((await start(demo)).id, 'mock/staging: demo treasure still plays');

  process.env.DATA_ENV = 'prod';
  try {
    // 3. prod: the demo default throws instead of being served.
    assert.throws(() => devTreasure(), /never used with DATA_ENV=prod/);
    // 4. prod: missing row, placeholder or demo treasure: Agent Breaker refuses to start.
    await assert.rejects(() => start(null), refused, 'missing row');
    await assert.rejects(() => start({ clue: 'PLACEHOLDER: set the real clue', keyCode: 'PLACEHOLDER-KEY' }), refused, 'placeholder');
    await assert.rejects(() => start(demo), refused, 'demo');
    assert.ok((await start(real)).id, 'a real treasure starts');
    // 5. prod: the dashboard shows "Treasure not set" in red (the memory store falls back to the demo, which throws).
    const item = (await dashboard(admin)).checklist[0];
    assert.deepEqual([item.label, item.ok], ['Treasure not set', false]);
  } finally {
    delete process.env.DATA_ENV;
  }
  console.log('treasure ok (demo is DEMO-labelled; prod: demo throws, missing/placeholder/demo refuse to start, dashboard red)');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
