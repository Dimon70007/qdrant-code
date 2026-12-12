#!/usr/bin/env bash
set -euo pipefail
STEP=verify
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$HERE/scripts/common.sh"

[[ -f "$PIN" ]] || die "missing PIN $PIN"
pin="$(tr -d '[:space:]' < "$PIN")"
[[ "$pin" =~ ^[0-9a-f]{40}$ ]] || die "FORK_SHA invalid in $PIN"
[[ -d "$INSTALL_DIR/.git" ]] || die "adapter not installed at $INSTALL_DIR"
[[ "$(git -C "$INSTALL_DIR" rev-parse HEAD)" == "$pin" ]] || die "fork SHA mismatch"
[[ -f "$INSTALL_DIR/build/index.js" ]] || die "adapter entry missing"
node_bin="$(detect_node)"
[[ -f "$CONFIG" ]] || die "missing CONFIG $CONFIG"
jq -e '.EMBED_KEY_ENV and .RAG_DEBOUNCE_MS and .RAG_MAX_QUEUE_MS' "$CONFIG" >/dev/null \
  || die "incomplete $CONFIG"
jq -e '.mcpServers["qdrant-code"]' "$HOME/.cursor/mcp.json" >/dev/null \
  || die "Cursor MCP entry missing"
jq -e '.mcp.servers["qdrant-code"]' "$HOME/.config/opencode/opencode.json" >/dev/null \
  || die "OpenCode MCP entry missing"
qcode="$(curl -sS -o /dev/null -w '%{http_code}' --connect-timeout 3 --max-time 6 \
  --noproxy '*' "$(jq -r .QDRANT_URL "$CONFIG")/readyz" 2>/dev/null || echo 000)"
[[ "$qcode" == "200" ]] || die "Qdrant /readyz unreachable (HTTP $qcode)"
token="$(read_env_value "$(jq -r .EMBED_KEY_ENV "$CONFIG")" "$ENV_FILE")" \
  || die "embed token missing in $ENV_FILE"
header_name="$(jq -r '.EMBED_AUTH_HEADER // "Authorization"' "$CONFIG")"
scheme="$(jq -r '.EMBED_AUTH_SCHEME // "Bearer"' "$CONFIG")"
ecode="$(curl -sS -o /dev/null -w '%{http_code}' --connect-timeout 3 --max-time 6 \
  --noproxy '*' -H "$header_name: $scheme $token" \
  "$(jq -r .EMBEDDING_BASE_URL "$CONFIG")/models" 2>/dev/null || echo 000)"
unset token
[[ "$ecode" == "200" ]] || die "embed /models unreachable (HTTP $ecode)"
log "verify ok (node $node_bin, pin $pin)"
