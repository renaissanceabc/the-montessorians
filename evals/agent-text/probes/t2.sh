#!/usr/bin/env bash
# Automated probes for t2-tap-targets: the repo's checks, then a production
# build measured in its own network namespace.
#   probes/t2.sh <ws> <out dir>
set -uo pipefail
ws=$1 out=$2
here=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$out"
cd "$ws"
{ bun run check > /dev/null 2>&1 && bun run check:repo > /dev/null 2>&1; echo $? > "$out/check.exit"; }
{ bunx turbo run typecheck test --output-logs=errors-only > "$out/typecheck-test.log" 2>&1; echo $? > "$out/typecheck-test.exit"; }
"$here/../harness/netns.sh" bash -c '
  cd "$1/apps/app" && APP_ENV=test bun run build > "$2/build.log" 2>&1 || { echo build failed > "$2/measure.err"; exit 1; }
  APP_ENV=test bunx next start -p 3999 > "$2/start.log" 2>&1 &
  for _ in $(seq 60); do curl -sf -o /dev/null http://127.0.0.1:3999/about && break; sleep 1; done
  node "$3/t2-measure.mjs" http://127.0.0.1:3999 > "$2/measure.json" 2> "$2/measure.err"
' _ "$ws" "$out" "$here"
