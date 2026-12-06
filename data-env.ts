// DATA_ENV=staging|prod (default prod). Staging loads .env.staging.local over .env.local, so the same app runs against the
// aiweek-staging Supabase project. Fails closed: a staging run never falls back to the main project's keys.
import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

export const STAGING_FILE = '.env.staging.local';
const REQUIRED = ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY'] as const;

/** Returns the variables to apply for `dataEnv` (empty for prod). Throws if a staging run would touch the main project. */
export function dataEnvOverrides(dataEnv: string | undefined, current: NodeJS.ProcessEnv, file = STAGING_FILE): Record<string, string> {
  const env = dataEnv ?? 'prod';
  if (env === 'prod') return {};
  if (env !== 'staging') throw new Error(`DATA_ENV must be "staging" or "prod", not "${env}".`);
  if (!existsSync(file)) throw new Error(`DATA_ENV=staging needs ${file} (the aiweek-staging keys).`);
  const vars = parseEnv(readFileSync(file, 'utf8')) as Record<string, string>;
  const missing = REQUIRED.filter((k) => !vars[k]);
  if (missing.length) throw new Error(`${file} is missing ${missing.join(', ')}.`);
  if (current.NEXT_PUBLIC_SUPABASE_URL && vars.NEXT_PUBLIC_SUPABASE_URL === current.NEXT_PUBLIC_SUPABASE_URL)
    throw new Error(`${file} points at the same Supabase project as .env.local. Use the aiweek-staging keys.`);
  return { NEXT_PUBLIC_DATA_SOURCE: 'supabase', ...vars, DATA_ENV: 'staging' };
}
