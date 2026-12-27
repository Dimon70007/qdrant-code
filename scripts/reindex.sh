#!/usr/bin/env bash
set -euo pipefail
STEP=reindex
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$HERE/scripts/common.sh"
if is_dry_run; then
  log "dry-run: would verify endpoints and rebuild the qdrant-code index"
  exit 0
fi
run_verify_and_index
log "qdrant-code index rebuilt"
