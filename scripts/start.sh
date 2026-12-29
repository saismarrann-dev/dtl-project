#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
if [[ -f "$root/.venv/bin/python" ]]; then
  python="$root/.venv/bin/python"
else
  python=python3
fi
if [[ ! -f "$root/frontend/dist/index.html" ]]; then
  (cd "$root/frontend" && npm ci && npm run build)
fi
if [[ "${1:-}" == "--demo" ]]; then
  export EPISTEME_DEMO_LOGINS=1
  export EPISTEME_DB="$root/data/demo.sqlite3"
elif [[ $# -ne 0 ]]; then
  echo "Usage: $0 [--demo]" >&2
  exit 2
fi
cd "$root/backend"
set -- app.main:app --host 127.0.0.1 --port "${EPISTEME_PORT:-8000}"
if [[ -f .env ]]; then
  set -- "$@" --env-file .env
fi
exec "$python" -m uvicorn "$@"
