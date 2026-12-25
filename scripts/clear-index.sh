#!/usr/bin/env bash
# Explicit operator-only reset of the derived qdrant-code collection.
set -euo pipefail
STEP=clear-index
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$HERE/scripts/common.sh"

[[ "${CONFIRM_CLEAR_INDEX:-}" == "CLEAR-QDRANT-CODE-INDEX" ]] \
  || die "refusing to clear index: set CONFIRM_CLEAR_INDEX=CLEAR-QDRANT-CODE-INDEX"
[[ -f "$CONFIG" ]] || die "missing CONFIG $CONFIG"
[[ -n "${ENV_FILE:-}" ]] || die "missing ENV_FILE"
[[ -f "$ENV_FILE" ]] || die "missing ENV_FILE $ENV_FILE"
qurl="$(jq -r .QDRANT_URL "$CONFIG")"
[[ -n "$qurl" ]] || die "QDRANT_URL missing in $CONFIG"
qkey_env="$(jq -r '.QDRANT_KEY_ENV // empty' "$CONFIG")"
[[ -n "$qkey_env" ]] || die "QDRANT_KEY_ENV missing in $CONFIG"
qkey="$(read_env_value "$qkey_env" "$ENV_FILE")" || die "missing $qkey_env in $ENV_FILE"
origin="$(git -C "$REPO_ROOT" remote get-url origin)"
[[ -n "$origin" ]] || die "empty git origin"
clone_id="$(printf '%s' "$REPO_ROOT" | md5sum | cut -c1-8)"
collection="code_$(printf '%s' "${origin}#${clone_id}" | md5sum | cut -c1-8)"
code="$(curl -sS -o /dev/null -w '%{http_code}' --noproxy '*' -X DELETE \
  -H "api-key: ${qkey}" \
  --connect-timeout 3 --max-time 10 "${qurl%/}/collections/$collection" 2>/dev/null || echo 000)"
unset qkey
[[ "$code" == "200" || "$code" == "404" ]] \
  || die "index clear failed (HTTP $code)"
log "qdrant-code index cleared (collection $collection)"
