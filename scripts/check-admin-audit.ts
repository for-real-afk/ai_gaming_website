// §8: every admin write leaves an audit row, and admin writes are limited to 30 a minute per organiser.
//   1. Calls every write action of every admin route (mock mode, as an organiser) and asserts the audit log grew.
//   2. Completeness: every action literal in an admin write route is either exercised here, read-only (preview), or
//      needs the database (password reset, void, recompute: their audit calls are asserted from the source instead).
//   3. The 31st admin write in a minute gets 429.
// Run: npx tsx --conditions=react-server scripts/check-admin-audit.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

process.env.NEXT_PUBLIC_DATA_SOURCE = 'mock';
delete process.env.MOCK_PLAYER_ROLE; // the demo organiser
delete process.env.DRY_RUN;

type Handler = (req: Request, ctx: unknown) => Promise<Response>;
const ROUTES = {
  tools: 'src/app/api/admin/tools/route.ts',
  people: 'src/app/api/admin/people/route.ts',
  solutions: 'src/app/api/admin/solutions/route.ts',
  log: 'src/app/api/admin/solutions-log/route.ts',
  scores: 'src/app/api/admin/scores/route.ts',
  banks: 'src/app/api/hotseat/banks/route.ts',
  breaker: 'src/app/api/breaker/session/route.ts',
  questions: 'src/app/api/admin/questions/route.ts',
} as const;
/** Read-only actions (nothing saved). */
const READ_ONLY = new Set(['preview', 'check']);
/** Need Supabase: the file and the audit action its code must write. */
const DB_ONLY: Record<string, [string, string]> = {
  'people:reset': [ROUTES.people, 'user.reset_password'],
  'scores:void': ['src/lib/admin/scores.ts', 'score.void'],
  'scores:recompute': ['src/lib/admin/scores.ts', 'scores.recompute'],
};

const handlers = async (file: string) => (await import(`../${file}`)) as Partial<Record<string, Handler>>;

