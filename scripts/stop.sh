#!/usr/bin/env bash
set -euo pipefail
STEP=stop
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$HERE/scripts/common.sh"
if is_dry_run; then log "dry-run: would stop qdrant-code container"; exit 0; fi
if sudo docker ps --format '{{.Names}}' | grep -qx 'qdrant-code'; then
  sudo docker stop qdrant-code
else
  log "qdrant-code container not running"
fi
