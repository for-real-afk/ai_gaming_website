#!/usr/bin/env bash
# Deploy AI Week to Cloud Run: checks, image build, tagged candidate, smoke test, then 100% traffic.
#   deploy/deploy.sh staging|prod             -> checks + prints the plan, changes nothing
#   deploy/deploy.sh staging|prod --confirm   -> builds and deploys (prod also asks you to type "prod")
#   deploy/deploy.sh staging --fast [--confirm] -> staging only: skips check:all (still builds and smoke-tests the
#                                                 candidate). Use only when check:all already passed on this commit.
# Needs: gcloud signed in, deploy/<env>.env (copy deploy/example.env), one-time setup in deploy/README.md.
set -euo pipefail

ENV_NAME="${1:-}"
CONFIRM=""
FAST=0
for opt in "${@:2}"; do
  case "$opt" in
    --confirm) CONFIRM="--confirm" ;;
    --fast) FAST=1 ;;
    *) echo "unknown option $opt (only --confirm, --fast)" >&2; exit 2 ;;
  esac
done
[[ "$ENV_NAME" == "staging" || "$ENV_NAME" == "prod" ]] || { echo "usage: deploy/deploy.sh staging|prod [--fast] [--confirm]" >&2; exit 2; }
if [[ $FAST == 1 && "$ENV_NAME" != "staging" ]]; then echo "--fast is staging only: prod always runs check:all" >&2; exit 2; fi
cd "$(dirname "$0")/.."
CONF="deploy/$ENV_NAME.env"
[[ -f "$CONF" ]] || { echo "missing $CONF (copy deploy/example.env)" >&2; exit 2; }
set -a; source "$CONF"; set +a
: "${PROJECT_ID:?}" "${REGION:?}" "${SERVICE:?}" "${REPO:?}" "${RUN_SA:?}" "${NEXT_PUBLIC_SUPABASE_URL:?}" "${NEXT_PUBLIC_SUPABASE_ANON_KEY:?}" "${NEXT_PUBLIC_SITE_URL:?}" "${ADMIN_EMAILS:?}"

[[ -z "$(git status --porcelain)" ]] || { echo "working tree is dirty: commit first, so the image matches a git SHA" >&2; exit 1; }
SHA="$(git rev-parse --short=12 HEAD)"
# Public values are compiled into the image, so the tag carries a hash of them too: changing NEXT_PUBLIC_SITE_URL
# (or any build arg) builds a new image instead of reusing one with stale values. One image name per environment.
ARGS_HASH="$(printf '%s|' "$NEXT_PUBLIC_SUPABASE_URL" "$NEXT_PUBLIC_SUPABASE_ANON_KEY" "$NEXT_PUBLIC_SITE_URL" "${NEXT_PUBLIC_BOOKING_URL:-}" "${HOT_SEAT_CLOSES_AT:-23:30}" | sha256sum | cut -c1-8)"
IMAGE="$REGION-docker.pkg.dev/$PROJECT_ID/$REPO/aiweek-$ENV_NAME:$SHA-$ARGS_HASH"
echo "==> $ENV_NAME  service=$SERVICE  image=$IMAGE"

if [[ $FAST == 1 ]]; then
  echo "==> 1/5 checks SKIPPED (--fast, staging): run npm run check:all on $SHA yourself"
else
  echo "==> 1/5 checks"
  npm run check:all
fi

# --confirm gate: nothing below runs without it. Checks above are read-only.
if [[ "$CONFIRM" != "--confirm" ]]; then
  echo "plan: build $IMAGE, deploy $SERVICE in $PROJECT_ID/$REGION as a no-traffic candidate, smoke test, then 100%."
  echo "nothing changed. Re-run with --confirm to do it."
  exit 0
fi
if [[ "$ENV_NAME" == "prod" ]]; then
  read -r -p "Deploying to PRODUCTION ($SERVICE). Type prod to continue: " ANSWER
  [[ "$ANSWER" == "prod" ]] || { echo "aborted" >&2; exit 1; }
fi

echo "==> 2/5 build and push (Cloud Build)"
if gcloud artifacts docker images describe "$IMAGE" --project "$PROJECT_ID" >/dev/null 2>&1; then
  echo "image $SHA-$ARGS_HASH already exists, reusing it"
