// No answers or secrets reach a player.
//  1. As a normal signed-in player (mock mode: the demo player, admin flag cleared), start a run in every game and read
//     every game's question and state endpoint; fail if any answer-bearing field comes back.
//  2. Scan the built client bundle (.next/static) for the service-role key, LLM keys and secret-looking tokens.
// Run: npx --yes tsx@4.19.2 --conditions=react-server scripts/check-no-leaks.ts [--static-only]
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/** Keys that hold answers, answer keys or secrets. `correctPos` (revealed after you answer) is fine. */
const FORBIDDEN = /^(correctIndex|correct_index|correctOption|correctOptionId|canonical|canonicalAnswer|variants|acceptedVariants|accepted|acceptedAnswers|answerKey|qrToken|qr_token|systemPrompt|system_prompt|treasure|treasureWord|secret|serviceRole)$/;
/** Inside a question (an object with options), these give the answer away. */
const QUESTION_FORBIDDEN = /^(answer|correct|isCorrect|right)$/;

function walk(v: unknown, path: string, out: string[]): void {
  if (Array.isArray(v)) return v.forEach((x, i) => walk(x, `${path}[${i}]`, out));
  if (!v || typeof v !== 'object') return;
  const o = v as Record<string, unknown>;
  const isQuestion = Array.isArray(o.options);
  for (const [k, x] of Object.entries(o)) {
    if (FORBIDDEN.test(k) && x != null) out.push(`${path}.${k}`); // null = not revealed (e.g. treasure until you win)
    if (isQuestion && QUESTION_FORBIDDEN.test(k)) out.push(`${path}.${k} (in a question)`);
    if (isQuestion && k === 'options' && Array.isArray(x))
      x.forEach((opt, i) => opt && typeof opt === 'object' && Object.keys(opt).forEach((ok) => QUESTION_FORBIDDEN.test(ok) && out.push(`${path}.options[${i}].${ok}`)));
    walk(x, `${path}.${k}`, out);
  }
}

async function json(name: string, res: Response, leaks: string[]): Promise<void> {
  const body: unknown = await res.json().catch(() => null);
  assert.ok(res.status < 500, `${name}: ${res.status} ${JSON.stringify(body)}`);
  walk(body, name, leaks);
}

async function endpoints(): Promise<void> {
  process.env.DRY_RUN = 'on'; // every game window open, so each endpoint returns a live question
  process.env.MOCK_PLAYER_ROLE = 'player';
  const base = 'http://localhost';
  const post = (path: string, body: unknown = {}) => new Request(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const get = (path: string) => new Request(base + path);
  const leaks: string[] = [];

  const breakerSession = await import('../src/app/api/breaker/session/route');
  await json('POST /api/breaker/session', await breakerSession.POST(post('/api/breaker/session')), leaks);
  await json('GET /api/breaker/session', await breakerSession.GET(), leaks);
  await json('GET /api/breaker/board', await (await import('../src/app/api/breaker/board/route')).GET(), leaks);

  const escape = await import('../src/app/api/escape/route');
  await json('POST /api/escape start', await escape.POST(post('/api/escape', { action: 'start' })), leaks);
  await json('GET /api/escape', await escape.GET(get('/api/escape')), leaks);
  await json('GET /api/escape/board', await (await import('../src/app/api/escape/board/route')).GET(), leaks);

  const heist = await import('../src/app/api/heist/route');
  await json('GET /api/heist', await heist.GET(), leaks);
  await json('GET /api/heist/board', await (await import('../src/app/api/heist/board/route')).GET(), leaks);

  const hotseat = await import('../src/app/api/hotseat/route');
  await json('POST /api/hotseat start', await hotseat.POST(post('/api/hotseat', { type: 'start' })), leaks);
  await json('GET /api/hotseat', await hotseat.GET(), leaks);

  const challenge = await import('../src/app/api/challenge/route');
  const day = await import('../src/app/api/challenge/[day]/route');
  await json('GET /api/challenge', await challenge.GET(get('/api/challenge')), leaks);
  await json('POST /api/challenge start', await challenge.POST(post('/api/challenge', { day: 1 })), leaks);
  await json('GET /api/challenge/1', await day.GET(get('/api/challenge/1'), { params: Promise.resolve({ day: '1' }) }), leaks);

  await json('GET /api/solutions', await (await import('../src/app/api/solutions/route')).GET(), leaks);
  await json('GET /api/boards/vp', await (await import('../src/app/api/boards/vp/route')).GET(), leaks);

  // Admin endpoints must refuse a normal player.
  const tools = await import('../src/app/api/admin/tools/route');
  assert.equal((await tools.GET(get('/api/admin/tools?view=users'))).status, 403, 'admin tools refuse players');

  assert.deepEqual(leaks, [], `answer fields reached a player:\n  ${leaks.join('\n  ')}`);
}

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : [p];
  });
}

