// QR burst: 100 scans in 2 minutes at a booth. Needs SOLUTION_ID and TOKEN from a real booth QR (staging).
// Each iteration is a different email so the "one scan per person per solution" rule doesn't reject them.
import { BUDGETS, post } from './lib.js';

export const options = {
  scenarios: { burst: { executor: 'shared-iterations', vus: 25, iterations: 100, maxDuration: '2m' } },
  thresholds: BUDGETS,
};

export default function () {
  const n = (__VU - 1) * 1000 + __ITER;
  post('/api/scan', {
    solutionId: __ENV.SOLUTION_ID || 'demo-1',
    token: __ENV.TOKEN || 'demo',
    email: `loadtest+${n}@${__ENV.EMAIL_DOMAIN || 'example.com'}`,
    choice: 'adopt',
    comment: '',
    key: `k6-${n}-${Date.now()}`,
  }, 'scan submit', 'scan', [200, 409]);
}
