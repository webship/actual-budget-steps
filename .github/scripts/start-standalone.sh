#!/usr/bin/env bash
# The standalone way, without containers: the budgeting app's sync server on the host with Node.js, behind the pack's
# small front (site/server.js), with the server password set and the sample budget made (site/seed.js). It listens
# on 127.0.0.1 only; its data stays in site/data.
#
#   .github/scripts/start-standalone.sh          start (or start again)
#   .github/scripts/start-standalone.sh stop     stop it
#
# Settings (environment):
#   APP_PORT        the app's port (18095); the sync server itself takes the next one (18096)
#   PASSWORD        the server password (dD.123123ddd); passed to the seed in a file only the owner reads
#   GITHUB_ENV      on GitHub Actions: LAUNCH_URL is written there for the next steps
#
# Then: LAUNCH_URL=http://127.0.0.1:18095 npx cucumber-js
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
APP_PORT="${APP_PORT:-18095}"
PASSWORD="${PASSWORD:-dD.123123ddd}"
PID_FILE="$REPO_DIR/site/.server.pid"

stop() {
  if [ -f "$PID_FILE" ]; then
    kill "$(cat "$PID_FILE")" 2>/dev/null || true
    rm -f "$PID_FILE"
  fi
}

if [ "${1:-}" = "stop" ]; then
  stop
  echo "Stopped the budget app."
  exit 0
fi

stop
cd "$REPO_DIR/site"
if [ ! -d node_modules/@actual-app/sync-server ]; then
  npm install --omit=dev --no-audit --no-fund >/dev/null
fi

HOST=127.0.0.1 PORT="$APP_PORT" SERVER_PORT="$((APP_PORT + 1))" ACTUAL_DATA_DIR="$REPO_DIR/site/data" \
  nohup node "$REPO_DIR/site/server.js" > "$REPO_DIR/site/.server.log" 2>&1 </dev/null &
echo $! > "$PID_FILE"

for i in $(seq 1 60); do
  if curl -fs "http://127.0.0.1:${APP_PORT}/health" >/dev/null 2>&1; then
    break
  fi
  [ "$i" = 60 ] && { echo "The budget app did not answer." >&2; cat "$REPO_DIR/site/.server.log" >&2; exit 1; }
  sleep 1
done

( umask 077; printf '%s' "$PASSWORD" > "$REPO_DIR/site/.password" )
trap 'rm -f "$REPO_DIR/site/.password"' EXIT
SERVER_URL="http://127.0.0.1:${APP_PORT}" PASSWORD_FILE="$REPO_DIR/site/.password" node "$REPO_DIR/site/seed.js"

if [ -n "${GITHUB_ENV:-}" ]; then
  echo "LAUNCH_URL=http://127.0.0.1:${APP_PORT}" >> "$GITHUB_ENV"
fi
echo "The budget app at http://127.0.0.1:${APP_PORT} ($(curl -fs "http://127.0.0.1:${APP_PORT}/health" | tr -d '\n'))"
