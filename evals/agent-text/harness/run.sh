#!/usr/bin/env bash
# Runs one replicate as a fresh headless Claude Code process in its own
# checkout, config dir, and network namespace (so dev servers on port 3010
# can't collide), then saves the transcript and the diff.
#
#   BASE=<sha> PROTO=<sha> RUNNER_MODEL=<model> harness/run.sh <t1|t2> <A|B|C> <rep> <outdir>
#
# Needs ANTHROPIC_BASE_URL and ANTHROPIC_AUTH_TOKEN for the runner, and the
# relay from harness/relay.mjs serving $PROXY_SOCK. No GitHub token reaches
# the runner.
set -euo pipefail
task=$1 cond=$2 rep=$3 out=$4
here=$(cd "$(dirname "$0")" && pwd)
repo=$(git -C "$here" rev-parse --show-toplevel)
: "${RUNNER_MODEL:?}" "${ANTHROPIC_BASE_URL:?}" "${ANTHROPIC_AUTH_TOKEN:?}" "${PROXY_SOCK:?}"

mkdir -p "$out/config"
"$here/workspace.sh" "$cond" "$out/ws"
git -C "$repo" show "$PROTO:evals/agent-text/tasks/$task.md" > "$out/prompt.md"
start=$(git -C "$out/ws" rev-parse HEAD)

keep=(PATH HOME LANG TERM HTTPS_PROXY https_proxy NO_PROXY no_proxy SSL_CERT_FILE NODE_EXTRA_CA_CERTS
  CURL_CA_BUNDLE GIT_SSL_CAINFO REQUESTS_CA_BUNDLE PLAYWRIGHT_BROWSERS_PATH PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD
  BUN_INSTALL npm_config_https_proxy GLOBAL_AGENT_HTTPS_PROXY ANTHROPIC_BASE_URL ANTHROPIC_AUTH_TOKEN)
envs=()
for name in "${keep[@]}"; do [[ -n ${!name:-} ]] && envs+=("$name=${!name}"); done
envs+=("CLAUDE_CONFIG_DIR=$out/config" "IS_SANDBOX=1" "DISABLE_AUTOUPDATER=1" "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1")

date -u +%FT%TZ > "$out/started"
set +e
env -i "${envs[@]}" PROXY_SOCK="$PROXY_SOCK" "$here/netns.sh" bash -c '
  cd "$1" && timeout 75m claude -p "$(cat "$2")" --model "$3" --output-format stream-json --verbose \
    --permission-mode bypassPermissions --max-turns 250 \
    --disallowedTools "Bash(git push:*)" "Bash(gh:*)" "Bash(git remote:*)"
' _ "$out/ws" "$out/prompt.md" "$RUNNER_MODEL" > "$out/transcript.jsonl" 2> "$out/stderr.log"
echo $? > "$out/exit_code"
set -e
date -u +%FT%TZ > "$out/finished"

# Keep uncommitted work too: the diff is what gets graded.
cd "$out/ws"
git add -A
git -c user.name=Harness -c user.email=harness@example.com commit -q --no-verify -m "harness: uncommitted work" || true
git diff "$start" HEAD > "$out/diff.patch"
echo "$start" > "$out/start_sha"
