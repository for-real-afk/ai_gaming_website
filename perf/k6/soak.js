// Soak: steady browse + play mix for 30 minutes to catch leaks, cache growth and slow drift.
import { BUDGETS, SETUP_TIMEOUT, signIn } from './lib.js';
import browse from './browse.js';
import play from './game-night-spike.js';

export const options = {
  scenarios: {
    browse: { executor: 'constant-vus', vus: 60, duration: __ENV.DURATION || '30m', exec: 'browsing' },
    play: { executor: 'constant-vus', vus: 40, duration: __ENV.DURATION || '30m', exec: 'playing' },
  },
  thresholds: BUDGETS,
  setupTimeout: SETUP_TIMEOUT,
};
export function setup() {
  return signIn();
}
export const browsing = browse;
export const playing = play;
