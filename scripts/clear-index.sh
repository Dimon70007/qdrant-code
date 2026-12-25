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

# Same contract as upstream normalizeRemoteUrl: strip git@ / http(s) host, then trailing .git.
normalized="$origin"
if [[ "$normalized" =~ ^git@[^:]+:(.*)$ ]]; then
  normalized="${BASH_REMATCH[1]}"
elif [[ "$normalized" =~ ^https?://[^/]+/(.*)$ ]]; then
  normalized="${BASH_REMATCH[1]}"
fi
normalized="${normalized%.git}"
[[ -n "$normalized" ]] || die "empty normalized origin"

hash="$(printf '%s' "$normalized" | md5sum | cut -c1-8)"
collection="code_${hash}"
git_collection="git_${hash}"
base="${qurl%/}"

qdrant_http() {
  local method="$1" name="$2"
  curl -sS -o /dev/null -w '%{http_code}' --noproxy '*' -X "$method" \
    -H "api-key: ${qkey}" \
    --connect-timeout 3 --max-time 10 "${base}/collections/${name}" 2>/dev/null || echo 000
}

code="$(qdrant_http GET "$collection")"
[[ "$code" == "200" ]] || die "collection $collection missing (HTTP $code)"
code="$(qdrant_http DELETE "$collection")"
[[ "$code" == "200" ]] || die "index clear failed (HTTP $code)"

git_code="$(qdrant_http GET "$git_collection")"
if [[ "$git_code" == "200" ]]; then
  git_code="$(qdrant_http DELETE "$git_collection")"
  [[ "$git_code" == "200" ]] || die "git collection clear failed (HTTP $git_code)"
elif [[ "$git_code" != "404" ]]; then
  die "git collection probe failed (HTTP $git_code)"
fi
unset qkey

snapshot_dir="${HOME}/.qdrant-mcp/snapshots"
rm -f -- "${snapshot_dir}/${collection}.json" "${snapshot_dir}/${git_collection}.json"
log "qdrant-code index cleared (collection $collection)"
