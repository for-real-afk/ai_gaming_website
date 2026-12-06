// Challenge unlock: 500 plays in 30 minutes, front-loaded (most people start in the first 5 minutes).
import { sleep } from 'k6';
import { BUDGETS, SETUP_TIMEOUT, get, pause, post, signIn, useSession } from './lib.js';

const DAY = Number(__ENV.DAY || 1);
export const options = {
  scenarios: {
    unlock: { executor: 'ramping-arrival-rate', startRate: 0, timeUnit: '1m', preAllocatedVUs: 100, maxVUs: 300,
      stages: [{ duration: '1m', target: 60 }, { duration: '4m', target: 60 }, { duration: '25m', target: 8 }] },
  },
  thresholds: BUDGETS,
  setupTimeout: SETUP_TIMEOUT,
};

export function setup() {
  return signIn();
}

export default function (data) {
  useSession(data);
  get('/challenge', 'challenge page', 'page');
  const r = post('/api/challenge', { day: DAY }, 'challenge start', 'action', [200, 409]);
  let q = r.status === 200 ? r.json('question.id') : null;
  for (let i = 0; q && i < 10; i++) {
    sleep(pause(3, 8));
    const a = post(`/api/challenge/${DAY}`, { questionId: q, answer: 'A' }, 'challenge answer', 'action', [200, 409]);
    q = a.status === 200 ? a.json('next.id') : null;
  }
  get(`/api/boards?kind=challenge&day=${DAY}`, 'boards challenge');
}
