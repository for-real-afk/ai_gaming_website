# Tonight: production setup (main Supabase project)

A copy-paste runbook for one person. There is no staging project: everything below targets **production** (the main
Supabase project and the prod Cloud Run service). You run every command yourself. Run them in Git Bash from the
`ai-week/` folder unless a step says "SQL editor" or "dashboard". Fill in `<…>` values yourself; never paste a key
into chat or into a file that git tracks.

No load test runs against prod. `scripts/smoke-staging.ts` and the `loadtest-users-*` scripts are staging-only and
refuse prod: don't point them here.

| # | Step | Time |
|---|---|---|
| 1 | Rotate the exposed keys | 5 min |
| 2 | Prod DB state check (+ backup if real users exist) | 5 min |
| 3 | Migrations, seed, demo cleanup, dashboard settings | 15 min |
| 4 | Admin access (allowlist stays empty) | 3 min |
| 5 | GCP setup + `deploy/prod.env` | 15 min |
| 6 | Deploy prod + smoke | 20 min |
| 7 | Prod settings check | 5 min |
| 8 | Rehearsal in admin test mode (+ real-LLM check) | 15 min |
| 9 | Go-live reset | at go-live |
| 10 | Rollback | as needed |

---

## 1. Rotate the exposed keys first

An `sb_secret_…` key was pasted in chat. Treat it as public.

1. Supabase dashboard → the **main** project → Project Settings → **API Keys** → Secret keys → **Create new secret key**
   (name it `aiweek-prod-run`).
2. **Delete** the old secret key whose value starts `sb_secret_Y2s-`. If it isn't in this project, look in any other
   project you made tonight and delete it there.
3. The new key goes **only** into Secret Manager (step 5). Not into `.env.local`, not into chat.
4. If the Anthropic key or the DB password were ever pasted in chat and not rotated since, rotate them too
   (console.anthropic.com → API keys; Supabase → Database → Reset database password).

**Expect:** the old key no longer listed. **Fail:** "can't delete: in use" → create the new one first, then delete.

---

## 2. Prod DB state check

SQL editor of the **main** project (check the ref in the browser URL). Read-only:

```sql
select
  (select count(*) from auth.users) as auth_users,
  (select count(*) from public.profiles) as profiles,
  (select count(*) from public.profiles where email like '%@databeat.example') as demo_profiles,
  (select count(*) from public.scores) as scores,
  (select count(*) from public.teams) as teams,
  case when to_regclass('public.people') is null then null
       else (xpath('/row/c/text()', query_to_xml('select count(*) as c from public.people', false, true, '')))[1]::text::int end as people;

select email, created_at, last_sign_in_at from auth.users order by created_at;   -- who has an account
```

Then paste and run `deploy/prod-db-status.sql`. **Expect:** migration rows `0001`–`0007` = `t`, `0008`–`0027` = `f`.

- `demo_profiles` > 0 or `scores` > 0 with no real players: that is the 3 Dec demo seed. Step 3 removes it.
- **Backup:** if `auth_users` lists only you (or is empty), a backup is optional: there is nothing real to lose.
  If anyone else has an account, back up first (needs `pg_dump` 15+; connection string from Project Settings →
  Database → Session pooler, typed at the prompt):
  ```bash
  read -rs PROD_DB_URL && export PROD_DB_URL
  pg_dump "$PROD_DB_URL" --format=custom --no-owner --no-privileges --schema=public --schema=auth \
    --file="aiweek-prod-$(date +%Y%m%d-%H%M).dump" && ls -lh aiweek-prod-*.dump
  ```
  Keep the dump off the repo.

| Fail | Fix |
|---|---|
| A row after the first `f` is `t` (out of order) | Stop. Send me the status output before applying anything. |
| `0001`–`0007` not all `t` | Use the per-file path in `deploy/migrate-prod.md` step 3 from the first `f`. |

---

## 3. Migrations, seed, demo cleanup, dashboard settings

### 3a. Dashboard settings (main project)

