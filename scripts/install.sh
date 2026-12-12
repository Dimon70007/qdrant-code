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
if is_dry_run; then log "dry-run: would install $pin into $INSTALL_DIR and register clients"; exit 0; fi
if [[ ! -d "$INSTALL_DIR/.git" ]]; then git clone "$FORK_URL" "$INSTALL_DIR"; fi
git -C "$INSTALL_DIR" fetch --quiet origin "$pin"
git -C "$INSTALL_DIR" checkout --quiet --detach "$pin"
( cd "$INSTALL_DIR" && PATH="$(dirname "$node_bin"):$PATH" npm ci )
[[ -f "$entry" ]] || die "adapter build missing at $entry"
bash "$HERE/scripts/register-clients.sh"
log "installed $entry @ $pin"
