// Chaos: the game-night load while the operator breaks things (see perf/runbook.md "Chaos drill"):
// kill a Cloud Run instance, set the LLM key invalid, flip lite mode. Passes if errors stay < 0.5% outside
// the LLM tag and LLM calls fail fast (no p95 blow-up) while the breaker is open.
import { BUDGETS, SETUP_TIMEOUT, signIn } from './lib.js';
import play from './game-night-spike.js';

export const options = {
  stages: [{ duration: '30s', target: 150 }, { duration: '5m', target: 150 }, { duration: '15s', target: 0 }],
  thresholds: Object.assign({}, BUDGETS, { 'http_req_duration{kind:llm}': ['p(95)<4000'] }),
  setupTimeout: SETUP_TIMEOUT,
};
export function setup() {
  return signIn();
}
export default play;
