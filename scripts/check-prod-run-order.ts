// Walks deploy/sql/PROD-RUN-ORDER.md in PGlite, step by step, from the main project's starting point (0001–0007 plus
// demo rows): S1 state check, S3a preview vs what S3b prod-clean-demo.sql really deletes, S4 bundles, S5 seed, S6 the
// organiser insert (taken from the md), S7 final check. Also: S7 catches RLS off and a server-only grant; S1/S7 are
// not stale against scripts/gen-prod-run-sql.ts.
// Run: npx tsx --conditions=react-server scripts/check-prod-run-order.ts
import { readFileSync } from 'node:fs';
import type { PGlite } from '@electric-sql/pglite';
import { migratedDb } from './check-rls';
import { FINAL_FILE, STATE_FILE, finalCheckSql, stateCheckSql } from './gen-prod-run-sql';

const read = (f: string): string => readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
const failures: string[] = [];
const expect = (ok: boolean, what: string): void => {
  if (!ok) failures.push(what);
};

const TABLES = ['teams', 'team_members', 'scores', 'attendance', 'profiles'] as const;

async function counts(db: PGlite): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const t of TABLES) out[t] = Number((await db.query<{ n: number }>(`select count(*) as n from public.${t}`)).rows[0].n);
  return out;
}

/** S3a preview must equal the rows S3b deletes, per table; S3b's own verification row must be all 0. */
async function checkCleanup(db: PGlite, label: string): Promise<void> {
  const preview = (await db.query<Record<string, number>>(read('deploy/sql/prod-clean-demo-preview.sql'))).rows[0];
  const before = await counts(db);
  const res = await db.exec(read('deploy/prod-clean-demo.sql'));
  const after = await counts(db);
  for (const t of TABLES)
    expect(Number(preview[t]) === before[t] - after[t], `${label}: preview ${t}=${preview[t]} but cleanup deleted ${before[t] - after[t]}`);
  const verify = res[res.length - 1].rows[0] as Record<string, number>;
  expect(Object.values(verify).every((n) => Number(n) === 0), `${label}: cleanup verification not all 0: ${JSON.stringify(verify)}`);
}

async function state(db: PGlite): Promise<Map<string, string>> {
  const rows = (await db.query<{ item: string; value: string }>(read(STATE_FILE))).rows;
  return new Map(rows.map((r) => [r.item, r.value]));
}

const finalResult = async (db: PGlite): Promise<string> => (await db.query<{ result: string }>(read(FINAL_FILE))).rows[0].result;

/** The [S6] sql block of the md, with test addresses in place of the placeholders. */
function s6Sql(): string {
  const m = read('deploy/sql/PROD-RUN-ORDER.md').match(/```sql\n(-- \[S6\][\s\S]*?)```/);
  if (!m) throw new Error('PROD-RUN-ORDER.md: [S6] sql block not found');
  let i = 0;
  return m[1].replace(/<EMAIL>/g, () => ` Organiser${++i}@Example.org `);
}

