#!/usr/bin/env bash
set -eu
unset CDPATH
cd -- "$(dirname "$0")"
exec python3 -I control.py "${1:-}"
