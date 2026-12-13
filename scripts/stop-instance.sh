#!/usr/bin/env bash
set -euo pipefail
STEP=stop-instance
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$HERE/scripts/common.sh"
node_bin="$(detect_node)"
if is_dry_run; then
  log "dry-run: would stop a live qdrant-code instance via the pid lock"
  exit 0
fi
exec "$node_bin" "$HERE/scripts/stop-instance.mjs" "$REPO_ROOT"
