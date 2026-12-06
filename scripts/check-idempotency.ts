// Game write wrapper: a repeated Idempotency-Key replays the first answer (handler runs once), a second move while one
// is in flight gets 409, headers (Retry-After) survive, and a streamed reply releases the lock when it ends.
// Mock mode: every request is the demo player. Run: npx --yes tsx@4.19.2 --conditions=react-server scripts/check-idempotency.ts
import assert from 'node:assert/strict';
import { actionRoute } from '../src/lib/idempotency';

const req = (key?: string) => new Request('http://x/api/escape', { method: 'POST', headers: key ? { 'idempotency-key': key } : {} });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main(): Promise<void> {
  let calls = 0;
  const POST = actionRoute('t1', async () => {
    calls++;
    await sleep(20);
    return Response.json({ n: calls }, { headers: { 'retry-after': '7' } });
  });

  const a = await POST(req('k1'));
  const b = await POST(req('k1'));
  assert.equal(calls, 1, 'same key runs once');
  assert.deepEqual(await b.json(), { n: 1 });
  assert.equal(b.headers.get('idempotent-replay'), 'true');
  assert.equal(a.headers.get('retry-after'), '7', 'headers kept');

  const [c, d] = await Promise.all([POST(req('k2')), POST(req('k3'))]);
  assert.deepEqual([c.status, d.status].sort(), [200, 409], 'one move in flight at a time');

  await POST(req()); // no key: still runs, still locked while in flight
  assert.equal(calls, 3);

  // Streams: pass through, lock held until the stream ends.
  let send!: (s: string) => void;
  let end!: () => void;
  const S = actionRoute('t2', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(ctrl) {
        send = (s) => ctrl.enqueue(new TextEncoder().encode(s));
        end = () => ctrl.close();
      },
    });
    return new Response(body, { headers: { 'content-type': 'text/event-stream' } });
  });
  const s1 = await S(req('s1'));
  assert.equal((await S(req('s2'))).status, 409, 'locked while streaming');
  send('data: hi\n\n');
  end();
  assert.equal(await s1.text(), 'data: hi\n\n');
  await sleep(5);
  assert.equal((await S(req('s1'))).status, 409, 'replayed stream key does not act twice');
  assert.notEqual((await S(req('s3'))).status, 409, 'lock released after stream end');
  console.log('idempotency ok');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
