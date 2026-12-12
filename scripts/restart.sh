#!/usr/bin/env bash
set -euo pipefail
STEP=restart
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$HERE/scripts/common.sh"
if is_dry_run; then log "dry-run: would restart qdrant-code container"; exit 0; fi
sudo docker ps -a --format '{{.Names}}' | grep -qx 'qdrant-code' \
  || die "qdrant-code container missing (run make start)"
sudo docker restart qdrant-code
log "qdrant-code container restarted (volume preserved)"
