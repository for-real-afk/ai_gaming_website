// Guard for scripts that write to Supabase: staging only, never the main project.
// Refuses (exit 2) unless DATA_ENV=staging, .env.staging.local is complete, its URL is <STAGING_PROJECT_REF>.supabase.co,
// and that host differs from .env.local's (the main project). Then applies the staging keys to process.env.
import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { STAGING_FILE, dataEnvOverrides } from '../../data-env';

export interface Staging {
  ref: string;
  url: string;
  anonKey: string;
  db: SupabaseClient;
}

/** loadtest+0001 … loadtest+9999: the only local parts the load-test scripts create or delete. Any domain. */
export const LOADTEST_LOCAL = /^loadtest\+\d{4}$/;
/** A plain hostname: labels of a-z, 0-9 and inner hyphens, a letter TLD. No ports, paths, IPs or wildcards. */
export const HOSTNAME = /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
export const loadtestEmail = (n: number, domain: string): string => `loadtest+${String(n).padStart(4, '0')}@${domain}`;
/** user_metadata the create script sets. The delete script only touches users carrying it. */
export const LOADTEST_MARKER = { loadtest: true } as const;

export function isLoadtestEmail(email: string | null | undefined, domain: string): boolean {
  const at = (email ?? '').lastIndexOf('@');
  return at > 0 && LOADTEST_LOCAL.test(email!.slice(0, at)) && email!.slice(at + 1) === domain;
}

/** Created by loadtest-users-create: load-test local part on this domain AND the marker in user_metadata. */
export const isLoadtestUser = (u: { email?: string | null; user_metadata?: Record<string, unknown> | null }, domain: string): boolean =>
  isLoadtestEmail(u.email?.toLowerCase(), domain) && u.user_metadata?.loadtest === true;

/** LOADTEST_EMAIL_DOMAIN (default mediamint.com), lowercased; refuses anything that is not a plain hostname. */
export function loadtestDomain(script: string): string {
  const domain = (process.env.LOADTEST_EMAIL_DOMAIN || 'mediamint.com').trim().toLowerCase();
  if (!HOSTNAME.test(domain)) refuse(script, `LOADTEST_EMAIL_DOMAIN "${domain}" is not a plain hostname.`);
  return domain;
}

export const hasFlag = (name: string): boolean => process.argv.includes(name);
export function argValue(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

export function refuse(script: string, why: string): never {
  console.error(`${script}: refused. ${why}`);
  process.exit(2);
}

export function stagingOnly(script: string): Staging {
  if (process.env.DATA_ENV !== 'staging') refuse(script, 'Run with DATA_ENV=staging.');
  const local = existsSync('.env.local') ? (parseEnv(readFileSync('.env.local', 'utf8')) as Record<string, string>) : {};
  let vars: Record<string, string>;
  try {
    vars = dataEnvOverrides('staging', local);
  } catch (e) {
    return refuse(script, (e as Error).message);
  }
  const ref = vars.STAGING_PROJECT_REF;
  if (!ref || !/^[a-z0-9]{20}$/.test(ref)) refuse(script, `Set STAGING_PROJECT_REF (the 20-character staging project ref) in ${STAGING_FILE}.`);
  const host = new URL(vars.NEXT_PUBLIC_SUPABASE_URL).hostname;
  if (host !== `${ref}.supabase.co`) refuse(script, `${STAGING_FILE} URL host ${host} is not ${ref}.supabase.co.`);
  if (local.NEXT_PUBLIC_SUPABASE_URL && new URL(local.NEXT_PUBLIC_SUPABASE_URL).hostname === host) refuse(script, 'That is the main project (same host as .env.local).');
  Object.assign(process.env, vars);
  const db = createClient(vars.NEXT_PUBLIC_SUPABASE_URL, vars.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  return { ref, url: vars.NEXT_PUBLIC_SUPABASE_URL, anonKey: vars.NEXT_PUBLIC_SUPABASE_ANON_KEY, db };
}
