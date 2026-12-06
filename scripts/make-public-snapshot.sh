#!/usr/bin/env bash
# New commit on top of public-main whose tree is the current main tree minus the excluded paths. No history from main
# (git commit-tree with public-main as the only parent). Scans the result and refuses to move public-main on a
# blocking hit. Never pushes: it prints the push command.
# Usage: bash scripts/make-public-snapshot.sh [source-ref, default main]
set -euo pipefail
SRC=${1:-main}
PUB=public-main
cd "$(git rev-parse --show-toplevel)"

old=$(git rev-parse -q --verify "refs/heads/$PUB") || { echo "No $PUB branch: create the first snapshot as an orphan commit." >&2; exit 1; }
email=$(git config user.email || true)
if [ "$(git config user.name || true)" != "for-real-afk" ] || [[ ! "$email" =~ @users\.noreply\.github\.com$ ]]; then
  echo "Set the repo-local identity first: git config user.name for-real-afk; git config user.email <id+for-real-afk@users.noreply.github.com>" >&2
  exit 1
fi

# Build the snapshot tree in a throwaway index: main's tree minus every path that must never be published.
index=$(mktemp)
trap 'rm -f "$index"' EXIT
export GIT_INDEX_FILE=$index
git read-tree "$SRC"
git rm -r --cached -q --ignore-unmatch -- review _design-ref private
git ls-files -z | tr '\0' '\n' | grep -E '(^|/)\.env|^deploy/[^/]*\.env$|\.csv$|\.(pem|p12|har)$' \
  | grep -vxE '\.env\.example|deploy/example\.env|docs/hot-seat-questions-template\.csv|public/templates/hot-seat-questions-template\.csv' \
  | while IFS= read -r f; do git rm --cached -q -- "$f"; done || true
tree=$(git write-tree)
unset GIT_INDEX_FILE

if [ "$tree" = "$(git rev-parse "$old^{tree}")" ]; then
  echo "Nothing to publish: $PUB already has this tree."
  exit 0
fi

# Scrubs and secrets: refuse on any blocking hit (Windows user paths, private patterns, keys, forbidden paths).
node scripts/scan-secrets.mjs "$tree" | grep -E '^(BLOCK|scan )' || true
node scripts/scan-secrets.mjs "$tree" >/dev/null || { echo "Secret scan failed: $PUB not moved. Fix main and run again." >&2; exit 1; }

new=$(git commit-tree "$tree" -p "$old" -m "Public snapshot $(date -u +%Y-%m-%d)")
git update-ref "refs/heads/$PUB" "$new" "$old"
git log -1 --format="$PUB is now %h \"%s\" by %an <%ae> (parent %p)" "$new"
echo "Files: $(git ls-tree -r --name-only "$new" | wc -l)"
echo
echo "Not pushed. When you're ready, run:"
echo "  git push origin $PUB:main"
