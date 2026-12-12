#!/usr/bin/env bash
# Prints operator commands only; deletes nothing.
set -euo pipefail
STEP=clean
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$HERE/scripts/common.sh"
log "no data was removed"
echo "operator steps (not executed):"
echo "  docker stop qdrant-code && docker rm qdrant-code"
echo "  move aside $INSTALL_DIR (adapter install, machine-local)"
echo "  move aside $QDRANT_DATA_DIR (Qdrant volume, machine-local)"
echo "  remove the qdrant-code entries from $HOME/.cursor/mcp.json and $HOME/.config/opencode/opencode.json"
