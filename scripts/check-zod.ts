// Input validation at every write route: unknown fields and over-long text are refused with 400 bad_request, and the
// same body without them is not (so the 400 really comes from the schema). Limits from the spec: answers <= 300,
// descriptions <= 280, comments <= 200.
// Run: npx --yes tsx@4.19.2 --conditions=react-server scripts/check-zod.ts
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { CREATION_DESCRIPTION_MAX } from '../src/lib/creations/service';
import { SCAN_COMMENT_MAX } from '../src/lib/scans/model';

process.env.NEXT_PUBLIC_DATA_SOURCE = 'mock';
process.env.DRY_RUN = 'on'; // every game window open
process.env.MOCK_PLAYER_ROLE = 'player';

type Handler = (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;
interface Case {
  route: string;
  params?: Record<string, string>;
  admin?: boolean;
  valid: Record<string, unknown>;
  /** Field -> a value one past its limit. */
  tooLong?: Record<string, unknown>;
}

const x = (n: number) => 'x'.repeat(n);
const CASES: Case[] = [
  { route: 'auth', valid: { action: 'login', email: 'someone@example.com', password: x(12) }, tooLong: { email: x(255) } },
  {
    route: 'scan',
    valid: { solutionId: 's1', token: 't', email: 'someone@example.com', choice: 'adopt', comment: '', key: x(8) },
    tooLong: { comment: x(SCAN_COMMENT_MAX + 1) },
  },
  { route: 'solutions', valid: { description: 'A thing', tool: 'claude', key: x(8) }, tooLong: { description: x(CREATION_DESCRIPTION_MAX + 1) } },
  { route: 'escape', valid: { action: 'answer', answer: 'tokens' }, tooLong: { answer: x(301) } },
  { route: 'breaker/turn', valid: { type: 'answer', pick: 0 } },
  { route: 'challenge', valid: { day: 1 }, tooLong: { day: 5 } },
  { route: 'challenge/[day]', params: { day: '1' }, valid: { questionId: 'c1-1', answer: 'a' }, tooLong: { answer: x(41) } },
  { route: 'hotseat', valid: { type: 'lifeline', id: 'split' } },
  { route: 'heist', valid: { action: 'star', attemptId: 'a1', starred: true }, tooLong: { attemptId: x(41) } },
  { route: 'admin/tools', admin: true, valid: { action: 'go_live_reset', phrase: 'nope' } },
];

async function post(c: Case, body: unknown): Promise<{ status: number; code?: string }> {
  process.env.MOCK_PLAYER_ROLE = c.admin ? 'admin' : 'player';
  const mod = (await import(`../src/app/api/${c.route}/route`)) as { POST: Handler };
  const req = new Request(`http://localhost/api/${c.route}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const res = await mod.POST(req, { params: Promise.resolve(c.params ?? {}) });
  await sleep(350); // stay under the per-player action limit (3/s)
  const json = (await res.json().catch(() => null)) as { error?: { code?: string } } | null;
  return { status: res.status, code: json?.error?.code };
}

async function main(): Promise<void> {
  let checks = 0;
  for (const c of CASES) {
    const base = await post(c, c.valid);
    assert.notEqual(base.code, 'bad_request', `${c.route}: the valid body was refused by the schema (${base.status})`);

    const extra = await post(c, { ...c.valid, isAdmin: true });
    assert.deepEqual(extra, { status: 400, code: 'bad_request' }, `${c.route}: an unknown field was accepted`);
    checks += 2;

    for (const [field, value] of Object.entries(c.tooLong ?? {})) {
      const long = await post(c, { ...c.valid, [field]: value });
      assert.deepEqual(long, { status: 400, code: 'bad_request' }, `${c.route}: ${field} over its limit was accepted`);
      checks++;
    }
  }
  console.log(`zod ok (${CASES.length} routes, ${checks} checks)`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
