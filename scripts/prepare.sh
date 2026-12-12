#!/usr/bin/env bash
set -euo pipefail
STEP=prepare
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$HERE/scripts/common.sh"

for tool in jq curl npm git docker; do
  command -v "$tool" >/dev/null || die "missing $tool"
done
ssh -o BatchMode=yes -o ConnectTimeout=5 -T git@github.com 2>&1 \
  | grep -qi 'successfully authenticated' || die "SSH access to adapter remote missing"
if is_dry_run; then log "dry-run: tools checked, no container started"; exit 0; fi

node_bin="$(detect_node)"
git -C "$REPO_ROOT" config --local rag-index.node "$node_bin"
mkdir -p "$QDRANT_DATA_DIR"
if ! docker ps --format '{{.Names}}' | grep -qx 'qdrant-code'; then
  docker run -d --name qdrant-code -p 127.0.0.1:6333:6333 \
    -v "$QDRANT_DATA_DIR:/qdrant/storage" "$QDRANT_IMAGE"
fi
log "node=$node_bin; qdrant-code container on 127.0.0.1:6333"