/** Values from the local env files, so a real key pasted into client code is caught too (never printed). */
function envSecrets(): string[] {
  const names = ['SUPABASE_SERVICE_ROLE_KEY', 'ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'PUBLIC_ID_SECRET'];
  const vals = names.map((n) => process.env[n]).filter((v): v is string => !!v && v.length > 15);
  for (const f of ['.env.local', '.env.staging.local', '.env.production.local']) {
    if (!existsSync(f)) continue;
    for (const line of readFileSync(f, 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Z_]+)\s*=\s*"?([^"\s]+)"?/);
      if (m && names.includes(m[1]) && m[2].length > 15) vals.push(m[2]);
    }
  }
  return vals;
}

function staticBundle(): void {
  assert.ok(existsSync('.next/static'), 'run `next build` first (.next/static missing)');
  const secrets = envSecrets();
  const found: string[] = [];
  for (const f of files('.next/static').filter((x) => /\.(js|css|html|json|map)$/.test(x))) {
    const s = readFileSync(f, 'utf8');
    if (/sk-ant-[A-Za-z0-9_-]{10}/.test(s)) found.push(`${f}: Anthropic key (sk-ant-…)`);
    if (/sb_secret_[A-Za-z0-9_-]{10}/.test(s)) found.push(`${f}: Supabase secret key (sb_secret_…)`);
    if (/SUPABASE_SERVICE_ROLE_KEY|ANTHROPIC_API_KEY/.test(s)) found.push(`${f}: secret env var name in client code`);
    for (const jwt of s.match(/eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g) ?? []) {
      const payload = JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString('utf8') || '{}') as { role?: string };
      if (payload.role === 'service_role') found.push(`${f}: service_role JWT`);
    }
    for (const v of secrets) if (s.includes(v)) found.push(`${f}: a server secret's value`);
  }
  assert.deepEqual(found, [], `secrets in the client bundle:\n  ${found.join('\n  ')}`);
  adminChunks();
}

/** §8: admin code ships only with /admin pages. No chunk loaded by any other page may call an admin API. */
function adminChunks(): void {
  const { pages } = JSON.parse(readFileSync('.next/app-build-manifest.json', 'utf8')) as { pages: Record<string, string[]> };
  const publicChunks = new Set(Object.entries(pages).filter(([page]) => !page.includes('/admin/') && !page.startsWith('/api/')).flatMap(([, chunks]) => chunks));
  const leaks = [...publicChunks].filter((c) => c.endsWith('.js') && readFileSync(join('.next', c), 'utf8').includes('/api/admin'));
  assert.deepEqual(leaks, [], `admin code in a public page's bundle:\n  ${leaks.join('\n  ')}`);
}

async function main(): Promise<void> {
  if (!process.argv.includes('--static-only')) await endpoints();
  staticBundle();
  console.log('no leaks ok');
}

main().catch((e) => {
  console.error(e.message ?? e);
  process.exit(1);
});
