#!/usr/bin/env bash
set -euo pipefail
STEP=start
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$HERE/scripts/common.sh"
[[ -f "$CONFIG" ]] || die "missing CONFIG $CONFIG"
[[ -f "$PIN" ]] || die "missing PIN $PIN"
[[ -n "${QDRANT_VOLUME:-}" ]] || die "missing required QDRANT_VOLUME (refusing silent volume substitution)"
node_bin="$(detect_node)"
if is_dry_run; then
  log "dry-run: would start qdrant-code container, verify endpoints and build the first index"
  exit 0
fi
if sudo docker ps -a --format '{{.Names}}' | grep -qx 'qdrant-code'; then
  mount_ok=0
  while read -r mtype mname mdest; do
    [[ "$mtype" == "volume" && "$mname" == "$QDRANT_VOLUME" && "$mdest" == "/qdrant/storage" ]] && mount_ok=1
  done < <(sudo docker inspect -f '{{range .Mounts}}{{.Type}} {{.Name}} {{.Destination}}{{println}}{{end}}' qdrant-code)
  [[ "$mount_ok" -eq 1 ]] || die "container qdrant-code is not mounted on named volume $QDRANT_VOLUME at /qdrant/storage; remove the old container and re-run make start"
  sudo docker start qdrant-code
  sudo docker update --restart unless-stopped qdrant-code
else
  sudo docker run -d --name qdrant-code --restart unless-stopped \
    -p 127.0.0.1:6333:6333 \
    -v "$QDRANT_VOLUME:/qdrant/storage" "$QDRANT_IMAGE"
fi
run_verify_and_index
log "qdrant-code started and indexed (node=$node_bin)" >> "$REPO_ROOT/logs/qdrant-code/start.log"
