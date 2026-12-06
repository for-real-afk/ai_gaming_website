// Every admin API answers 401 to a signed-out caller and 403 to a normal player, before reading any input.
// Handler level (mock store, MOCK_PLAYER_ROLE=anon|player) and middleware level (Supabase mode, no session cookie).
// Also: every route under api/admin calls requireAdmin, and the /admin layout guards every admin page.
// Run: npx --yes tsx@4.19.2 --conditions=react-server scripts/check-admin-guard.ts
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';

const METHODS = ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'] as const;
/** Admin routes outside api/admin, with the methods that are organiser-only. */
const EXTRA: Record<string, readonly string[]> = {
  'src/app/api/hotseat/banks/route.ts': METHODS,
  'src/app/api/breaker/session/route.ts': ['DELETE'],
};

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f).split(sep).join('/')]));

const adminRoutes = (): Record<string, readonly string[]> => ({
  ...Object.fromEntries(walk('src/app/api/admin').filter((f) => f.endsWith('/route.ts')).map((f) => [f, METHODS])),
  ...EXTRA,
});

type Handler = (req: Request, ctx: unknown) => Promise<Response>;

async function handlerLevel(role: 'anon' | 'player', want: number): Promise<number> {
  process.env.MOCK_PLAYER_ROLE = role;
  let calls = 0;
  for (const [file, methods] of Object.entries(adminRoutes())) {
    assert.match(readFileSync(file, 'utf8'), /requireAdmin|organiser\b/, `${file} never calls requireAdmin`);
    const mod = (await import(`../${file}`)) as Partial<Record<string, Handler>>;
    for (const m of methods) {
      const handler = mod[m];
      if (!handler) continue;
      const body = m === 'GET' || m === 'DELETE' ? undefined : JSON.stringify({ action: 'reset', email: 'x@example.com' });
      const req = new Request('http://localhost/x?player=x', { method: m, headers: { 'content-type': 'application/json' }, body });
      const res = await handler(req, { params: Promise.resolve({}) });
      assert.equal(res.status, want, `${m} ${file} as ${role}: ${res.status}, want ${want}`);
      calls++;
    }
  }
  return calls;
}

/** Child process: Supabase mode is fixed when modules load, so the middleware check runs on its own. */
async function middlewareLevel(): Promise<void> {
  const { NextRequest } = await import('next/server');
  const { middleware } = await import('../src/middleware');
  for (const path of ['/api/admin/tools', '/api/admin/people', '/api/hotseat/banks']) {
    const res = await middleware(new NextRequest(`http://localhost${path}`));
    assert.equal(res.status, 401, `middleware ${path} signed out: ${res.status}`);
  }
  const page = await middleware(new NextRequest('http://localhost/admin/people'));
  assert.equal(page.status, 307, 'signed-out /admin is redirected to sign in');
  assert.match(page.headers.get('location') ?? '', /\?next=%2Fadmin%2Fpeople/);
  console.log('middleware ok');
}

async function main(): Promise<void> {
  if (process.argv.includes('--middleware')) return middlewareLevel();

  process.env.NEXT_PUBLIC_DATA_SOURCE = 'mock';
  process.env.DRY_RUN = 'on';
  const anon = await handlerLevel('anon', 401);
  const player = await handlerLevel('player', 403);

  const layout = readFileSync('src/app/(site)/admin/layout.tsx', 'utf8');
  assert.match(layout, /requireAdminPage\(\)/, 'admin layout must call requireAdminPage()');
  // §8: admin pages are noindex and never in a sitemap; every admin write goes through the 30/min limiter.
  assert.match(layout, /robots:\s*\{\s*index:\s*false/, 'admin layout must set robots noindex');
  for (const f of ['src/app/sitemap.ts', 'public/sitemap.xml']) if (existsSync(f)) assert.doesNotMatch(readFileSync(f, 'utf8'), /\/admin/, `${f} lists an admin page`);
  for (const [file, methods] of Object.entries(adminRoutes())) {
    const src = readFileSync(file, 'utf8');
    for (const m of methods.filter((x) => x !== 'GET')) {
      const at = src.indexOf(`export async function ${m}(`);
      if (at >= 0) assert.match(src.slice(at, at + 400), /requireAdminWrite\(\)/, `${m} ${file} must call requireAdminWrite() (admin write rate limit)`);
    }
  }

  const out = execFileSync(process.execPath, [...process.execArgv, process.argv[1], '--middleware'], {
    env: { ...process.env, NEXT_PUBLIC_DATA_SOURCE: 'supabase', NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon' },
    encoding: 'utf8',
  });
  assert.match(out, /middleware ok/);
  console.log(`admin guard ok (${anon} handlers signed out, ${player} as a player, middleware, admin layout)`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
