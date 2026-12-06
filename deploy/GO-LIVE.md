# Go-live, in order

Each step names who does it and what must be true before the next one. The details live in the linked files.

**Rule:** nothing touches the main (production) project until every staging step passes and the owner says go.

**Deadlines (IST):** production must be live, out of dry run and reset **before Mon 7 Dec 19:00** (kickoff). The first daily challenge unlocks at **20:05**; anything played before the reset is deleted by it.

## Decisions to make first

| Decision | Where it goes | Note |
|---|---|---|
| `HOT_SEAT_CLOSES_AT` (placeholder 23:30, Sarthak to confirm) | `deploy/<env>.env` | Compiled into the image: changing it later needs a redeploy |
| `ADMIN_EMAILS` (the organisers) | `deploy/<env>.env` | Only these people see `/admin` |
| `MIN_INSTANCES` | `deploy/<env>.env` | `0` keeps Cloud Run at ₹0 when idle but the first visitor waits for a cold start; `1` costs money all day |
| Which Agent Breaker drafts go live | Admin → Questions, draft → live (step B1) | You send the list of ids; none are promoted without it |

## A. Staging

> **6 Dec decision: there is no staging project; section A is skipped and production is set up directly
> ([TONIGHT.md](TONIGHT.md)).** The load-test users (A5, A9), `smoke-staging` (A6) and the k6 runs (A7) are
> **tomorrow, staging only, if a staging project is created.** No load test runs against production, and the staging
> scripts refuse the main project.

| # | Who | Step | Done when |
|---|---|---|---|
| A0 | Owner | One-time GCP setup, [README.md](README.md) steps 1–7, including both secrets per environment (Supabase service role, Anthropic key) in Secret Manager. | `gcloud secrets list` shows `aiweek-*-staging` and `aiweek-*-prod` |
| A1 | Owner | Create `.env.staging.local` with the aiweek-staging keys and `STAGING_PROJECT_REF=<20-character ref>`. Never paste keys into chat or git. In the staging Supabase dashboard, turn **Confirm email** off (Authentication → Sign In / Providers → Email): the test addresses are fake. | `DATA_ENV=staging LOADTEST_PASSWORD=<12+ chars> npx tsx scripts/loadtest-users-create.ts --count 1` prints a plan, not `refused` |
| A2 | Owner | Apply migrations 0008–0024 to staging: [staging-migrations.md](staging-migrations.md). 0012 runs alone. | Each verification query returns `t` |
| A3 | Owner | Seed staging: `prod-seed.sql`, then `set-treasure.sql` with **test** values. Keep the built-in Hot Seat bank (don't upload one). | `prod-db-status.sql` and `prod-seed-status.sql` are all `t` |
| A4 | Owner | Fill `deploy/staging.env` from `example.env`. Run `deploy/deploy.sh staging` (plan only), then `--confirm`. **First deploy:** the URL isn't known yet. Deploy once, put the URL in `NEXT_PUBLIC_SITE_URL`, deploy again (README "first deploy"). | Smoke test in the script passes. `curl <url>/api/ready` shows `"dataEnv":"staging"` |
| A5 | Owner | Create test users: `DATA_ENV=staging LOADTEST_PASSWORD=… npx tsx scripts/loadtest-users-create.ts --count 200`, read the plan, then add `--confirm`. Emails are `loadtest+NNNN@<LOADTEST_EMAIL_DOMAIN>` (any plain hostname, default `mediamint.com`); each user is marked `user_metadata.loadtest = true`. It refuses if staging could send emails. | `done: 200 created` |
| A6 | Claude, when you say so | Smoke test: `DATA_ENV=staging BASE_URL=<staging URL> LOADTEST_PASSWORD=… npx tsx --conditions=react-server scripts/smoke-staging.ts` | `smoke-staging ok`, no custom-bank warning |
| A7 | Claude, when you say so | Load tests: the k6 scripts in `perf/k6/` (see `perf/baseline.md`). `LOADTEST_USERS` must not exceed the A5 count. | Numbers recorded in `perf/baseline.md` |
| A8 | Claude | Lighthouse on the staging URL, median of 5 (`docs/perf.md`). | Numbers recorded in `docs/perf.md` |
| A9 | Owner | Remove the test users: `scripts/loadtest-users-delete.ts` (same `LOADTEST_EMAIL_DOMAIN`) prints users and rows per table; then `--confirm`. It deletes only users with a `loadtest+NNNN` address **and** the load-test marker, so a real person's plus-address is never touched. | `people: N rows. Done.` |

**Gate:** the owner reviews A1–A9 and says go.

## B. Content, before the production seed

| # | Who | Step |
|---|---|---|
| B1 | Owner + Vijender | Review `review/questions-review.csv` (make it: `npx tsx --conditions=react-server scripts/check-question-sources.ts --csv`; git-ignored, contains answers). Send the Agent Breaker draft ids to promote. |
| B2 | Owner | Switch each approved id live in Admin → Questions (Agent Breaker tab, Switch live, with a reason). It is audited and needs no deploy or seed. The editor warns about any fact without a source but does not block. |

## C. Production

| # | Who | Step | Done when |
|---|---|---|---|
| C1 | Owner | [migrate-prod.md](migrate-prod.md) steps 0–5: back up, migrate, seed, set the real treasure. | Both status files are all `t` |
| C2 | Owner | Fill `deploy/prod.env` (`DRY_RUN=off`; switch the dry run on at `/admin/dry-run` after the first sign-in, so go-live needs no redeploy). Run `deploy/deploy.sh prod` (plan), then `--confirm` (it asks you to type `prod`). Same two-deploy rule for the URL as A4. | Smoke test passes |
| C3 | Organisers | Import the HRMS people list at `/admin/people`. | People can register |
| C4 | Organisers | Rehearse in dry run. Every window is open and every row is `is_test`. | Rehearsal signed off |
| C5 | Owner | **Before Mon 19:00:** switch the dry run off at `/admin/dry-run` (if `DRY_RUN=on` was used instead, set it off and deploy), then `/admin` → Tools → **Reset for go-live**. | Status files all `t` again; the DRY RUN banner is gone |

## If it goes wrong

- **App:** `deploy/rollback.sh prod` prints the plan (no gcloud); `deploy/rollback.sh prod --confirm` sends traffic back to the previous revision. It does not roll back the database.
- **Database:** see "If something goes wrong" in [migrate-prod.md](migrate-prod.md). After 0023/0024, fix and roll forward.

## Before ever making this repo public

The GitHub repo is private. Before changing that:

1. Remove `HANDOFF.md` and `HANDOFF-history.md` (internal session notes).
2. Check licences of every third-party asset (fonts, images, `_design-ref/` stays out of git).
3. Check answers: the question banks, seeds, check fixtures, guardian and judge prompts, and Heist level logic are all in the code today.
4. Then decide Option B: move banks, answers, prompts and seeds to a git-ignored `private/` folder with a small fake demo bank.
5. Run `scripts/make-public-snapshot.sh` and push only `public-main`; never push `main` (its history has answers and internal data).
