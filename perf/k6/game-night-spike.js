// Game night 21:30: 0 -> 300 players in 60s, each opens a game and plays non-LLM actions, checking the board between.
import { sleep } from 'k6';
import { BUDGETS, SETUP_TIMEOUT, get, pause, post, signIn, useSession } from './lib.js';

export const options = {
  stages: [{ duration: '60s', target: 300 }, { duration: '3m', target: 300 }, { duration: '30s', target: 0 }],
  thresholds: BUDGETS,
  setupTimeout: SETUP_TIMEOUT,
};

export function setup() {
  return signIn();
}

export default function (data) {
  useSession(data);
  get('/games/agent-breaker/play', 'play page', 'page');
  post('/api/breaker/session', {}, 'breaker start', 'action', [200, 409]);
  for (let i = 0; i < 5; i++) {
    sleep(pause(2, 6));
    post('/api/breaker/turn', { type: 'answer', pick: Math.floor(Math.random() * 4) }, 'breaker answer', 'action', [200, 409]);
  }
  get('/api/breaker/board', 'breaker board');
  post('/api/escape', { action: 'start' }, 'escape start', 'action', [200, 409]);
  sleep(pause(3, 8));
  post('/api/escape', { action: 'hint' }, 'escape hint', 'action', [200, 409]);
  get('/api/escape/board', 'escape board');
  sleep(pause(5, 10));
}
