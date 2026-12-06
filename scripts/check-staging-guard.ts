// The staging guard (scripts/lib/staging.ts) refuses everything except a staging project whose URL matches
// STAGING_PROJECT_REF, and the load-test scripts never print the password. Runs loadtest-users-create.ts without
// --confirm (plan only, no network) in a temp folder with fake env files.
// Run: npx tsx scripts/check-staging-guard.ts
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { isLoadtestUser } from './lib/staging';

const TSX_CLI = resolve('node_modules/tsx/dist/cli.mjs');
const SCRIPT = resolve('scripts/loadtest-users-create.ts');
const REF = 'abcdefghijklmnopqrst';
const PASSWORD = 'not-a-real-password-123';
const keys = (url: string, ref?: string) =>
  [`NEXT_PUBLIC_SUPABASE_URL=${url}`, 'NEXT_PUBLIC_SUPABASE_ANON_KEY=anon', 'SUPABASE_SERVICE_ROLE_KEY=service', ref ? `STAGING_PROJECT_REF=${ref}` : ''].join('\n');

function run(staging: string | null, env: Record<string, string>, args = ['--count', '3']): { code: number | null; out: string } {
  const dir = mkdtempSync(join(tmpdir(), 'staging-guard-'));
  try {
    writeFileSync(join(dir, '.env.local'), keys('https://mainmainmainmainmain.supabase.co'));
    if (staging !== null) writeFileSync(join(dir, '.env.staging.local'), staging);
    const r = spawnSync(process.execPath, [TSX_CLI, SCRIPT, ...args], { cwd: dir, encoding: 'utf8', env: { ...process.env, DATA_ENV: 'staging', LOADTEST_PASSWORD: PASSWORD, LOADTEST_EMAIL_DOMAIN: '', ...env } });
    return { code: r.status, out: `${r.stdout}${r.stderr}` };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const good = keys(`https://${REF}.supabase.co`, REF);
const ok = run(good, {});
assert.equal(ok.code, 0, ok.out);
assert.match(ok.out, /loadtest\+0001@mediamint\.com … loadtest\+0003@mediamint\.com/);
assert.match(ok.out, /dry run: nothing written/);
assert.ok(!ok.out.includes(PASSWORD), 'password printed');

// Any plain hostname is allowed.
const other = run(good, { LOADTEST_EMAIL_DOMAIN: 'Example.ORG' });
assert.equal(other.code, 0, other.out);
assert.match(other.out, /loadtest\+0001@example\.org … loadtest\+0003@example\.org/);

// Delete safety: pattern + domain + marker, all three.
const marked = { loadtest: true };
assert.ok(isLoadtestUser({ email: 'loadtest+0001@example.org', user_metadata: marked }, 'example.org'));
assert.ok(isLoadtestUser({ email: 'LOADTEST+0001@Example.org', user_metadata: marked }, 'example.org'));
for (const [why, u] of [
  ['real plus-address, no marker', { email: 'loadtest+0001@example.org', user_metadata: {} }],
  ['marker as string', { email: 'loadtest+0001@example.org', user_metadata: { loadtest: 'true' } }],
  ['other domain', { email: 'loadtest+0001@example.com', user_metadata: marked }],
  ['subdomain', { email: 'loadtest+0001@mail.example.org', user_metadata: marked }],
  ['3 digits', { email: 'loadtest+001@example.org', user_metadata: marked }],
  ['5 digits', { email: 'loadtest+00001@example.org', user_metadata: marked }],
  ['suffix', { email: 'loadtest+0001x@example.org', user_metadata: marked }],
  ['prefix', { email: 'xloadtest+0001@example.org', user_metadata: marked }],
  ['real person', { email: 'jane+loadtest@example.org', user_metadata: marked }],
  ['no email', { email: null, user_metadata: marked }],
] as const) assert.ok(!isLoadtestUser(u, 'example.org'), why);

const refused: [string, ReturnType<typeof run>][] = [
  ['no DATA_ENV', run(good, { DATA_ENV: '' })],
  ['no staging file', run(null, {})],
  ['no project ref', run(keys(`https://${REF}.supabase.co`), {})],
  ['ref does not match URL', run(keys('https://zzzzzzzzzzzzzzzzzzzz.supabase.co', REF), {})],
  ['main project URL', run(keys('https://mainmainmainmainmain.supabase.co', 'mainmainmainmainmain'), {})],
  ['count over 500', run(good, {}, ['--count', '501'])],
  ['short password', run(good, { LOADTEST_PASSWORD: 'short' })],
  ['domain not a hostname', run(good, { LOADTEST_EMAIL_DOMAIN: 'example.org/x' })],
  ['domain with port', run(good, { LOADTEST_EMAIL_DOMAIN: 'example.org:25' })],
  ['domain with @', run(good, { LOADTEST_EMAIL_DOMAIN: 'a@example.org' })],
];
for (const [why, r] of refused) {
  assert.equal(r.code, 2, `${why}: expected refusal, got ${r.code}\n${r.out}`);
  assert.ok(!r.out.includes(PASSWORD), `${why}: password printed`);
}

console.log(`staging guard ok (2 allowed, delete marker 12 cases, ${refused.length} refused, password never printed)`);
