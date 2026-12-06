// DATA_ENV switch: prod is a no-op; staging loads the staging file and fails closed (missing file, missing keys,
// or the same Supabase project as .env.local). Run: npx --yes tsx@4.19.2 scripts/check-data-env.ts
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { dataEnvOverrides } from '../data-env';

const dir = mkdtempSync(join(tmpdir(), 'data-env-'));
const file = (name: string, body: string) => (writeFileSync(join(dir, name), body), join(dir, name));
const keys = (url: string) => `NEXT_PUBLIC_SUPABASE_URL=${url}\nNEXT_PUBLIC_SUPABASE_ANON_KEY=a\nSUPABASE_SERVICE_ROLE_KEY=s\n`;
const prod = { NEXT_PUBLIC_SUPABASE_URL: 'https://prod.example.co' } as NodeJS.ProcessEnv;

assert.deepEqual(dataEnvOverrides(undefined, prod), {});
assert.deepEqual(dataEnvOverrides('prod', prod), {});
assert.throws(() => dataEnvOverrides('stage', prod), /must be/);
assert.throws(() => dataEnvOverrides('staging', prod, join(dir, 'nope.env')), /needs/);
assert.throws(() => dataEnvOverrides('staging', prod, file('partial.env', 'NEXT_PUBLIC_SUPABASE_URL=https://s.example.co\n')), /missing NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY/);
assert.throws(() => dataEnvOverrides('staging', prod, file('same.env', keys('https://prod.example.co'))), /same Supabase project/);
const o = dataEnvOverrides('staging', prod, file('stg.env', keys('https://staging.example.co')));
assert.equal(o.NEXT_PUBLIC_SUPABASE_URL, 'https://staging.example.co');
assert.equal(o.NEXT_PUBLIC_DATA_SOURCE, 'supabase');
console.log('data-env ok');
