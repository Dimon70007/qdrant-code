#!/usr/bin/env bash
set -euo pipefail
STEP=prepare
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$HERE/scripts/common.sh"

if is_dry_run; then
  log "dry-run: would install dependencies (Node>=22, jq/curl/npm, SSH, Docker) and pull Qdrant image"
  exit 0
fi

sudo bash "$HERE/scripts/install-docker.sh"
for tool in jq curl npm git docker; do
  command -v "$tool" >/dev/null || die "missing $tool"
done
ssh_out="$(ssh -o BatchMode=yes -o ConnectTimeout=5 -T git@github.com 2>&1 || true)"
[[ "$ssh_out" == *"successfully authenticated"* ]] || die "SSH access to adapter remote missing"
node_bin="$(detect_node)"
git -C "$REPO_ROOT" config --local rag-index.node "$node_bin"
sudo docker pull "$QDRANT_IMAGE"
log "dependencies ready (node=$node_bin); container is managed by make start"
