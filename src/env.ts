import 'server-only';
// Environment check, run once at server start (src/instrumentation.ts). A bad deploy fails at boot with the
// variable's name, instead of failing on the first request that happens to need it.
import { z } from 'zod';

const emailList = z
  .string()
  .trim()
  .min(1, 'set at least one organiser email')
  .refine((v) => v.split(',').every((e) => z.email().safeParse(e.trim()).success), 'must be comma-separated emails');
const optionalUrl = z.union([z.literal(''), z.url()]).optional();
const onOff = z.enum(['on', 'off']).optional();

const base = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  NEXT_PUBLIC_DATA_SOURCE: z.enum(['mock', 'supabase']).default('mock'),
  DATA_ENV: z.enum(['prod', 'staging']).optional(),
  NEXT_PUBLIC_SUPABASE_URL: optionalUrl,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().optional(),
  NEXT_PUBLIC_SITE_URL: optionalUrl,
  NEXT_PUBLIC_BOOKING_URL: optionalUrl,
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
  ANTHROPIC_API_KEY: z.string().optional(),
  BREAKER_LLM: z.enum(['fake', 'claude']).optional(),
  ADMIN_EMAILS: z.string().optional(),
  BREAKER_ADMIN_EMAILS: z.string().optional(),
  HOT_SEAT_CLOSES_AT: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'must be HH:MM (IST)')
    .optional(),
  DRY_RUN: onOff,
  DEV_PAGES: onOff,
  GAME_WINDOWS: onOff,
  BREAKER_TIME_LIMIT: onOff,
});

type Env = z.infer<typeof base>;

/** Rules that depend on more than one variable. Each problem names the variable to fix. */
function crossChecks(env: Env): string[] {
  const problems: string[] = [];
  const need = (name: keyof Env, why: string) => {
    if (!env[name]) problems.push(`${name} is missing (${why})`);
  };
  if (env.NEXT_PUBLIC_DATA_SOURCE === 'supabase') {
    need('NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_DATA_SOURCE=supabase');
    need('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'NEXT_PUBLIC_DATA_SOURCE=supabase');
    need('SUPABASE_SERVICE_ROLE_KEY', 'NEXT_PUBLIC_DATA_SOURCE=supabase');
  }
  if (env.DATA_ENV) {
    // A deployed instance (staging or prod): everything a real event needs.
    const where = `DATA_ENV=${env.DATA_ENV}`;
    if (env.NEXT_PUBLIC_DATA_SOURCE !== 'supabase') problems.push(`NEXT_PUBLIC_DATA_SOURCE must be supabase with ${where} (mock data would be served)`);
    need('NEXT_PUBLIC_SITE_URL', `${where}: the CSRF check compares Origin against it`);
    if (!env.ADMIN_EMAILS && !env.BREAKER_ADMIN_EMAILS) problems.push(`ADMIN_EMAILS is missing (${where})`);
    else {
      const parsed = emailList.safeParse(env.ADMIN_EMAILS || env.BREAKER_ADMIN_EMAILS);
      if (!parsed.success) problems.push(`ADMIN_EMAILS ${parsed.error.issues[0].message}`);
    }
    if (env.BREAKER_LLM !== 'fake') need('ANTHROPIC_API_KEY', `${where}, unless BREAKER_LLM=fake`);
  }
  if (env.DATA_ENV === 'prod') {
    if (env.DEV_PAGES === 'on') problems.push('DEV_PAGES must not be on with DATA_ENV=prod (dev routes)');
    if (env.GAME_WINDOWS === 'off') problems.push('GAME_WINDOWS must not be off with DATA_ENV=prod (use DRY_RUN=on for the dry run)');
    if (env.BREAKER_TIME_LIMIT === 'off') problems.push('BREAKER_TIME_LIMIT must not be off with DATA_ENV=prod');
  }
  return problems;
}

/** Every problem with `source`, as readable lines. Empty means the environment is good. */
export function envProblems(source: Record<string, string | undefined>): string[] {
  const parsed = base.safeParse(source);
  if (!parsed.success) return parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
  return crossChecks(parsed.data);
}

/** Throws one error listing every problem. Called at startup. */
export function assertEnv(source: Record<string, string | undefined> = process.env): void {
  const problems = envProblems(source);
  if (problems.length) throw new Error(`Environment is not valid:\n  - ${problems.join('\n  - ')}`);
}
