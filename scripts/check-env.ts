// Env validation (src/env.ts): good configs pass, each bad one is refused with the variable's name.
// Run: npx --yes tsx@4.19.2 --conditions=react-server scripts/check-env.ts
import assert from 'node:assert/strict';
import { envProblems } from '../src/env';

const prod = {
  NODE_ENV: 'production',
  DATA_ENV: 'prod',
  NEXT_PUBLIC_DATA_SOURCE: 'supabase',
  NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
  NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon',
  SUPABASE_SERVICE_ROLE_KEY: 'service',
  NEXT_PUBLIC_SITE_URL: 'https://aiweek.example.com',
  ADMIN_EMAILS: 'a@example.com, b@example.com',
  ANTHROPIC_API_KEY: 'key',
};
const refused = (env: Record<string, string | undefined>, name: string) => {
  const problems = envProblems(env);
  assert.ok(problems.some((p) => p.includes(name)), `expected a problem naming ${name}, got ${JSON.stringify(problems)}`);
};

assert.deepEqual(envProblems({}), [], 'local mock dev needs nothing');
assert.deepEqual(envProblems(prod), [], 'a complete prod env passes');
assert.deepEqual(envProblems({ ...prod, DATA_ENV: 'staging', DEV_PAGES: 'on' }), [], 'staging may show dev pages');

refused({ ...prod, NEXT_PUBLIC_DATA_SOURCE: 'mock' }, 'NEXT_PUBLIC_DATA_SOURCE');
refused({ ...prod, DEV_PAGES: 'on' }, 'DEV_PAGES');
refused({ ...prod, GAME_WINDOWS: 'off' }, 'GAME_WINDOWS');
for (const name of ['SUPABASE_SERVICE_ROLE_KEY', 'NEXT_PUBLIC_SITE_URL', 'ADMIN_EMAILS', 'ANTHROPIC_API_KEY', 'NEXT_PUBLIC_SUPABASE_ANON_KEY'] as const)
  refused({ ...prod, [name]: undefined }, name);
assert.deepEqual(envProblems({ ...prod, ANTHROPIC_API_KEY: undefined, BREAKER_LLM: 'fake' }), [], 'fake LLM needs no key');
refused({ ...prod, ADMIN_EMAILS: 'not-an-email' }, 'ADMIN_EMAILS');
refused({ ...prod, HOT_SEAT_CLOSES_AT: '25:00' }, 'HOT_SEAT_CLOSES_AT');
refused({ ...prod, NEXT_PUBLIC_SITE_URL: 'aiweek' }, 'NEXT_PUBLIC_SITE_URL');
refused({ ...prod, DATA_ENV: 'production' }, 'DATA_ENV');

console.log('env ok');
