#!/usr/bin/env bash
set -euo pipefail
STEP=install
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$HERE/scripts/common.sh"

[[ -f "$PIN" ]] || die "missing PIN $PIN"
pin="$(tr -d '[:space:]' < "$PIN")"
[[ "$pin" =~ ^[0-9a-f]{40}$ ]] || die "FORK_SHA invalid in $PIN (expected 40 hex)"
[[ -f "$CONFIG" ]] || die "missing CONFIG $CONFIG"
node_bin="$(detect_node)"
entry="$INSTALL_DIR/build/index.js"
if is_dry_run; then log "dry-run: would install $pin into $INSTALL_DIR, copy keys from $ENV_FILE into nearby MCP secret files, and register clients"; exit 0; fi
if [[ ! -d "$INSTALL_DIR/.git" ]]; then git clone "$FORK_URL" "$INSTALL_DIR"; fi
git -C "$INSTALL_DIR" fetch --quiet origin "$pin"
git -C "$INSTALL_DIR" checkout --quiet --detach "$pin"
( cd "$INSTALL_DIR" && PATH="$(dirname "$node_bin"):$PATH" npm ci )
[[ -f "$entry" ]] || die "adapter build missing at $entry"
bash "$HERE/scripts/register-clients.sh"
jq -e '.EMBED_KEY_ENV and .RAG_DEBOUNCE_MS and .RAG_MAX_QUEUE_MS' "$CONFIG" >/dev/null \
  || die "incomplete $CONFIG"
jq -e '.mcpServers["qdrant-code"]' "$HOME/.cursor/mcp.json" >/dev/null \
  || die "Cursor MCP entry missing"
jq -e '.mcp.servers["qdrant-code"]' "$HOME/.config/opencode/opencode.json" >/dev/null \
  || die "OpenCode MCP entry missing"
[[ -f "$HOME/.cursor/qdrant-code.env" ]] || die "Cursor secret file missing"
jq -e --arg envfile "$HOME/.cursor/qdrant-code.env" \
  '.mcpServers["qdrant-code"].envFile == $envfile' "$HOME/.cursor/mcp.json" >/dev/null \
  || die "Cursor envFile is not the nearby secret file"
[[ -f "$HOME/.config/opencode/secrets/embedllm-master-key" ]] \
  || die "OpenCode embed secret file missing"
[[ -f "$HOME/.config/opencode/secrets/qdrant-api-key" ]] \
  || die "OpenCode qdrant secret file missing"
log "installed $entry @ $pin"
