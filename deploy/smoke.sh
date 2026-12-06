#!/usr/bin/env bash
# Read-only smoke test of one deployment URL. Exits non-zero on the first failure.
#   deploy/smoke.sh https://candidate---aiweek-staging-xxxx.a.run.app
set -euo pipefail
BASE="${1:?usage: deploy/smoke.sh <base-url>}"
fail() { echo "SMOKE FAIL: $*" >&2; exit 1; }
code() { curl -s -o /dev/null -w '%{http_code}' --max-time 15 "$BASE$1"; }

[[ "$(code /api/health)" == 200 ]] || fail "/api/health is not 200"
for i in 1 2 3; do [[ "$(code /api/ready)" == 200 ]] && break; [[ $i == 3 ]] && fail "/api/ready is not 200 (Supabase unreachable or slow)"; sleep 2; done
[[ "$(code /)" == 200 ]] || fail "/ is not 200"
[[ "$(code /api/admin/tools)" == 401 ]] || fail "/api/admin/tools must be 401 when signed out"
[[ "$(code /api/boards)" == 401 ]] || fail "/api/boards must be 401 when signed out"
[[ "$(code /dev/awards)" =~ ^(307|404)$ ]] || fail "/dev/awards must not be served"
headers="$(curl -sI --max-time 15 "$BASE/")"
for h in strict-transport-security content-security-policy x-content-type-options x-frame-options referrer-policy permissions-policy; do
  grep -qi "^$h:" <<<"$headers" || fail "missing header $h"
done
grep -qi '^x-powered-by:' <<<"$headers" && fail "x-powered-by is exposed"
# CSRF: a cross-site write is refused before it reaches any handler.
[[ "$(curl -s -o /dev/null -w '%{http_code}' --max-time 15 -X POST -H 'origin: https://evil.example' -H 'content-type: application/json' -d '{}' "$BASE/api/scan")" == 403 ]] \
  || fail "cross-origin POST was not refused"
echo "smoke ok: $BASE"