async function main(): Promise<void> {
  const { auditLog } = await import('../src/lib/audit');
  const { devPeople } = await import('../src/lib/people/dev');
  const { GO_LIVE_PHRASE } = await import('../src/lib/admin/tools');
  const { submitCreation } = await import('../src/lib/creations/service');
  const { LEVELS } = await import('../src/lib/hotseat/config');
  const { SOLUTIONS_CSV_TEMPLATE, SOLUTION_COLUMNS } = await import('../src/lib/scans/model');
  const { PERSON_FIELDS } = await import('../src/lib/people/model');

  const people = devPeople();
  const vp = people.find((p) => p.roleLevel === 'vp')!;
  const ic = people.find((p) => p.roleLevel === 'ic')!;
  const reason = 'audit check';
  const covered = new Set<string>();
  let writes = 0;
  const count = async () => (await auditLog({ limit: 500 })).length;

  const call = async (route: keyof typeof ROUTES, body: Record<string, unknown> | null, method = 'POST', query = ''): Promise<Record<string, unknown>> => {
    const before = await count();
    const h = (await handlers(ROUTES[route]))[method]!;
    const req = new Request(`http://localhost/x${query}`, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const res = await h(req, { params: Promise.resolve({}) });
    writes++;
    const out = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    const label = `${route}:${body?.action ?? method}`;
    assert.ok(res.ok, `${label}: ${res.status} ${JSON.stringify(out)}`);
    assert.ok((await count()) > before, `${label} wrote no audit row`);
    covered.add(label);
    return out;
  };

  // tools
  await call('tools', { action: 'adjust', kind: 'person', target: ic.email, delta: 5, reason });
  await call('tools', { action: 'override', activityId: 'agent-breaker', override: 'open', reason });
  await call('tools', { action: 'override', activityId: 'agent-breaker', override: null, reason });
  await call('tools', { action: 'window', activityId: 'hot-seat', window: null, reason });
  await call('tools', { action: 'reset_run', activityId: 'agent-breaker', player: 'audit-player', reason });
  await call('tools', { action: 'dry_run', on: false, reason });
  await call('tools', { action: 'go_live_reset', phrase: GO_LIVE_PHRASE });
  await call('tools', { action: 'test_mode', on: false });
  await call('tools', { action: 'confirm_close', reason });
  await call('tools', { action: 'reset_test', activityId: null });
  await call('tools', { action: 'person_update', email: ic.email, company: ic.company, roleLevel: ic.roleLevel, vpEmail: ic.vpEmail, reason });
  await call('tools', { action: 'person_flag', email: ic.email, flag: 'testAccount', on: false, reason });

  // people: add two, merge one away and remove the other
  await call('people', { action: 'import', text: 'email,name\nqa.audit.import@example.org,QA Audit Import\n' });
  await call('people', { action: 'add', person: { ...Object.fromEntries(PERSON_FIELDS.map((x) => [x.key, ''])), email: 'qa.audit.add@example.org', name: 'QA Audit Add' } });
  await call('tools', { action: 'merge', from: 'qa.audit.add@example.org', to: ic.email });
  await call('tools', { action: 'person_remove', email: 'qa.audit.import@example.org', reason });

  // solutions + solutions log
  await call('solutions', { action: 'save', editing: null, solution: { ...Object.fromEntries(SOLUTION_COLUMNS.map((c) => [c, ''])), name: 'Audit Check Booth', description: 'x', presenting_team: 'QA', owner_vp_email: vp.email, booth_day: '2' } });
  await call('solutions', { action: 'import', text: SOLUTIONS_CSV_TEMPLATE.replace('vp.name@mediamint.com', vp.email) });
  await call('solutions', { action: 'baseline', on: true });
  const player = { email: ic.email, playerKey: ic.email, displayName: ic.name, isAdmin: false };
  const creation = await submitCreation(player, { name: '', team: '', manager: '', description: 'Audit check: logged tool', tool: 'claude', link: '', key: 'audit-check-0001' });
  await call('log', { action: 'reject', id: creation.id, reason });
  await call('log', { action: 'restore', id: creation.id });
  await call('log', { action: 'tool', id: creation.id, tool: 'mia' });

  // Hot Seat banks: two questions per level (Swap Question needs a spare).
  const header = 'level,question,option_a,option_b,option_c,option_d,correct,explanation';
  const rows = Array.from({ length: LEVELS * 2 }, (_, i) => `${Math.floor(i / 2) + 1},Audit question ${i + 1}?,Alpha,Beta,Gamma,Delta,B,Because.`);
  const bank = await call('banks', { action: 'import', format: 'csv', text: [header, ...rows].join('\n'), name: 'Audit check bank' });
  await call('banks', { action: 'activate', id: (bank.bank as { id: string } | undefined)?.id ?? 'builtin' });

  // scores (allow replay works without the database) and the breaker admin reset
  await call('scores', { action: 'replay', activityId: 'challenge-mon', player: 'audit-player', reason });
  await call('breaker', null, 'DELETE', '?player=audit-player');

  // More writes than one minute allows: start a fresh minute (the 30/min limit itself is checked at the end).
  (await import('../src/lib/rateLimit')).resetRateLimitsForChecks();
  writes = 0;

  // §5 questions editor (§6: each write is on the audit page)
  const { listQuestions } = await import('../src/lib/questions/editor');
  const r1 = (await listQuestions({ email: null, playerKey: 'x', displayName: 'x', isAdmin: true }, 'escape')).questions.find((q) => q.id === 'r1-ai')!.row;
  await call('questions', { action: 'save', game: 'escape', id: 'r1-ai', row: { ...r1, hint2: 'Artificial ____ (audit).' }, live: true, reason });
  await call('questions', { action: 'revert', game: 'escape', id: 'r1-ai', version: 0, reason });
  await call('questions', { action: 'live', game: 'breaker', id: 'tw-02', live: true, reason });
  await call('questions', { action: 'import', game: 'escape', apply: true, reason, text: 'id,room,question,answer,hint1,hint2,explanation\nr9-audit,1,Audit?,yes,Hint one.,Hint two.,Because.' });
  await call('questions', { action: 'treasure', clue: 'Audit check clue, not real.', key: 'AUDIT-KEY-1', reason });

  // §6 filters: action type, admin, date (IST bounds are applied by the route; here the lib takes ISO instants).
  const qs = await auditLog({ type: 'question' });
  assert.ok(qs.length >= 3 && qs.every((e) => e.action.startsWith('question.')), 'type filter');
  const actor = qs[0].actor;
  assert.ok((await auditLog({ actor })).every((e) => e.actor === actor) && (await auditLog({ actor: 'nobody@x' })).length === 0, 'admin filter');
  assert.equal((await auditLog({ from: new Date(Date.now() + 60_000).toISOString() })).length, 0, 'from filter');
  assert.equal((await auditLog({ to: '2000-01-01T00:00:00Z' })).length, 0, 'to filter');

  // 2. completeness
  const missing: string[] = [];
  for (const [route, file] of Object.entries(ROUTES)) {
    for (const [, action] of readFileSync(file, 'utf8').matchAll(/action: z\.literal\('([a-z_]+)'\)/g)) {
      const label = `${route}:${action}`;
      if (covered.has(label) || READ_ONLY.has(action)) continue;
      const db = DB_ONLY[label];
      if (!db) missing.push(label);
      else if (!readFileSync(db[0], 'utf8').includes(`'${db[1]}'`)) missing.push(`${label} (no '${db[1]}' audit in ${db[0]})`);
    }
  }
  assert.deepEqual(missing, [], `admin write actions not checked for an audit row:\n  ${missing.join('\n  ')}`);

  // 3. rate limit: keep writing until 429.
  const tools = (await handlers(ROUTES.tools)).POST!;
  let status = 200;
  while (status !== 429 && writes < 40) {
    const res = await tools(new Request('http://localhost/x', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'test_mode', on: false }) }), {});
    status = res.status;
    writes++;
  }
  assert.equal(status, 429, 'admin writes are rate-limited');
  assert.equal(writes, 31, `the 31st write in a minute is refused (got ${writes})`);

  console.log(`admin audit ok (${covered.size} admin write actions each wrote an audit row; ${Object.keys(DB_ONLY).length} database-only actions audit in source; 31st write in a minute refused)`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
