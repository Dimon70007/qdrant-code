#!/usr/bin/env bash
set -euo pipefail
STEP=start
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$HERE/scripts/common.sh"
[[ -f "$CONFIG" ]] || die "missing CONFIG $CONFIG"
[[ -f "$PIN" ]] || die "missing PIN $PIN"
node_bin="$(detect_node)"
if is_dry_run; then
  log "dry-run: would start qdrant-code container, verify endpoints and build the first index"
  exit 0
fi
mkdir -p "$QDRANT_DATA_DIR"
if sudo docker ps -a --format '{{.Names}}' | grep -qx 'qdrant-code'; then
  sudo docker start qdrant-code
  sudo docker update --restart unless-stopped qdrant-code
else
  sudo docker run -d --name qdrant-code --restart unless-stopped \
    -p 127.0.0.1:6333:6333 \
    -v "$QDRANT_DATA_DIR:/qdrant/storage" "$QDRANT_IMAGE"
fi
log_file="$REPO_ROOT/logs/qdrant-code/start.log"
mkdir -p "$(dirname "$log_file")"
: > "$log_file"
run_logged() {
  if ! "$@" >> "$log_file" 2>&1; then
    tail -n 40 "$log_file" >&2
    return 1
  fi
}
run_logged bash "$HERE/scripts/verify.sh"
run_logged bash "$HERE/scripts/initial-index.sh"
log "qdrant-code started and indexed (node=$node_bin)" >> "$log_file"
