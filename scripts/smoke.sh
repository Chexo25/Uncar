#!/usr/bin/env bash
# Starts the whole stack with a throwaway configuration and checks it end to end.
# Usage: scripts/smoke.sh        (needs docker, curl, openssl)
set -euo pipefail

cd "$(dirname "$0")/.."
ROOT=$PWD
PORT=${SMOKE_WEB_PORT:-3100}
export COMPOSE_PROJECT_NAME=uncar-smoke
ENV_FILE=$(mktemp)
COOKIES=$(mktemp)

cat > "$ENV_FILE" <<ENV
POSTGRES_PASSWORD=$(openssl rand -hex 16)
BETTER_AUTH_SECRET=$(openssl rand -base64 32)
PUBLIC_URL=http://localhost:$PORT
WEB_PORT=$PORT
GTFS_HOST_DIR=$ROOT/apps/api/test/fixtures/gtfs
ANALYSIS_WORKERS=1
ENV

compose() { docker compose --env-file "$ENV_FILE" "$@"; }
cleanup() {
  status=$?
  if [ $status -ne 0 ]; then compose logs --tail=40 || true; fi
  compose down -v --remove-orphans >/dev/null 2>&1 || true
  rm -f "$ENV_FILE" "$COOKIES"
  exit $status
}
trap cleanup EXIT

fail() { echo "SMOKE FAILED: $*" >&2; exit 1; }
BASE=http://localhost:$PORT

echo "==> building and starting the stack"
compose up -d --build --wait

echo "==> health through the web proxy"
curl -fsS "$BASE/api/health" | grep -q '"status":"ok"' || fail "health"

echo "==> sign up with consent"
code=$(curl -s -o /dev/null -w '%{http_code}' -c "$COOKIES" -H "Origin: $BASE" -H 'content-type: application/json' \
  -d '{"name":"Smoke","email":"smoke@example.com","password":"correct-horse-battery","consent":true}' "$BASE/api/auth/sign-up/email")
[ "$code" = 200 ] || fail "sign-up returned $code"

echo "==> sign up without consent is refused"
code=$(curl -s -o /dev/null -w '%{http_code}' -H "Origin: $BASE" -H 'content-type: application/json' \
  -d '{"name":"No","email":"noconsent@example.com","password":"correct-horse-battery"}' "$BASE/api/auth/sign-up/email")
[ "$code" = 400 ] || fail "sign-up without consent returned $code"

echo "==> analysis of a GPX"
out=$(curl -fsS -b "$COOKIES" -H "Origin: $BASE" -F "file=@$ROOT/apps/api/test/fixtures/gpx/mixed-trip.gpx" "$BASE/api/analyses")
echo "$out" | grep -q '"segments":\[{' || fail "analysis returned no segments: $out"

echo "==> submission with a merge operation"
out=$(curl -fsS -b "$COOKIES" -H "Origin: $BASE" -F "file=@$ROOT/apps/api/test/fixtures/gpx/mixed-trip.gpx" \
  -F 'operations=[{"type":"merge","segmentId":1}]' "$BASE/api/submissions")
echo "$out" | grep -q '"success":true' || fail "submission: $out"
curl -fsS -b "$COOKIES" "$BASE/api/submissions" | grep -q '"fileSizeBytes"' || fail "listing submissions"

echo "==> unauthenticated analysis is refused"
code=$(curl -s -o /dev/null -w '%{http_code}' -H "Origin: $BASE" -F "file=@$ROOT/apps/api/test/fixtures/gpx/walk.gpx" "$BASE/api/analyses")
[ "$code" = 401 ] || fail "anonymous analysis returned $code"

echo "==> only the web port is published"
# `compose port` has no host port for a service that is not published
# (probing localhost would be fooled by a development database running there).
published() { compose port "$1" "$2" 2>/dev/null | grep -Eq ':[1-9][0-9]*$'; }
published web 3000 || fail "web port is not published"
! published api 3001 || fail "api port is published on the host"
! published postgres 5432 || fail "postgres port is published on the host"

echo "SMOKE OK"
