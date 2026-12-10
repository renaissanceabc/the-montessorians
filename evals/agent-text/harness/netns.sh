#!/usr/bin/env bash
# Runs a command in fresh network, pid, and mount namespaces: its own port 3010
# and loopback, internet through the session proxy via a unix-socket relay, and
# every process it started killed when it exits.
#
#   PROXY_SOCK=/path/proxy.sock harness/netns.sh <command...>
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
: "${PROXY_SOCK:?run: node harness/relay.mjs out \$PROXY_SOCK 127.0.0.1:<proxy port> &}"
exec unshare -n -p -f -m --mount-proc bash -c '
  python3 "$1/lo_up.py"
  node "$1/relay.mjs" in "$2" "$3" &
  sleep 0.3
  shift 3
  "$@"
' _ "$here" "${HTTPS_PROXY##*:}" "$PROXY_SOCK" "$@"
