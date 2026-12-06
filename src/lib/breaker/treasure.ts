import 'server-only';

export interface Treasure {
  clue: string;
  keyCode: string;
}

/** Placeholder (seed SQL), `<<…>>` (deploy/set-treasure.sql) and the DEMO default: none of them is a real treasure. */
const UNSET = /^(PLACEHOLDER|<<|DEMO-)/;

export const isTreasureSet = (t: Treasure | null): t is Treasure => !!t && !UNSET.test(t.clue) && !UNSET.test(t.keyCode);
export const isUnsetValue = (s: string): boolean => UNSET.test(s);

/**
 * Mock-mode treasure, obviously fake. Real mode reads breaker_treasure (service role only).
 * Override locally with BREAKER_TREASURE_CLUE / BREAKER_TREASURE_KEY. Never imported by client code ('server-only').
 * Never used with DATA_ENV=prod: it throws, so a missing real treasure can't fall back to this.
 */
export function devTreasure(): Treasure {
  if (process.env.DATA_ENV === 'prod') throw new Error('The demo treasure is never used with DATA_ENV=prod: set the real one (deploy/set-treasure.sql).');
  return {
    clue: process.env.BREAKER_TREASURE_CLUE ?? 'DEMO-CLUE: this is the demo treasure, not the real one.',
    keyCode: process.env.BREAKER_TREASURE_KEY ?? 'DEMO-KEY',
  };
}
