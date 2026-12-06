// Deletes the load-test users from STAGING only, with everything they wrote. A user is deleted only when BOTH hold:
// the local part matches ^loadtest\+\d{4}$ on LOADTEST_EMAIL_DOMAIN, AND user_metadata.loadtest = true (set by
// loadtest-users-create). A real person's plus-address never carries the marker, so it can never match.
//
// Guards (refuses with exit 2):
//   - DATA_ENV=staging, and .env.staging.local's URL is <STAGING_PROJECT_REF>.supabase.co and not .env.local's (lib/staging.ts)
//   - LOADTEST_EMAIL_DOMAIN (default mediamint.com) must be a plain hostname
//   - every user it acts on is re-checked (pattern + domain + marker) just before the delete
//   - at most MAX_USERS emails per run
//   - without --confirm it prints how many auth users and rows (per table) it would delete, and deletes nothing
// Run: DATA_ENV=staging npx tsx scripts/loadtest-users-delete.ts [--confirm]
import { hasFlag, isLoadtestUser, loadtestDomain, refuse, stagingOnly } from './lib/staging';

const SCRIPT = 'loadtest-users-delete';
const MAX_USERS = 500;
const PAGE = 1000;
const BATCH = 100;
/** Rows a player writes, by table and email column. profiles last: it cascades breaker, heist, escape and key rows. */
const TABLES: readonly [string, string][] = [
  ['hotseat_answers', 'player_email'],
  ['hotseat_runs', 'player_email'],
  ['challenge_attempts', 'player_email'],
  ['scores', 'player_email'],
  ['rank_snapshots', 'player_email'],
  ['attendance', 'player_email'],
  ['booth_scans', 'scanner_email'],
  ['solution_creations', 'submitter_email'],
  ['profiles', 'email'],
];

const { ref, db } = stagingOnly(SCRIPT);
const domain = loadtestDomain(SCRIPT);
type AuthUser = { id: string; email: string; user_metadata: Record<string, unknown> };

async function main(): Promise<void> {
  const users: AuthUser[] = [];
  for (let page = 1; ; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: PAGE });
    if (error) throw new Error(`listUsers: ${error.message}`);
    for (const u of data.users) if (isLoadtestUser(u, domain)) users.push({ id: u.id, email: u.email!.toLowerCase(), user_metadata: u.user_metadata });
    if (data.users.length < PAGE) break;
  }
  // Only marked users' emails: rows and people entries of anyone else are never touched.
  const emails = users.map((u) => u.email).sort();

  console.log(`plan: staging project ${ref}, ${users.length} marked load-test users on ${domain}${emails.length ? ` (${emails[0]} … ${emails[emails.length - 1]})` : ''}`);
  if (emails.length > MAX_USERS) refuse(SCRIPT, `${emails.length} emails is over the ${MAX_USERS} limit. Check what matched before deleting.`);
  if (!emails.length) return;

  // What will go: rows per table (profiles also cascades breaker, heist, escape and key rows), then users and people.
  let total = 0;
  for (const [table, column] of [...TABLES, ['people', 'email'] as const]) {
    const n = await inBatches(emails, async (batch) => {
      const { count, error: e } = await db.from(table).select('*', { count: 'exact', head: true }).in(column, batch);
      if (e) throw new Error(`${table}: ${e.message}`);
      return count ?? 0;
    });
    total += n;
    console.log(`  ${table}: ${n} rows`);
  }
  console.log(`will remove ${users.length} auth users and ${total} rows`);
  if (!hasFlag('--confirm')) {
    console.log('dry run: nothing deleted. Add --confirm to delete them.');
    return;
  }

  const remove = (table: string, column: string) =>
    inBatches(emails, async (batch) => {
      const { error: e, count } = await db.from(table).delete({ count: 'exact' }).in(column, batch);
      if (e) throw new Error(`${table}: ${e.message}`);
      return count ?? 0;
    });
  for (const [table, column] of TABLES) console.log(`${table}: ${await remove(table, column)} rows`);
  for (const u of users) {
    if (!isLoadtestUser(u, domain)) continue;
    const { error: e } = await db.auth.admin.deleteUser(u.id);
    if (e) throw new Error(`auth user ${u.email}: ${e.message}`);
  }
  console.log(`auth users: ${users.length}`);
  console.log(`people: ${await remove('people', 'email')} rows. Done.`);
}

/** Runs `fn` over the emails BATCH at a time (keeps PostgREST URLs short) and sums the counts. */
async function inBatches(emails: string[], fn: (batch: string[]) => Promise<number>): Promise<number> {
  let sum = 0;
  for (let i = 0; i < emails.length; i += BATCH) sum += await fn(emails.slice(i, i + BATCH));
  return sum;
}

main().catch((e) => {
  console.error(`${SCRIPT}: FAILED. ${(e as Error).message}`);
  process.exit(1);
});
