#!/usr/bin/env bash
# Vercel's Ignored Build Step: only exit 0 when a preview can be skipped.
set -uo pipefail
export GIT_NO_REPLACE_OBJECTS=1 GIT_TERMINAL_PROMPT=0

build() {
  echo "Building: $1"
  exit 1
}

branch="${VERCEL_GIT_COMMIT_REF:-}"
[[ "$branch" != main && "${VERCEL_ENV:-}" == preview ]] || build "not a preview branch"
[[ "${VERCEL_TARGET_ENV-preview}" == preview ]] || build "custom deployment target"
[[ -n "$branch" ]] && git check-ref-format "refs/heads/$branch" || build "unknown branch"

head="${VERCEL_GIT_COMMIT_SHA:-}"
base="${VERCEL_GIT_PREVIOUS_SHA:-}"
[[ "$head" =~ ^[0-9a-f]{40}$ && "$base" =~ ^[0-9a-f]{40}$ ]] || build "missing or invalid deployment SHA"
[[ "$base" != "$head" ]] || build "redeploy"

cd "${0%/*}/../../.." || build "repo root not found"
checked_out="$(git rev-parse --verify HEAD)" || build "cannot resolve HEAD"
[[ "$head" == "$checked_out" ]] || build "checkout differs from deployment"
previous="$(git rev-parse --verify "${base}^{commit}")" || build "previous deployment unavailable"
[[ "$base" == "$previous" ]] || build "invalid previous commit"
git merge-base --is-ancestor "$base" "$head" || build "cannot verify deployment ancestry"
merges="$(git rev-list --merges --max-count=1 "$base..$head")" || build "cannot verify history"
[[ -z "$merges" ]] || build "merged history"

# Compare both complete trees. Emit both sides of moves and retain arbitrary
# filenames. pipefail prevents a partial or failed diff from authorizing a skip.
irrelevant_only() {
  local path="" seen=no
  while IFS= read -r -d '' path; do
    [[ "$path" == README.md || "$path" == CONTRIBUTING.md ||
       "$path" =~ ^docs/[a-zA-Z0-9_-]+\.md$ ||
       "$path" =~ ^\.github/workflows/[a-zA-Z0-9_-]+\.yml$ ]] || return 1
    seen=yes
  done
  [[ "$seen" == yes && -z "$path" ]]
}

git diff --no-relative --no-ext-diff --no-renames --ignore-submodules=none --name-only -z "$base" "$head" -- |
  irrelevant_only || build "possible build inputs changed or diff unavailable"

# Record dates come from Git history, even when a revert restores the YAML.
records="$(git rev-list --max-count=1 "$base..$head" -- data/)" || build "cannot verify record history"
[[ -z "$records" ]] || build "record history changed"

echo "Skipping: only documentation or workflows changed since ${base:0:7}"
exit 0
