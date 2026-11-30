#!/usr/bin/env bash
set -Eeuo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
DB="$ROOT/apps/mathknow-agent-v2/deploy/data/mathknow_v2.sqlite3"
OUT="${1:-$ROOT/backups/mathknow-v2-$(date +%Y%m%d-%H%M%S).sqlite3}"

if [[ ! -f "$DB" ]]; then
  echo "v2 database not found: $DB" >&2
  exit 1
fi
mkdir -p "$(dirname "$OUT")"
sqlite3 "$DB" ".backup '$OUT'"
chmod 600 "$OUT"
echo "Backup written: $OUT"
