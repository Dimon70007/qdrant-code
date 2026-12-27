#!/usr/bin/env bash
# Real, guarded teardown of the local qdrant-code stack with a post-check.
set -euo pipefail
STEP=clean
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$HERE/scripts/common.sh"
[[ -n "${QDRANT_VOLUME:-}" ]] || die "missing required QDRANT_VOLUME (refusing silent volume substitution)"

if is_dry_run; then
  log "dry-run: would stop/remove container qdrant-code, move aside $INSTALL_DIR into a timestamped backup, remove named volume $QDRANT_VOLUME, remove both MCP entries, and remove $HOME/.cursor/qdrant-code.env"
  exit 0
fi

[[ "${CONFIRM_CLEAN_QDRANT_CODE:-}" == "CLEAN-QDRANT-CODE" ]] \
  || die "refusing to clean: set CONFIRM_CLEAN_QDRANT_CODE=CLEAN-QDRANT-CODE"

if [[ "$(id -u)" -eq 0 ]]; then
  DOCKER=(docker)
elif command -v sudo >/dev/null 2>&1; then
  DOCKER=(sudo docker)
else
  die "clean needs root or sudo"
fi

stamp="$(date -u +%Y%m%dT%H%M%SZ)"
backup="$REPO_ROOT/logs/qdrant-code-clean-$stamp"
mkdir -p "$backup"

if "${DOCKER[@]}" ps -a --format '{{.Names}}' | grep -qx 'qdrant-code'; then
  "${DOCKER[@]}" stop qdrant-code >/dev/null || true
  "${DOCKER[@]}" rm qdrant-code >/dev/null
fi

if [[ -e "$INSTALL_DIR" ]]; then
  mv "$INSTALL_DIR" "$backup/$(basename "$INSTALL_DIR")"
fi

if "${DOCKER[@]}" volume inspect "$QDRANT_VOLUME" >/dev/null 2>&1; then
  "${DOCKER[@]}" volume rm "$QDRANT_VOLUME" >/dev/null
fi

configs=("$HOME/.cursor/mcp.json" "$HOME/.config/opencode/opencode.json")
for cfg in "${configs[@]}"; do
  [[ -f "$cfg" ]] || continue
  tmp="$(mktemp "${cfg}.XXXXXX")"
  jq 'del(.mcpServers["qdrant-code"]) | del(.mcp.servers["qdrant-code"])' "$cfg" > "$tmp"
  ( umask 077; mv "$tmp" "$cfg" )
done
rm -f "$HOME/.cursor/qdrant-code.env"

if "${DOCKER[@]}" ps -a --format '{{.Names}}' | grep -qx 'qdrant-code'; then
  die "container still present after clean"
fi
if "${DOCKER[@]}" volume inspect "$QDRANT_VOLUME" >/dev/null 2>&1; then
  die "named volume still present after clean: $QDRANT_VOLUME"
fi
[[ ! -e "$INSTALL_DIR" ]] || die "directory still present after clean: $INSTALL_DIR"
for cfg in "${configs[@]}"; do
  [[ -f "$cfg" ]] || continue
  jq -e '.mcpServers["qdrant-code"] == null and .mcp.servers["qdrant-code"] == null' "$cfg" >/dev/null \
    || die "MCP entry still present after clean: $cfg"
done
[[ ! -e "$HOME/.cursor/qdrant-code.env" ]] || die "cursor secret file still present after clean"

log "clean: verified (backup $backup)"
