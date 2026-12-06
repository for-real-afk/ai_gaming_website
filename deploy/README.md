# Deploying AI Week to Cloud Run

| File | What it does |
|---|---|
| `GO-LIVE.md` | The whole path in order: staging, the go gate, content review, production |
| `deploy.sh staging\|prod [--confirm]` | Checks, build, a tagged candidate with no traffic, a smoke test, then 100% traffic |
| `smoke.sh <url>` | Read-only checks of one URL: health, ready, auth walls, headers, CSRF |
| `rollback.sh staging\|prod [revision]` | Sends traffic back to the previous revision (or the one you name) |
| `cloudbuild.yaml` | The image build on Cloud Build. You don't need Docker locally |
| `example.env` | Template for `deploy/staging.env` and `deploy/prod.env` (both git-ignored) |
| `secrets.md` | Which values are secret, where they live, and how to rotate them |
| `migrate-prod.md` | Production database migration, with a backup first |

Run the commands from the repo root in Git Bash or Cloud Shell. They need `gcloud`, `node` and `npm`.

## One-time GCP setup (per project)

Set these once per shell:

```bash
PROJECT_ID=<gcp-project-id>
REGION=asia-south1
gcloud config set project "$PROJECT_ID"
```

### 1. APIs

```bash
gcloud services enable run.googleapis.com artifactregistry.googleapis.com cloudbuild.googleapis.com \
  secretmanager.googleapis.com billingbudgets.googleapis.com
```

### 2. Artifact Registry repository

```bash
gcloud artifacts repositories create aiweek --repository-format=docker --location="$REGION" \
  --description="AI Week images, tagged by git SHA"
```

### 3. Runtime service account: it can read its secrets and nothing else

```bash
gcloud iam service-accounts create aiweek-run --display-name="AI Week Cloud Run runtime"
```

Don't grant it any project-level role. Step 4 grants `secretAccessor` on each secret.

### 4. Secrets

Create one set per environment. You type each value at the prompt, so nothing goes into a file or the shell history:

```bash
for ENV_NAME in staging prod; do
  for NAME in aiweek-supabase-service-role-$ENV_NAME aiweek-anthropic-key-$ENV_NAME; do
    gcloud secrets create "$NAME" --replication-policy=automatic
    echo "value for $NAME:"; read -rs VALUE; printf '%s' "$VALUE" | gcloud secrets versions add "$NAME" --data-file=-; unset VALUE
    gcloud secrets add-iam-policy-binding "$NAME" \
      --member="serviceAccount:aiweek-run@$PROJECT_ID.iam.gserviceaccount.com" --role=roles/secretmanager.secretAccessor
  done
done
```

### 5. Let your account deploy as the runtime service account

```bash
gcloud iam service-accounts add-iam-policy-binding "aiweek-run@$PROJECT_ID.iam.gserviceaccount.com" \
  --member="user:$(gcloud config get-value account)" --role=roles/iam.serviceAccountUser
```

### 6. Let Cloud Build push images

Builds run as the Cloud Build service account. In newer projects that is the default compute service account.

```bash
PROJECT_NUMBER=$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')
gcloud artifacts repositories add-iam-policy-binding aiweek --location="$REGION" \
  --member="serviceAccount:$PROJECT_NUMBER-compute@developer.gserviceaccount.com" --role=roles/artifactregistry.writer
gcloud artifacts repositories add-iam-policy-binding aiweek --location="$REGION" \
  --member="serviceAccount:$PROJECT_NUMBER@cloudbuild.gserviceaccount.com" --role=roles/artifactregistry.writer
```

### 7. Budget alerts at ₹500 and ₹1,500

Alerts email the billing admins. They don't stop spending.

```bash
BILLING=$(gcloud billing projects describe "$PROJECT_ID" --format='value(billingAccountName)' | sed 's|billingAccounts/||')
gcloud billing budgets create --billing-account="$BILLING" --display-name="aiweek ₹500" \
  --budget-amount=500INR --filter-projects="projects/$PROJECT_ID" --threshold-rule=percent=1.0
gcloud billing budgets create --billing-account="$BILLING" --display-name="aiweek ₹1500" \
  --budget-amount=1500INR --filter-projects="projects/$PROJECT_ID" --threshold-rule=percent=0.5 --threshold-rule=percent=1.0
```

The budget currency must match the billing account's currency. If the account bills in USD, use the USD equivalents.

### 8. Settings per environment

```bash
cp deploy/example.env deploy/staging.env
cp deploy/example.env deploy/prod.env
```

Then fill both in. `NEXT_PUBLIC_SITE_URL` must be the exact origin people will use, with no trailing slash. Every write is checked against it (CSRF), so a wrong value breaks every button.

On the first deploy you don't know the service URL yet. Deploy once, copy the URL into `deploy/<env>.env`, and deploy again. The second deploy builds a fresh image (tag `<sha>-<hash of the public values>`), because `NEXT_PUBLIC_SITE_URL` is compiled into it.

## Deploying

```bash
deploy/deploy.sh staging              # checks + plan only
deploy/deploy.sh staging --confirm    # does it
deploy/deploy.sh prod --confirm       # also asks you to type "prod"
```

Without `--confirm` both scripts change nothing: they run the checks (deploy) or list revisions (rollback) and print what they would do.

The script refuses a dirty working tree, so every image matches a commit. `npm run check:all` must pass.

The new revision first runs under the tag `candidate` with 0% traffic. `smoke.sh` checks it, and only then does it take 100%. If the smoke test fails, the old revision keeps serving. Read the logs, fix the problem, and deploy again.

## Rolling back

```bash
deploy/rollback.sh prod --confirm
deploy/rollback.sh prod aiweek-prod-00007-abc --confirm
```

The first form goes back to the previous revision. The second picks a revision by name.

A rollback changes only the code. It doesn't undo database migrations. See `migrate-prod.md`.

## Limits that matter

- **Instances:** min 1, max 10, concurrency 40, 1 vCPU / 512 MiB, CPU boost, timeout 120 s.
- **Cost:** `MIN_INSTANCES=1` keeps one instance warm, which costs money even when idle. Set it to 0 outside event week.
- **Per-instance state:** rate limits, idempotency keys, the LLM concurrency cap and the board cache all live in memory per instance. With max 10 instances, a player's real login limit is up to 10× the configured one.
- **Server-Sent Events:** Heist streams responses. The 120 s timeout covers the longest stream, which has an 8 s model deadline plus queueing.
