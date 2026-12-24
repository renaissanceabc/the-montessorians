#!/usr/bin/env bash
# Launch, check, and stop one verification instance of The Montessorians site.
#
#   control.sh launch   # dev server on $VERIFY_PORT (default 3010), waits until a page renders
#   control.sh doctor   # read-only: is the instance ours, current, and serving content?
#   control.sh stop     # stops only the process launch started; evidence stays
#
# Run from anywhere inside the repo. Evidence goes to .verify/<run>/, which git ignores.
set -uo pipefail

ROOT="$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
PORT="${VERIFY_PORT:-3010}"
BASE="http://localhost:${PORT}"
STATE="${TMPDIR:-/tmp}/verify-montessorians-${PORT}"
PIDFILE="${STATE}.pid"
LOG="${STATE}.log"

fail() { echo "✖ $1" >&2; exit 1; }
ok() { echo "✓ $1"; }

# lsof can't see listeners in some containers, so ask the port itself.
port_busy() { curl -s -o /dev/null --max-time 2 "$BASE/"; }

# Fetch a page in full before searching it: `curl | grep -q` stops reading early, and
# with pipefail curl's broken pipe would count as a failure.
page_has() {
  local body
  body="$(curl -sf --max-time 20 "$BASE$1")" || return 1
  [[ "$body" == *"$2"* ]]
}

launch() {
  ! port_busy || fail "port $PORT is already in use. Drive that instance only if doctor says it is ours, or set VERIFY_PORT."
  cd "$ROOT/apps/app" || fail "apps/app not found"
  [[ -d node_modules ]] || (cd "$ROOT" && bun install --frozen-lockfile) || fail "bun install failed"
  # Same steps as `bun run dev:port`, with the port from VERIFY_PORT. setsid gives the
  # server its own process group, so stop can end next dev and its workers together.
  setsid bash -c "node scripts/generate-content.mjs && exec bunx next dev -p $PORT --turbopack" >"$LOG" 2>&1 &
  echo $! >"$PIDFILE"
  for _ in $(seq 1 90); do
    # Ready means a real page renders, not just that the port answers.
    if page_has /maria-montessori "Maria Montessori"; then
      ok "ready at $BASE (pid $(cat "$PIDFILE"), log $LOG)"
      return 0
    fi
    kill -0 "$(cat "$PIDFILE")" 2>/dev/null || { tail -20 "$LOG"; fail "the server exited during startup"; }
    sleep 2
  done
  tail -20 "$LOG"
  fail "not ready after 180s"
}

doctor() {
  [[ -f "$PIDFILE" ]] || fail "no instance launched on port $PORT by this skill (no $PIDFILE)"
  local pid
  pid="$(cat "$PIDFILE")"
  kill -0 "$pid" 2>/dev/null || fail "pid $pid from $PIDFILE is not running"
  # next dev logs its URL only once it holds the port; a second server logs EADDRINUSE.
  grep -q "EADDRINUSE" "$LOG" && fail "this run's server could not bind $PORT; another process owns it"
  grep -q "localhost:$PORT" "$LOG" || fail "this run's server never reported listening on $PORT"
  ok "port $PORT is served by this run's server (pid group $pid)"
  # Launch regenerates content from data/ (it skips rewriting identical output), so data
  # edited after launch is not on the site until the next launch.
  grep -q "Generated" "$LOG" || fail "content generation did not run at launch"
  local newer
  newer="$(find "$ROOT/data" "$ROOT/images" -newer "$PIDFILE" -type f | head -1)"
  [[ -z "$newer" ]] || fail "data changed after launch ($newer); stop and launch again"
  ok "content was generated at launch, and data/ hasn't changed since"
  page_has /maria-montessori "Maria Montessori" || fail "/maria-montessori did not render"
  ok "/maria-montessori renders"
  page_has /api/reconcile '"name"' || fail "/api/reconcile did not return its service manifest"
  ok "/api/reconcile answers"
  echo "  checkout: $(git -C "$ROOT" rev-parse --short HEAD) on $(git -C "$ROOT" branch --show-current)"
}

stop() {
  [[ -f "$PIDFILE" ]] || { echo "nothing to stop on port $PORT"; return 0; }
  local pid
  pid="$(cat "$PIDFILE")"
  # Kill the process group launch created, never by process name.
  kill -- "-$pid" 2>/dev/null || kill "$pid" 2>/dev/null
  for _ in $(seq 1 10); do port_busy || break; sleep 1; done
  rm -f "$PIDFILE"
  ok "stopped pid group $pid; evidence in .verify/ is kept"
}

case "${1:-}" in
  launch) launch ;;
  doctor) doctor ;;
  stop) stop ;;
  *) echo "usage: control.sh launch|doctor|stop" >&2; exit 2 ;;
esac
