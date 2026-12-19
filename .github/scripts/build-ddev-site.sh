#!/usr/bin/env bash
# Builds the test site of the pack in a DDEV project: the budgeting app's sync server (@actual-app/sync-server, from
# npm) behind the pack's small front (site/server.js), run by the web container, with the server password set and
# the made-up sample budget "Household Sample" (site/seed.js). The test suite's default site.
#
# Settings (environment):
#   PROJECT_NAME   the DDEV project (actualbudgetsteps): the site is https://<PROJECT_NAME>.ddev.site
#   SITE_DIR       the project's folder (../actual-budget-site beside this repository)
#   MEMORY_LIMIT   the web container's memory cap (1g)
#   PASSWORD       the server password (the workspace's shared one, dD.123123ddd); it reaches the container in a file
#                  only the owner can read, removed after the seed
#   COUNTS_ONLY    1: build nothing; print the budget files of the server and the size of the sample budget, one per
#                  line (a run leaves them as they were)
#   GITHUB_ENV     on GitHub Actions: LAUNCH_URL is written there for the next steps
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PROJECT_NAME="${PROJECT_NAME:-actualbudgetsteps}"
SITE_DIR="${SITE_DIR:-$REPO_DIR/../actual-budget-site}"
MEMORY_LIMIT="${MEMORY_LIMIT:-1g}"
PASSWORD="${PASSWORD:-dD.123123ddd}"
SITE_URL="https://${PROJECT_NAME}.ddev.site"

mkdir -p "$SITE_DIR"
SITE_DIR="$(cd "$SITE_DIR" && pwd)"

# The password goes to the container in a file only the owner reads; site/seed.js reads it, and it is removed after.
with_password() {
  ( umask 077; printf '%s' "$PASSWORD" > "$SITE_DIR/site/.password" )
  trap 'rm -f "$SITE_DIR/site/.password"' RETURN
  (cd "$SITE_DIR" && ddev exec -d /var/www/html/site "SERVER_URL=http://127.0.0.1:5006 PASSWORD_FILE=/var/www/html/site/.password node seed.js $*" </dev/null)
}

if [ "${COUNTS_ONLY:-}" = "1" ]; then
  with_password --counts
  exit 0
fi

cd "$SITE_DIR"
if command -v ddev >/dev/null; then
  EXISTING="$(ddev describe "$PROJECT_NAME" -j </dev/null 2>/dev/null | python3 -c "import json,sys; print(json.load(sys.stdin)['raw']['approot'])" || true)"
  if [ -n "$EXISTING" ] && [ "$EXISTING" != "$SITE_DIR" ]; then
    echo "A DDEV project named $PROJECT_NAME already lives at $EXISTING. Choose another PROJECT_NAME, or delete that project first." >&2
    exit 1
  fi
fi

# A generic project with no database: the web container runs no web server of its own; the router sends ports 80
# and 443 of the project's address to the front on port 5006.
ddev config --project-type=generic --webserver-type=generic --docroot="" --project-name="$PROJECT_NAME" \
  --nodejs-version=24 --omit-containers=db </dev/null

mkdir -p "$SITE_DIR/site"
cp "$REPO_DIR/site/server.js" "$REPO_DIR/site/seed.js" "$REPO_DIR/site/package.json" "$SITE_DIR/site/"

cat > .ddev/config.actual-budget.yaml <<YAMLEOF
# The budget app in this project: the web container installs the sync server from npm the first time, then runs
# the pack's front (site/server.js, port 5006) as a daemon; the server keeps its data in site/data.
web_extra_exposed_ports:
  - name: budget-app
    container_port: 5006
    http_port: 80
    https_port: 443
web_extra_daemons:
  - name: budget-app
    command: "bash -c 'cd /var/www/html/site && (test -d node_modules/@actual-app/sync-server || npm install --omit=dev --no-audit --no-fund) && exec node server.js'"
    directory: /var/www/html/site
web_environment:
  - PORT=5006
  - SERVER_PORT=5007
  - ACTUAL_DATA_DIR=/var/www/html/site/data
YAMLEOF

# A memory cap, so a build on a shared machine never takes more than its share.
cat > .ddev/docker-compose.memory.yaml <<YAMLEOF
services:
  web:
    mem_limit: ${MEMORY_LIMIT}
YAMLEOF

ddev start -y </dev/null

# Wait for the server (the first start installs it from npm).
for i in $(seq 1 150); do
  if curl -fsk "$SITE_URL/health" >/dev/null 2>&1; then
    break
  fi
  [ "$i" = 150 ] && { echo "The budget app did not answer at $SITE_URL." >&2; ddev logs -s web </dev/null | tail -40 >&2; exit 1; }
  sleep 2
done

# The server password and the sample budget (made once).
with_password

if [ -n "${GITHUB_ENV:-}" ]; then
  echo "LAUNCH_URL=$SITE_URL" >> "$GITHUB_ENV"
fi
echo "Built the budget app at $SITE_URL ($(curl -fsk "$SITE_URL/health" | tr -d '\n'))"
