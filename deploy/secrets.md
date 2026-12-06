# Secrets and configuration

Two values are secret. They live only in GCP Secret Manager and reach the container as environment variables at runtime. They are never in the image, the repo, a build arg, or chat.

| Secret Manager name | Env var in the container | What it unlocks | Rotate by |
|---|---|---|---|
| `aiweek-supabase-service-role-<env>` | `SUPABASE_SERVICE_ROLE_KEY` | Full database access, bypassing RLS | Supabase → Project Settings → API keys → roll the secret key, then add a new secret version |
| `aiweek-anthropic-key-<env>` | `ANTHROPIC_API_KEY` | Claude calls, billed to the account | Anthropic Console → API keys → create a new key, add a new version, then revoke the old key |

`<env>` is `staging` or `prod`. Each environment has its own keys, so a staging leak never touches prod.

`PUBLIC_ID_SECRET` is optional. Without it, the opaque player IDs on public boards are keyed by the service-role key. To use a separate key, add a third secret `aiweek-public-id-secret-<env>` and map it in `deploy/deploy.sh`.

## Who can read them

- The runtime service account `aiweek-run@<project>.iam.gserviceaccount.com` gets only `roles/secretmanager.secretAccessor`, granted on these secrets (see `deploy/README.md`).
- People: project owners only. Nobody else needs to see a secret value.

## Adding or rotating a value

Type the value at the prompt, so it never lands in shell history or a file:

```bash
read -rs VALUE && printf '%s' "$VALUE" | gcloud secrets versions add aiweek-anthropic-key-prod --data-file=- && unset VALUE
```

Running instances keep the version they started with. `deploy/deploy.sh` maps `:latest`, so the next deploy picks up the new value. To pick it up without a code change, redeploy the same SHA.

## Not secret (plain env vars on the service)

These are set by `deploy/deploy.sh`:

- `DATA_ENV`
- `ADMIN_EMAILS`
- `HOT_SEAT_CLOSES_AT`
- `DRY_RUN`
- `SCAN_RATE_PER_MIN`
- `LLM_CONCURRENCY`

## Public (build time)

The `NEXT_PUBLIC_*` values are compiled into the browser bundle when the image is built. They are passed as `docker build --build-arg` from `deploy/<env>.env`:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `NEXT_PUBLIC_SITE_URL`
- `NEXT_PUBLIC_BOOKING_URL`
- `NEXT_PUBLIC_DATA_SOURCE`

The anon key is designed to be public, because RLS guards every table. Even so, `deploy/*.env` is git-ignored, and `.env.example` documents every name.

Never give a secret a `NEXT_PUBLIC_` prefix. `npm run check:no-leaks` scans `.next/static` for key prefixes and for the values in your `.env*` files, and fails if it finds one.