async function main(): Promise<void> {
  expect(read(STATE_FILE) === stateCheckSql(), `${STATE_FILE} is stale: run npx tsx scripts/gen-prod-run-sql.ts`);
  expect(read(FINAL_FILE) === finalCheckSql(), `${FINAL_FILE} is stale: run npx tsx scripts/gen-prod-run-sql.ts`);

  // Main project today: 0001–0007, demo rows from 3 Dec, one real person (not signed in) with a score.
  const db = await migratedDb('0008');
  await db.exec(`
    insert into public.activities (id, name, kind, is_scored) values ('agent-breaker', 'Agent Breaker', 'game', true);
    insert into public.activities (id, name, kind, is_scored, participant_type) values ('demo-team-game', 'Team game', 'game', true, 'team');
    insert into public.teams (id, name, type) values ('demo-team', 'Demo', 'trivia'), ('mixed-team', 'Mixed', 'trivia');
    insert into public.profiles (email, display_name) values ('aarav@databeat.example', 'Aarav'), ('real.person@example.org', 'Real');
    insert into public.team_members values ('demo-team', 'aarav@databeat.example'), ('mixed-team', 'aarav@databeat.example'), ('mixed-team', 'real.person@example.org');
    insert into public.scores (activity_id, player_email, score) values ('agent-breaker', 'aarav@databeat.example', 9), ('agent-breaker', 'real.person@example.org', 5);
    insert into public.scores (activity_id, team_id, score) values ('demo-team-game', 'demo-team', 3), ('demo-team-game', 'mixed-team', 4);
    insert into public.attendance (activity_id, player_email) values ('agent-breaker', 'aarav@databeat.example');`);

  // S1
  let s = await state(db);
  for (let n = 1; n <= 27; n++) {
    const step = String(n).padStart(4, '0');
    const v = s.get(`migration ${step}`) ?? '(missing)';
    expect(v.startsWith(n <= 7 ? 't' : 'f'), `S1 at 0007: migration ${step} = ${v}`);
  }
  expect(s.get('count people') === 'no table', `S1 at 0007: count people = ${s.get('count people')}`);
  expect(s.get('.example emails in profiles') === '1', `S1 at 0007: .example profiles = ${s.get('.example emails in profiles')}`);
  expect(s.get('count auth.users') === '0', `S1 at 0007: auth.users = ${s.get('count auth.users')}`);

  // S3a + S3b, twice (re-run must be a no-op)
  await checkCleanup(db, 'S3 at 0007');
  await checkCleanup(db, 'S3 re-run');
  const kept = (await db.query<{ n: number }>(
    `select (select count(*) from public.scores where player_email = 'real.person@example.org')
          + (select count(*) from public.teams where id = 'mixed-team') as n`)).rows[0];
  expect(Number(kept.n) === 2, "S3: cleanup removed the real person's score or their team");

  // S4
  for (const b of ['prod-A', 'prod-0012', 'prod-B']) await db.exec(read(`deploy/sql/${b}.sql`));
  s = await state(db);
  for (let n = 1; n <= 27; n++) {
    const step = String(n).padStart(4, '0');
    expect((s.get(`migration ${step}`) ?? 'f').startsWith('t'), `S1 after bundles: migration ${step} = ${s.get(`migration ${step}`)}`);
  }

  // S5
  await db.exec(read('deploy/prod-seed.sql'));
  const seedFails = (await db.query<{ ok: boolean; severity: string; name: string }>(read('deploy/prod-seed-status.sql'))).rows.filter((r) => !r.ok && r.severity === 'fail');
  expect(seedFails.length === 0, `S5 seed status: ${seedFails.map((r) => r.name).join(', ')}`);

  // S6, twice (on conflict do nothing)
  await db.exec(s6Sql());
  await db.exec(s6Sql());
  const people = (await db.query<{ email: string; source: string }>('select email, source from public.people order by email')).rows;
  expect(people.length === 2 && people.every((p) => p.source === 'manual' && p.email === p.email.toLowerCase().trim()), `S6: people = ${JSON.stringify(people)}`);

  // S7
  const r = await finalResult(db);
  expect(r === 'ok (warn: real treasure set)', `S7 after full run: ${r}`);

  // S7 must catch a table with RLS off and a server-only function granted to authenticated
  await db.exec('alter table public.people disable row level security; grant execute on function public.ledger_points to authenticated;');
  const bad = await finalResult(db);
  expect(/people/.test(bad) && /ledger_points/.test(bad) && !bad.startsWith('ok'), `S7 missed RLS off / bad grant: ${bad}`);

  // Full DB with the full demo seed: preview equals deletions there too.
  const demo = await migratedDb();
  await demo.exec(read('supabase/seed.sql'));
  await demo.exec(read('deploy/prod-seed.sql'));
  await checkCleanup(demo, 'S3 on full demo seed');

  // S1 at every migration step: exactly the applied migrations show 't' (no false positive tells you to skip a bundle).
  for (let k = 0; k <= 27; k++) {
    const st = await state(await migratedDb(String(k + 1).padStart(4, '0')));
    for (let n = 1; n <= 27; n++) {
      const v = st.get(`migration ${String(n).padStart(4, '0')}`) ?? '(missing)';
      expect(v.startsWith(n <= k ? 't' : 'f'), `S1 with migrations up to ${k}: migration ${n} = ${v}`);
    }
  }

  for (const f of failures) console.error(`FAIL ${f}`);
  if (failures.length) process.exit(1);
  console.log('prod run order ok (S1 exact at every migration step, S3 preview = deletions twice, S4 bundles from 0007, S5, S6 from the md, S7 ok + catches RLS off and a bad grant)');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
