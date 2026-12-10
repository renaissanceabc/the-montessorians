#!/usr/bin/env bash
# Runs the pre-registered schedule, then probes, blinds, judges, and scores.
#
#   BASE=<sha> PROTO=<sha> RUNNER_MODEL=... JUDGE_MODEL=... harness/orchestrate.sh <root dir>
#
# Rounds run one after another. A round is replicate r of both tasks, all
# three conditions, six processes at once, so every condition in a round
# shares the same machine load. The order inside a round comes from a fixed
# seed, written to <root>/schedule.txt before anything runs.
set -euo pipefail
root=$1
here=$(cd "$(dirname "$0")" && pwd)
: "${BASE:?}" "${PROTO:?}" "${RUNNER_MODEL:?}" "${JUDGE_MODEL:?}"
export BASE PROTO RUNNER_MODEL JUDGE_MODEL
export PROXY_SOCK=${PROXY_SOCK:-$root/proxy.sock}
mkdir -p "$root/runs" "$root/packets"

[[ -S $PROXY_SOCK ]] || { node "$here/relay.mjs" out "$PROXY_SOCK" "127.0.0.1:${HTTPS_PROXY##*:}" & sleep 1; }

python3 -c '
import random; random.seed(20261210)
for rep in (1, 2, 3):
    jobs = [(t, c) for t in ("t1", "t2") for c in "ABC"]
    random.shuffle(jobs)
    print(" ".join(f"{t}-{c}-{rep}" for t, c in jobs))
' > "$root/schedule.txt"

while read -r round; do
  for job in $round; do
    IFS=- read -r task cond rep <<< "$job"
    out="$root/runs/$job"
    mkdir -p "$out"
    printf '{"task":"%s","cond":"%s","rep":%s,"model":"%s"}\n' "$task" "$cond" "$rep" "$RUNNER_MODEL" > "$out/meta.json"
    "$here/run.sh" "$task" "$cond" "$rep" "$out" > "$out/harness.log" 2>&1 &
  done
  wait
done < "$root/schedule.txt"

for out in "$root"/runs/*/; do
  out=${out%/}
  node "$here/audit.mjs" "$out" > /dev/null
  case $(basename "$out") in
    t1-*) node "$here/../probes/t1.mjs" "$out/ws" "$(cat "$out/start_sha")" > "$out/probe.json" ;;
    t2-*) "$here/../probes/t2.sh" "$out/ws" "$out/t2"; node "$here/../probes/t2-score.mjs" "$out/t2" "$root/baseline/t2/measure.json" > "$out/probe.json" ;;
  esac
done

node "$here/blind.mjs" "$root/runs" "$root/packets" "$root/key.json"
for packet in "$root"/packets/*/; do "$here/judge.sh" "${packet%/}" || echo "judge failed: $packet" >&2; done
node "$here/score.mjs" "$root/runs" "$root/packets" "$root/key.json" | tee "$root/scorecard.md"