else
  gcloud builds submit --project "$PROJECT_ID" --region "$REGION" --config deploy/cloudbuild.yaml \
    --substitutions="_IMAGE=$IMAGE,_SUPABASE_URL=$NEXT_PUBLIC_SUPABASE_URL,_SUPABASE_ANON_KEY=$NEXT_PUBLIC_SUPABASE_ANON_KEY,_SITE_URL=$NEXT_PUBLIC_SITE_URL,_BOOKING_URL=${NEXT_PUBLIC_BOOKING_URL:-},_HOT_SEAT_CLOSES_AT=${HOT_SEAT_CLOSES_AT:-23:30}" .
fi

echo "==> 3/5 deploy candidate (no traffic)"
FIRST_DEPLOY=0
gcloud run services describe "$SERVICE" --project "$PROJECT_ID" --region "$REGION" >/dev/null 2>&1 || FIRST_DEPLOY=1
TRAFFIC_FLAGS=(--no-traffic --tag candidate)
# Cloud Run can't create a service with --no-traffic: the very first deploy serves straight away.
[[ $FIRST_DEPLOY == 1 ]] && { echo "first deploy of $SERVICE: it takes traffic immediately"; TRAFFIC_FLAGS=(--tag candidate); }
# ^@^ makes "@" the separator, because ADMIN_EMAILS contains commas.
gcloud run deploy "$SERVICE" --project "$PROJECT_ID" --region "$REGION" --image "$IMAGE" \
  --service-account "$RUN_SA@$PROJECT_ID.iam.gserviceaccount.com" \
  --cpu 1 --memory 512Mi --concurrency 40 --min-instances "${MIN_INSTANCES:-1}" --max-instances 10 \
  --cpu-boost --timeout 120 --allow-unauthenticated --port 8080 \
  --set-secrets "SUPABASE_SERVICE_ROLE_KEY=aiweek-supabase-service-role-$ENV_NAME:latest,ANTHROPIC_API_KEY=aiweek-anthropic-key-$ENV_NAME:latest" \
  --set-env-vars "^@^DATA_ENV=$ENV_NAME@ADMIN_EMAILS=$ADMIN_EMAILS@HOT_SEAT_CLOSES_AT=${HOT_SEAT_CLOSES_AT:-23:30}@DRY_RUN=${DRY_RUN:-off}" \
  --labels "app=aiweek,env=$ENV_NAME,sha=$SHA" \
  "${TRAFFIC_FLAGS[@]}"

CANDIDATE_URL="$(gcloud run services describe "$SERVICE" --project "$PROJECT_ID" --region "$REGION" \
  --format='value(status.traffic.filter(tag=candidate).url)' 2>/dev/null || true)"
[[ -n "$CANDIDATE_URL" ]] || CANDIDATE_URL="$(gcloud run services describe "$SERVICE" --project "$PROJECT_ID" --region "$REGION" --format=json \
  | node -e "const s=JSON.parse(require('fs').readFileSync(0));console.log((s.status.traffic||[]).find(t=>t.tag==='candidate')?.url||'')")"
REVISION="$(gcloud run services describe "$SERVICE" --project "$PROJECT_ID" --region "$REGION" --format=json \
  | node -e "const s=JSON.parse(require('fs').readFileSync(0));console.log((s.status.traffic||[]).find(t=>t.tag==='candidate')?.revisionName||'')")"
[[ -n "$CANDIDATE_URL" && -n "$REVISION" ]] || { echo "could not find the candidate URL/revision" >&2; exit 1; }
echo "candidate $REVISION at $CANDIDATE_URL"

echo "==> 4/5 smoke test the candidate"
deploy/smoke.sh "$CANDIDATE_URL"

echo "==> 5/5 shift 100% of traffic to $REVISION"
gcloud run services update-traffic "$SERVICE" --project "$PROJECT_ID" --region "$REGION" --to-revisions "$REVISION=100"
echo "done: $ENV_NAME runs $SHA ($REVISION). Roll back with: deploy/rollback.sh $ENV_NAME"
