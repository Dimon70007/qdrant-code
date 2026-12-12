#!/usr/bin/env bash
set -euo pipefail
STEP=initial-index
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$HERE/scripts/common.sh"
[[ -f "$CONFIG" ]] || die "missing CONFIG $CONFIG"
[[ -f "$PIN" ]] || die "missing PIN $PIN"
node_bin="$(detect_node)"
is_dry_run && { log "dry-run: no MCP calls"; exit 0; }
export NODE_BIN="$node_bin"
exec "$node_bin" "$HERE/scripts/initial-index.mjs"
