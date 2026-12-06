#!/usr/bin/env bash
# Send 100% of traffic back to an earlier revision. No rebuild, takes seconds.
#   deploy/rollback.sh staging|prod [revision]            -> prints the plan with placeholders; no gcloud, changes nothing
#   deploy/rollback.sh staging|prod [revision] --confirm  -> looks up revisions with gcloud and shifts traffic
# Without a revision: the newest ready revision older than the one serving now.
set -euo pipefail
CONFIRM=0
ARGS=()
for a in "$@"; do [[ "$a" == "--confirm" ]] && CONFIRM=1 || ARGS+=("$a"); done
set -- "${ARGS[@]+"${ARGS[@]}"}"
ENV_NAME="${1:-}"
[[ "$ENV_NAME" == "staging" || "$ENV_NAME" == "prod" ]] || { echo "usage: deploy/rollback.sh staging|prod [revision] [--confirm]" >&2; exit 2; }
cd "$(dirname "$0")/.."

# Dry run: no gcloud call, no env file needed. Values from deploy/<env>.env are shown when it exists.
if [[ $CONFIRM == 0 ]]; then
  SERVICE="<SERVICE from deploy/$ENV_NAME.env>"; PROJECT_ID="<PROJECT_ID>"; REGION="<REGION>"
  if [[ -f "deploy/$ENV_NAME.env" ]]; then set -a; source "deploy/$ENV_NAME.env"; set +a; fi
  TARGET="${2:-<the newest ready revision older than the one serving now>}"
  echo "plan ($ENV_NAME rollback, dry run: gcloud not called, nothing changed):"
  echo "  1. list the 6 newest revisions of $SERVICE in $PROJECT_ID/$REGION"
  echo "  2. pick the target: $TARGET"
  echo "  3. gcloud run services update-traffic $SERVICE --project $PROJECT_ID --region $REGION --to-revisions <target>=100"
  echo "  4. deploy/smoke.sh <service URL>"
  echo "  The database is not rolled back (see deploy/migrate-prod.md)."
  echo "Re-run with --confirm to do it."
  exit 0
fi

[[ -f "deploy/$ENV_NAME.env" ]] || { echo "missing deploy/$ENV_NAME.env (copy deploy/example.env)" >&2; exit 2; }
set -a; source "deploy/$ENV_NAME.env"; set +a
G=(--project "$PROJECT_ID" --region "$REGION")

echo "revisions (newest first):"
gcloud run revisions list --service "$SERVICE" "${G[@]}" --format='table(metadata.name,metadata.labels.sha,status.conditions[0].status,metadata.creationTimestamp)' --limit 6

TARGET="${2:-}"
if [[ -z "$TARGET" ]]; then
  CURRENT="$(gcloud run services describe "$SERVICE" "${G[@]}" --format=json \
    | node -e "const s=JSON.parse(require('fs').readFileSync(0));const t=(s.status.traffic||[]).filter(x=>x.percent>0).sort((a,b)=>b.percent-a.percent)[0];console.log(t?.revisionName||'')")"
  TARGET="$(gcloud run revisions list --service "$SERVICE" "${G[@]}" --format='value(metadata.name)' --sort-by='~metadata.creationTimestamp' \
    | awk -v cur="$CURRENT" 'found {print; exit} $0 == cur {found=1}')"
  [[ -n "$TARGET" ]] || { echo "no older revision than $CURRENT" >&2; exit 1; }
  echo "serving now: $CURRENT"
fi

echo "rolling $SERVICE back to $TARGET"
gcloud run services update-traffic "$SERVICE" "${G[@]}" --to-revisions "$TARGET=100"
URL="$(gcloud run services describe "$SERVICE" "${G[@]}" --format='value(status.url)')"
deploy/smoke.sh "$URL"