| Where | Setting |
|---|---|
| Project Settings → JWT Keys | **Migrate JWT secret**, create the new ECC (P-256) standby key, then **Rotate**. Leave the legacy secret **active** (don't revoke it). |
| Authentication → Sign In / Providers → Email | **Confirm email: OFF** |
| Authentication → Sign In / Providers → Google | **OFF** |
| Authentication → Sign In / Providers | **Allow new users to sign up: OFF** (the app registers allowlisted people through the admin API) |

### 3b. Bundles (only what's missing: 0008–0027), one SQL editor tab each, wait for each to finish

| Run | File | Then run in a new tab (must return `t`) |
|---|---|---|
| A | `deploy/sql/prod-A.sql` (0008–0011) | `select exists (select 1 from pg_proc where proname='breaker_record_score');` |
| 0012 | `deploy/sql/prod-0012.sql` **alone, in its own tab** | `select exists (select 1 from pg_enum e join pg_type t on t.oid=e.enumtypid where t.typname='activity_kind' and e.enumlabel='bazaar');` |
| B | `deploy/sql/prod-B.sql` (0013–0027) | `select to_regclass('public.question_versions') is not null;` |

Then `deploy/prod-db-status.sql` → **every row `t`** (all 27 migrations, RLS on every table, no anonymous writes).

### 3c. Seed and demo cleanup

1. `deploy/prod-seed.sql` (configuration only: days, activities, awards, questions, placeholder treasure).
2. `deploy/prod-clean-demo.sql` → its last query must return **0 in every column**. Removes the `@databeat.example`
   demo people, their scores and progress, and teams with no real member. Configuration stays.
3. `deploy/prod-seed-status.sql` → every row `t` except `real treasure set` = `warn`.
4. Treasure: `deploy/set-treasure.sql` with the **real** clue and key (replace both `<<PLACEHOLDER>>` values in the
   editor; never save them in a file). Re-run `deploy/prod-seed-status.sql`: now every row `t`.

| Fail | Fix |
|---|---|
| Bundle error part-way | `deploy/prod-db-status.sql`; continue one file at a time from the first `f` (`supabase/migrations/<file>`). |
| 0013 fails: `unsafe use of new value "bazaar"` | 0012 ran in the same tab/transaction. Run 0012 alone, wait, then B again. |
| `prod-clean-demo` count not 0 | send me the four numbers; don't continue |
| `no demo people` fails in seed-status | `delete from public.people where email like '%@databeat.example';` then re-check |

---

## 4. Admin access (the allowlist stays empty)

SQL editor (type your two organiser addresses in place of the placeholders):

```sql
insert into public.people (email, name, role_level, company, source) values
  (lower('<admin-email-1>'), 'Organiser 1', 'ic', 'MediaMint', 'manual'),
  (lower('<admin-email-2>'), 'Organiser 2', 'ic', 'MediaMint', 'manual')
on conflict (email) do nothing;
select count(*) from public.people;   -- expect 2: nobody else can register until you import the HRMS CSV (step 9)
```

`ADMIN_EMAILS` (the same two addresses, comma-separated) goes into `deploy/prod.env` in step 5.

---

## 5. GCP setup + `deploy/prod.env`

```bash
PROJECT_ID=<gcp-project-id>
REGION=asia-south1
gcloud config set project "$PROJECT_ID"

gcloud services enable run.googleapis.com artifactregistry.googleapis.com cloudbuild.googleapis.com \
  secretmanager.googleapis.com billingbudgets.googleapis.com

gcloud artifacts repositories create aiweek --repository-format=docker --location="$REGION" \
  --description="AI Week images, tagged by git SHA"
gcloud iam service-accounts create aiweek-run --display-name="AI Week Cloud Run runtime"

# Secrets: typed at the prompt. Service role = the NEW secret key from step 1. Anthropic = the real key.
for NAME in aiweek-supabase-service-role-prod aiweek-anthropic-key-prod; do
  gcloud secrets create "$NAME" --replication-policy=automatic
  echo "value for $NAME:"; read -rs VALUE; printf '%s' "$VALUE" | gcloud secrets versions add "$NAME" --data-file=-; unset VALUE
  gcloud secrets add-iam-policy-binding "$NAME" \
    --member="serviceAccount:aiweek-run@$PROJECT_ID.iam.gserviceaccount.com" --role=roles/secretmanager.secretAccessor
done

gcloud iam service-accounts add-iam-policy-binding "aiweek-run@$PROJECT_ID.iam.gserviceaccount.com" \
  --member="user:$(gcloud config get-value account)" --role=roles/iam.serviceAccountUser

# Cloud Build (the image is built in GCP from this folder; no local Docker). Grant both build accounts.
PROJECT_NUMBER=$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')
for SA in "$PROJECT_NUMBER-compute@developer.gserviceaccount.com" "$PROJECT_NUMBER@cloudbuild.gserviceaccount.com"; do
  gcloud artifacts repositories add-iam-policy-binding aiweek --location="$REGION" \
    --member="serviceAccount:$SA" --role=roles/artifactregistry.writer
  gcloud projects add-iam-policy-binding "$PROJECT_ID" --member="serviceAccount:$SA" --role=roles/storage.objectViewer --condition=None
  gcloud projects add-iam-policy-binding "$PROJECT_ID" --member="serviceAccount:$SA" --role=roles/logging.logWriter --condition=None
done
# "does not exist" for the legacy @cloudbuild account in a new project is fine.
gcloud builds list --region "$REGION" --limit 1    # no error = Cloud Build usable

# Budget alerts (alerts only). USD amounts if the billing account is in USD.
BILLING=$(gcloud billing projects describe "$PROJECT_ID" --format='value(billingAccountName)' | sed 's|billingAccounts/||')
gcloud billing budgets create --billing-account="$BILLING" --display-name="aiweek ₹500" \
  --budget-amount=500INR --filter-projects="projects/$PROJECT_ID" --threshold-rule=percent=1.0
gcloud billing budgets create --billing-account="$BILLING" --display-name="aiweek ₹1500" \
  --budget-amount=1500INR --filter-projects="projects/$PROJECT_ID" --threshold-rule=percent=0.5 --threshold-rule=percent=1.0
```

```bash
cp deploy/example.env deploy/prod.env
git check-ignore deploy/prod.env      # must print deploy/prod.env
```

`deploy/prod.env` (replace **every** `<…>`: a leftover `<` stops `deploy.sh` with `syntax error near unexpected token`):

| Key | Value |
|---|---|
| `PROJECT_ID` | GCP project id |
| `SERVICE` | `aiweek-prod` |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<main-ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | main project's **publishable** key (public) |
| `NEXT_PUBLIC_SITE_URL` | `https://placeholder.invalid` for the first deploy, then the real URL (step 6) |
| `ADMIN_EMAILS` | your two organiser addresses, comma-separated |
| `DRY_RUN` | `off` (dry run is switched on in the admin, step 7, so go-live needs no redeploy) |
| `MIN_INSTANCES` | `0` until event week, then `1` |

---

## 6. Deploy prod

`check:all` runs inside `deploy.sh prod` (≈8 min; `--fast` is refused for prod).

```bash
git status --short                    # must be empty
deploy/deploy.sh prod                 # check:all + plan; changes nothing
deploy/deploy.sh prod --confirm       # asks you to type "prod"; build → candidate → smoke → 100%
```

**Expect:** `check:all ok`, `==> 4/5 smoke test the candidate`, `smoke ok: https://candidate---aiweek-prod-….run.app`,
`done: prod runs <sha>`.

First deploy only: set the real URL and deploy again (it is compiled into the image):

```bash
URL=$(gcloud run services describe aiweek-prod --region asia-south1 --format='value(status.url)'); echo "$URL"
# put $URL into NEXT_PUBLIC_SITE_URL in deploy/prod.env, then:
deploy/deploy.sh prod --confirm
deploy/smoke.sh "$URL"
BASE_URL="$URL" npx tsx scripts/smoke-prod-readonly.ts
```

**Expect:** `smoke ok: …` and `smoke-prod-readonly ok: N/N checks passed … GET/HEAD only, nothing written`.
After you register a normal player later, re-run it with that player's browser cookie for the answer-field checks:
`SMOKE_COOKIE='<cookie header>' BASE_URL="$URL" npx tsx scripts/smoke-prod-readonly.ts`.

---

## 7. Prod settings that must be right

| Check | How | Expect |
|---|---|---|
| `DATA_ENV=prod` | `curl -s "$URL/api/ready"` | `"db":"up","dataEnv":"prod"` |
| Real LLM, not fake | `gcloud run services describe aiweek-prod --region asia-south1 --format=yaml \| grep -A1 -E 'BREAKER_LLM\|ANTHROPIC'` | `ANTHROPIC_API_KEY` from secret; **no** `BREAKER_LLM` |
| Dry run **on** until go-live | Register with your email, sign in, `/admin/dry-run` → switch on (reason: "until go-live") | Dashboard: "Dry run off" item red; DRY RUN banner shows |
| No game forced open | `/admin` dashboard → "No game forced open or closed" | green |
| Treasure | dashboard → "Treasure set" | green |

---

## 8. Rehearsal in admin test mode

First real run of the test-mode isolation (so far only tested in PGlite). Test-mode rows use a
`…@aiweek-test.invalid` identity that boards never count, even during the dry run.

1. Admin dashboard → **Your test mode: on** (it is on by default for organisers).
2. **Before** snapshot (copy your browser's `Cookie` request header from DevTools → Network into `C`; don't save it):
   ```bash
   read -rs C
   for p in boards boards/vp breaker/board escape/board heist/board; do
     curl -s -H "cookie: $C" "$URL/api/$p" > "before-${p//\//-}.json"; done
   ```
   Also screenshot: Leaderboard (Overall, VP), `/live`.
3. Play (real-LLM check; watch the logs in a second terminal:
   `gcloud beta run services logs tail aiweek-prod --region asia-south1 --log-filter='jsonPayload.evt="llm"'`):
   - **Agent Breaker:** one round with a free-text break attempt. Logs: `"evt":"llm","kind":"judge","ok":true` and
     `"kind":"persona","ok":true`, `ms` under 5000.
   - **Honeyhollow Heist:** level 1, one attempt. Logs: `"kind":"victim","ok":true` (ms under 8000) and
     `"kind":"judge","ok":true`.
   - **Hot Seat:** start, use **Ask the AI**. Logs: `"kind":"persona","ok":true`. The hint names an option.
   - Guard and timeouts: `"ok":false` lines show `err` (`queue_timeout`, `circuit_open`, `TimeoutError`). A few are
     fine; many in a row = key or quota problem (see table). No `"evt":"error"` lines.
4. **After** snapshot: same loop with `after-` names, then
   `for f in before-*.json; do cmp -s "$f" "after-${f#before-}" && echo "same $f" || echo "DIFF $f"; done`
   **Expect:** `same` for all five, and the screenshots match. A `DIFF` = test rows leak onto boards: stop, send me
   the file names.
5. Admin dashboard → Test mode → **Reset my test runs** (all games).

---

## 9. Go-live reset (see `deploy/GO-LIVE.md` C5)

1. `/admin/dry-run` → switch **off** (reason "go-live").
2. `/admin` → Tools → **Reset for go-live**, type `RESET FOR GO-LIVE`.
3. Re-run the step 8 snapshot loop: boards empty apart from configuration.
4. `deploy/prod-db-status.sql` and `deploy/prod-seed-status.sql`: every row `t`.
5. `/admin/people` → import the HRMS CSV. Only now can other people register.

---

## 10. Rollback

- **App:** `deploy/rollback.sh prod` (plan) → `deploy/rollback.sh prod --confirm` (previous revision). Code only.
- **DB:** migrations roll forward only. If step 3 broke something, restore the step 2 dump
  (`pg_restore --clean --if-exists -d "$PROD_DB_URL" aiweek-prod-<stamp>.dump`) or fix forward; see `deploy/migrate-prod.md`.
- **Take the site offline:** `gcloud run services update aiweek-prod --region asia-south1 --no-allow-unauthenticated`
  (undo: `--allow-unauthenticated`).

---

## Failure → fix

| Symptom | Likely cause | Fix |
|---|---|---|
| `permission denied for table …` / `42501` | a bundle didn't finish, or the build predates 0023/0024 | `deploy/prod-db-status.sql`; run the first `f` file; deploy the current build |
| `permission denied for function …` / `PGRST202` | RPC grant missing or function not created | as above, then `notify pgrst, 'reload schema';` and wait 10 s |
| Server won't start: `… is missing (DATA_ENV=prod)` | missing env (`src/env.ts` names it) | add it to `deploy/prod.env` (public) or the secret (keys); redeploy |
| Every button fails with 403 | `NEXT_PUBLIC_SITE_URL` ≠ the URL in the browser (CSRF) | fix in `deploy/prod.env`; redeploy |
| Signed in, but bounced to `/` or 401 on every API | cookie not stored, or `getClaims()` can't verify (no signing key rotated in, or legacy secret revoked) | JWT Keys: new key rotated in, legacy active; sign out and in |
| `Invalid API key` | publishable or secret key from another project, or the deleted key | copy the keys again from the main project; new secret version; redeploy |
| Cloud Run: `failed to start and listen on the port defined by PORT=8080` | crash at boot | `gcloud run services logs read aiweek-prod --region asia-south1 --limit 50`; fix the named variable |
| Cloud Run: `Permission denied on secret …` | `aiweek-run` lacks `secretAccessor` | re-run that secret's `add-iam-policy-binding` |
| Deploy: `iam.serviceaccounts.actAs` denied | "deploy as" binding missing | re-run that line in step 5 |
| `Cloud Build API has not been used in project … or it is disabled` | API off | `gcloud services enable cloudbuild.googleapis.com`; wait 1–2 min |
| `builds submit`: `PERMISSION_DENIED: The caller does not have permission` | your account can't start builds or upload source | give yourself `roles/cloudbuild.builds.editor`, or deploy as Owner/Editor |
| Build: `Permission "artifactregistry.repositories.uploadArtifacts" denied` | build SA can't push | re-run the build-SA loop (artifactregistry.writer) |
| Build: `does not have storage.objects.get access` | build SA can't read the source | re-run the build-SA loop (storage.objectViewer) |
| Build: `does not have permission to write logs` | build SA lacks logWriter | re-run the build-SA loop (logging.logWriter) |
| `deploy.sh`: `check:all` fails | a check fails on this machine | send me the failing check's line; don't use `--fast` (refused for prod) |
| Register: "not on the list" | email not in `people` | step 4 |
| LLM logs: many `"ok":false` with `"status":401` | wrong Anthropic key in the secret | add a new secret version with the right key; redeploy |
| LLM logs: `"status":429` / `circuit_open` | rate limit or quota | wait; check the Anthropic console limits |
| `smoke-prod-readonly`: `dataEnv is staging` or `db is mock` | wrong env on the service | check `deploy/prod.env` and redeploy |
| `smoke-prod-readonly`: `returned answer fields` | an endpoint leaks answers | stop; send me the line (P0) |

Logs: `gcloud run services logs read aiweek-prod --region asia-south1 --limit 100`.
Build logs: `gcloud builds list --region asia-south1 --limit 3`, then `gcloud builds log <BUILD_ID> --region asia-south1`.

---

## Later (not tonight)

- Container checks (no Docker on this laptop): image size, non-root (`USER node`), `/api/health` on a fresh
  revision, clean SIGTERM drain during a deploy.
- Load-test users and k6: **tomorrow, staging only, if a staging project is created.** No load test runs against prod.
