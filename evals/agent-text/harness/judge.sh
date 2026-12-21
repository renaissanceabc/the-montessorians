#!/usr/bin/env bash
# Grades one blinded packet with the judge model, as a fresh tool-less process.
#   JUDGE_MODEL=<model> harness/judge.sh <packet dir>   -> <packet dir>/judge.json
set -euo pipefail
packet=$1
here=$(cd "$(dirname "$0")" && pwd)
: "${JUDGE_MODEL:?}" "${ANTHROPIC_BASE_URL:?}" "${ANTHROPIC_AUTH_TOKEN:?}"
cfg=$(mktemp -d)
prompt=$(printf '%s\n\n# Packet (task %s)\n\n## Task given to the author\n\n%s\n\n## Diff\n\n```diff\n%s\n```\n\n## Probe results\n\n```json\n%s\n```\n' \
  "$(cat "$here/judge.md")" "$(cat "$packet/task-id")" "$(cat "$packet/task.md")" "$(head -c 150000 "$packet/diff.patch")" "$(cat "$packet/probe.json")")
cd "$cfg"
env -i PATH="$PATH" HOME="$HOME" HTTPS_PROXY="$HTTPS_PROXY" SSL_CERT_FILE="${SSL_CERT_FILE:-}" NODE_EXTRA_CA_CERTS="${NODE_EXTRA_CA_CERTS:-}" \
  ANTHROPIC_BASE_URL="$ANTHROPIC_BASE_URL" ANTHROPIC_AUTH_TOKEN="$ANTHROPIC_AUTH_TOKEN" CLAUDE_CONFIG_DIR="$cfg" \
  claude -p "$prompt" --model "$JUDGE_MODEL" --output-format json --max-turns 1 --tools "" > "$packet/judge.raw.json"
node -e '
  const raw = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).result;
  const json = raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1);
  require("fs").writeFileSync(process.argv[2], JSON.stringify(JSON.parse(json), null, 2) + "\n");
' "$packet/judge.raw.json" "$packet/judge.json"
rm -rf "$cfg"
