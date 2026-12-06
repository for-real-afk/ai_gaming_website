// Creates the k6 / smoke-test users on STAGING only: loadtest+0001@<domain> … loadtest+NNNN@<domain>.
// Each gets a people row (source 'manual', so registration's allowlist accepts it) and a confirmed auth user,
// exactly as /register does (src/lib/people/auth.ts). Existing users are left alone.
//
// Guards (refuses with exit 2):
//   - DATA_ENV=staging, and .env.staging.local's URL is <STAGING_PROJECT_REF>.supabase.co and not .env.local's (lib/staging.ts)
//   - --count between 1 and MAX_USERS
//   - LOADTEST_PASSWORD from the environment, at least 12 characters; never printed or written anywhere
//   - LOADTEST_EMAIL_DOMAIN (default mediamint.com) must be a plain hostname; any domain is allowed
//   - every local part must match ^loadtest\+\d{4}$; each user gets user_metadata.loadtest = true (the delete marker)
//   - with --confirm, staging must send no emails: "Confirm email" off (mailer_autoconfirm), else it refuses
//   - without --confirm it only prints the plan (no network)
// Run: DATA_ENV=staging LOADTEST_PASSWORD=… npx tsx scripts/loadtest-users-create.ts --count 200 [--confirm]
import { LOADTEST_MARKER, argValue, hasFlag, isLoadtestEmail, loadtestDomain, loadtestEmail, refuse, stagingOnly } from './lib/staging';

const SCRIPT = 'loadtest-users-create';
const MAX_USERS = 500;
const CONCURRENCY = 5;

const { ref, url, anonKey, db } = stagingOnly(SCRIPT);
const count = Number(argValue('--count') ?? 0);
if (!Number.isInteger(count) || count < 1 || count > MAX_USERS) refuse(SCRIPT, `--count must be 1–${MAX_USERS}.`);
const password = process.env.LOADTEST_PASSWORD ?? '';
if (password.length < 12) refuse(SCRIPT, 'Set LOADTEST_PASSWORD (12+ characters) in the environment.');
const domain = loadtestDomain(SCRIPT);
const emails = Array.from({ length: count }, (_, i) => loadtestEmail(i + 1, domain));
const bad = emails.find((e) => !isLoadtestEmail(e, domain));
if (bad) refuse(SCRIPT, `${bad} does not match the load-test pattern.`);

console.log(`plan: staging project ${ref}, ${count} users ${emails[0]} … ${emails[emails.length - 1]}, password from LOADTEST_PASSWORD (not shown)`);
console.log('plan: before writing, check that staging sends no emails (email confirmation off); refuse otherwise');
if (!hasFlag('--confirm')) {
  console.log('dry run: nothing written. Add --confirm to create them.');
  process.exit(0);
}

/**
 * These addresses are fake, so no email may go out. createUser with email_confirm: true sends none itself; this also
 * requires the project's "Confirm email" setting to be off (GoTrue reports it as mailer_autoconfirm), so nothing else
 * (a sign-up from the app, a resend) can mail them. Refuses if the setting can't be read.
 */
async function assertNoEmails(): Promise<void> {
  let settings: { mailer_autoconfirm?: unknown };
  try {
    const res = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: anonKey }, signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    settings = (await res.json()) as { mailer_autoconfirm?: unknown };
  } catch (e) {
    return refuse(SCRIPT, `could not read the staging auth settings (${(e as Error).message}), so can't tell whether emails would be sent.`);
  }
  if (settings.mailer_autoconfirm !== true)
    refuse(SCRIPT, 'staging has "Confirm email" on (mailer_autoconfirm is not true). Turn it off in Authentication → Sign In / Providers → Email, then re-run.');
  console.log('staging email confirmation: off (no emails will be sent)');
}

async function main(): Promise<void> {
  await assertNoEmails();
  const people = emails.map((email) => ({ email, name: `Load Test ${email.slice(9, 13)}`, source: 'manual' }));
  const { error } = await db.from('people').upsert(people, { onConflict: 'email', ignoreDuplicates: true });
  if (error) throw new Error(`people: ${error.message}`);

  let created = 0;
  let existed = 0;
  const queue = [...people];
  const worker = async () => {
    for (let p = queue.shift(); p; p = queue.shift()) {
      const r = await db.auth.admin.createUser({ email: p.email, password, email_confirm: true, user_metadata: { full_name: p.name, ...LOADTEST_MARKER } });
      if (!r.error) created++;
      else if (r.error.status === 422 || /already|exists|registered/i.test(r.error.message)) existed++;
      else throw new Error(`${p.email}: ${r.error.message}`);
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  console.log(`done: ${created} created, ${existed} already existed, ${count} people rows present`);
}

main().catch((e) => {
  console.error(`${SCRIPT}: FAILED. ${(e as Error).message}`);
  process.exit(1);
});
