// Browse: people opening Home, Games, Leaderboard and polling board data. Ramps to 300 VUs.
import { sleep } from 'k6';
import { BUDGETS, SETUP_TIMEOUT, get, pause, signIn, useSession } from './lib.js';

export const options = {
  stages: [{ duration: '30s', target: 100 }, { duration: '1m', target: 300 }, { duration: '1m', target: 300 }, { duration: '20s', target: 0 }],
  thresholds: BUDGETS,
  setupTimeout: SETUP_TIMEOUT,
};

export function setup() {
  return signIn();
}

export default function (data) {
  useSession(data);
  get('/', 'home', 'page');
  sleep(pause(1, 3));
  get('/leaderboard', 'leaderboard', 'page');
  get('/api/boards?kind=overall', 'boards overall');
  get('/api/boards/vp', 'boards vp');
  sleep(pause(2, 5));
  get('/games', 'games', 'page');
  sleep(pause(2, 5));
}
