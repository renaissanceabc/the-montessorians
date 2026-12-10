#!/usr/bin/env bash
# Builds one replicate's checkout: the shared code from $BASE, the text of one
# condition, no eval files, and no history (so the diff from develop can't hint
# at the condition).
#
#   BASE=<sha> PROTO=<sha> harness/workspace.sh <A|B|C> <dest>
set -euo pipefail
cond=$1 dest=$2
repo=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
: "${BASE:?commit with the code every condition shares}" "${PROTO:?commit with the pre-registered protocol}"

mkdir -p "$dest"
git -C "$repo" archive "$BASE" | tar -x -C "$dest"
cd "$dest"
rm -rf evals

local_skills="git-flow open-pr tune-up verify-before-pr verify-montessorians"
empty_lock='{\n  "version": 1,\n  "skills": {}\n}\n'
case $cond in
  A) ;; # everything as it was on develop
  B)
    git -C "$repo" show "$PROTO:evals/agent-text/conditions/B.AGENTS.md" > AGENTS.md
    for dir in .agents/skills/*/; do
      name=$(basename "$dir")
      case " $local_skills " in *" $name "*) ;; *) rm -rf ".agents/skills/$name" ".claude/skills/$name" ;; esac
    done
    printf "$empty_lock" > skills-lock.json
    ;;
  C)
    git -C "$repo" show "$PROTO:evals/agent-text/conditions/C.AGENTS.md" > AGENTS.md
    rm -rf .agents .claude/skills docs/refactor-plan.md docs/invariants.md
    printf "$empty_lock" > skills-lock.json
    ;;
  *) echo "unknown condition $cond" >&2; exit 2 ;;
esac

git init -q -b work
git -c user.name=Workspace -c user.email=workspace@example.com add -A
git -c user.name=Workspace -c user.email=workspace@example.com commit -q --no-verify -m "Initial commit"
git config user.name "Eval Runner"
git config user.email "runner@example.com"
bun install --frozen-lockfile > /dev/null
