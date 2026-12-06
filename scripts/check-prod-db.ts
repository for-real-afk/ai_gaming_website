// Dry run of the production DB path in PGlite: all migrations, then deploy/prod-seed.sql twice (it must be
// re-runnable), then deploy/prod-db-status.sql and deploy/prod-seed-status.sql: the read-only checks you run against prod.
// prod-db-status.sql must also run on a DB with no migrations at all (it is how you find where to start).
// Also fails if prod-seed.sql is stale against supabase/seed.sql.
// Run: npx --yes tsx@4.19.2 --conditions=react-server scripts/check-prod-db.ts
import { readFileSync } from 'node:fs';
import { migratedDb } from './check-rls';
import { prodSeed } from './gen-prod-seed';

async function main(): Promise<void> {
  const seed = readFileSync('deploy/prod-seed.sql', 'utf8');
  if (seed.replace(/\r\n/g, '\n') !== prodSeed(readFileSync('supabase/seed.sql', 'utf8')))
    throw new Error('deploy/prod-seed.sql is stale: run npx --yes tsx@4.19.2 scripts/gen-prod-seed.ts');

  const { PGlite } = await import('@electric-sql/pglite');
  const empty = new PGlite();
  await empty.exec(`create role authenticated; create role anon; create publication supabase_realtime;`);
  const { rows: before } = await empty.query<{ ok: boolean; step: string }>(readFileSync('deploy/prod-db-status.sql', 'utf8'));
  if (before.some((r) => /^\d{4}$/.test(r.step) && r.ok)) throw new Error('prod-db-status.sql reports a migration as applied on an empty DB');

  const db = await migratedDb();
  await db.exec(seed);
  await db.exec(seed);

  type Row = { step: string; severity: string; name: string; ok: boolean; detail: string };
  const rows: Row[] = [];
  for (const f of ['deploy/prod-db-status.sql', 'deploy/prod-seed-status.sql']) rows.push(...(await db.query<Row>(readFileSync(f, 'utf8'))).rows);
  const failed = rows.filter((r) => !r.ok && r.severity === 'fail');
  for (const r of rows.filter((r) => !r.ok && r.severity === 'warn')) console.warn(`warn ${r.step} ${r.name}: ${r.detail}`);

  const { rows: demo } = await db.query<{ n: number }>(
    `select (select count(*) from public.profiles) + (select count(*) from public.scores) + (select count(*) from public.teams)
          + (select count(*) from public.team_members) + (select count(*) from public.heist_progress) as n`,
  );
  if (Number(demo[0].n) !== 0) failed.push({ step: 'seed', severity: 'fail', name: 'prod seed adds people, teams or scores', ok: false, detail: `${demo[0].n} rows` });

  // deploy/prod-clean-demo.sql on a DB that got the demo seed (as the main project did on 3 Dec), plus one real person:
  // every demo row goes, the real person and the configuration stay, and it is safe to re-run.
  const demoDb = await migratedDb();
  await demoDb.exec(readFileSync('supabase/seed.sql', 'utf8'));
  await demoDb.exec(seed);
  await demoDb.exec(`insert into public.profiles (email, display_name) values ('real.person@example.org', 'Real Person');
    insert into public.scores (activity_id, player_email, score) values ('agent-breaker', 'real.person@example.org', 5);`);
  const clean = readFileSync('deploy/prod-clean-demo.sql', 'utf8');
  for (let i = 0; i < 2; i++) {
    const res = await demoDb.exec(clean);
    const counts = res[res.length - 1].rows[0] as Record<string, number>;
    if (Object.values(counts).some((n) => Number(n) !== 0)) failed.push({ step: 'clean', severity: 'fail', name: 'prod-clean-demo leaves demo rows', ok: false, detail: JSON.stringify(counts) });
  }
  const { rows: kept } = await demoDb.query<{ real: number; demo: number; activities: number; questions: number }>(
    `select (select count(*) from public.scores where player_email = 'real.person@example.org') as real,
            (select count(*) from public.profiles where email like '%@databeat.example')
              + (select count(*) from public.teams) + (select count(*) from public.heist_progress) as demo,
            (select count(*) from public.activities) as activities, (select count(*) from public.breaker_questions) as questions`,
  );
  const k = kept[0];
  if (Number(k.real) !== 1 || Number(k.demo) !== 0 || Number(k.activities) === 0 || Number(k.questions) === 0)
    failed.push({ step: 'clean', severity: 'fail', name: 'prod-clean-demo kept the wrong rows', ok: false, detail: JSON.stringify(k) });
  const afterClean = (await demoDb.query<Row>(readFileSync('deploy/prod-seed-status.sql', 'utf8'))).rows.filter((r) => !r.ok && r.severity === 'fail');
  for (const r of afterClean) failed.push({ ...r, name: `after prod-clean-demo: ${r.name}` });

  if (failed.length) {
    for (const r of failed) console.error(`FAIL ${r.step} ${r.name}: ${r.detail}`);
    process.exit(1);
  }
  console.log(`prod db ok (${rows.length} checks)`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
