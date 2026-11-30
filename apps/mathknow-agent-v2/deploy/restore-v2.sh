#!/usr/bin/env bash
set -Eeuo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
SOURCE="${1:?Usage: restore-v2.sh /path/to/backup.sqlite3}"
TARGET="$ROOT/apps/mathknow-agent-v2/deploy/data/mathknow_v2.sqlite3"
COMPOSE=(docker compose --env-file .env.full -f docker-compose.yml -f docker-compose.full.yml -f apps/mathknow-agent-v2/deploy/docker-compose.v2.yml)

[[ -f "$SOURCE" ]] || { echo "Backup not found: $SOURCE" >&2; exit 1; }
mkdir -p "$(dirname "$TARGET")"
"${COMPOSE[@]}" stop v2-api
if [[ -f "$TARGET" ]]; then
  cp "$TARGET" "$TARGET.pre-restore-$(date +%Y%m%d-%H%M%S)"
fi
sqlite3 "$SOURCE" "PRAGMA integrity_check;" | grep -qx ok
install -m 640 "$SOURCE" "$TARGET"
chown 10001:10001 "$TARGET" 2>/dev/null || true
"${COMPOSE[@]}" start v2-api
echo "Restore completed. Verify with: curl http://127.0.0.1/v2-health"
