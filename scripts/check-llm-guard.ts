// LLM guard: concurrency cap, circuit breaker opens at >= 30% failures (min 10 calls) and fails fast.
// Run: npx --yes tsx@4.19.2 --conditions=react-server scripts/check-llm-guard.ts
import assert from 'node:assert/strict';

async function main(): Promise<void> {
  process.env.LLM_CONCURRENCY = '2';
  const { guarded, llmStats, LlmBusy } = await import('../src/lib/llm/guard');
  console.info = () => {}; // silence per-call log lines

  // Cap: 5 calls, at most 2 run at once.
  let running = 0;
  let peak = 0;
  const slow = () => guarded('judge', async () => {
    running++;
    peak = Math.max(peak, running);
    await new Promise((r) => setTimeout(r, 30));
    running--;
    return 'ok';
  });
  assert.deepEqual(await Promise.all([slow(), slow(), slow(), slow(), slow()]), ['ok', 'ok', 'ok', 'ok', 'ok']);
  assert.equal(peak, 2, 'never more than LLM_CONCURRENCY in flight');

  // The SDK gets an abort signal for the deadline.
  await guarded('grader', async (o) => assert.ok(o.signal, 'signal passed'));

  // 10 ok so far; failures until >= 30% of the window (5 of 15): circuit opens.
  for (let i = 0; i < 5; i++) await guarded('judge', async () => { throw new Error('529'); }).catch(() => {});
  assert.equal(llmStats().circuitOpen, true, 'circuit open');
  let called = false;
  await assert.rejects(guarded('judge', async () => { called = true; }), (e) => e instanceof LlmBusy);
  assert.equal(called, false, 'fails fast without calling the model');
  console.log('llm guard ok');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
