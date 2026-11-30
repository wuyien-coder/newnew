#!/usr/bin/env bash
set -Eeuo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
cd "$ROOT"

if [[ ! -f .env.full ]]; then
  echo "Missing .env.full. Copy .env.full.example and set database/model/app secrets first." >&2
  exit 1
fi

mkdir -p apps/mathknow-agent-v2/deploy/data
# The upstream application image runs as UID 10001 (appuser).
if command -v chown >/dev/null 2>&1; then
  chown -R 10001:10001 apps/mathknow-agent-v2/deploy/data || true
fi
chmod 750 apps/mathknow-agent-v2/deploy/data

docker compose --env-file .env.full -f docker-compose.yml -f docker-compose.full.yml -f apps/mathknow-agent-v2/deploy/docker-compose.v2.yml config --quiet
docker compose --env-file .env.full -f docker-compose.yml -f docker-compose.full.yml -f apps/mathknow-agent-v2/deploy/docker-compose.v2.yml up -d --build api v2-api v2-web

echo
echo "Deployment started. Checking health endpoints..."
for attempt in $(seq 1 30); do
  if curl -fsS http://127.0.0.1/health >/dev/null && curl -fsS http://127.0.0.1/v2-health >/dev/null; then
    echo "Main API and v2 API are healthy."
    echo "Open http://SERVER_PUBLIC_IP/ and configure both API Base URLs as http://SERVER_PUBLIC_IP"
    exit 0
  fi
  sleep 3
done

echo "Health check timed out. Inspect logs with:"
echo "docker compose --env-file .env.full -f docker-compose.yml -f docker-compose.full.yml -f apps/mathknow-agent-v2/deploy/docker-compose.v2.yml logs --tail=200 api v2-api v2-web"
exit 1
