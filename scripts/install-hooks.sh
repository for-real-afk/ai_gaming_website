#!/bin/sh
# Installs the versioned git hooks (scripts/hooks/*) into this clone. Git does not version .git/hooks, so run this
# once per clone: sh scripts/install-hooks.sh
set -eu
root=$(git rev-parse --show-toplevel)
hooks=$(git rev-parse --git-path hooks)
mkdir -p "$hooks"
for f in "$root"/scripts/hooks/*; do
  cp "$f" "$hooks/$(basename "$f")"
  chmod +x "$hooks/$(basename "$f")"
  echo "installed $(basename "$f") -> $hooks/"
done
