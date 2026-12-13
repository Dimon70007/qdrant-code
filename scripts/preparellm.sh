#!/usr/bin/env bash
# Validate the explicit embed endpoint, then write the consuming project's config atomically.
set -euo pipefail
STEP=preparellm
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$HERE/scripts/common.sh"

config="${CONFIG:-$HERE/../../configs/rag/qdrant-code.json}"
env_file="${ENV_FILE:-$HERE/../../.env}"

for name in EMBED_URL EMBED_KEY_ENV EMBED_MODEL EMBED_DIMENSIONS QDRANT_KEY_ENV; do
  value="${!name:-}"
  [[ -n "$value" ]] || die "missing $name (explicit parameter required)"
  [[ "$value" =~ ^(change-me|REPLACE_) ]] && die "placeholder $name"
done
[[ "$EMBED_DIMENSIONS" =~ ^[0-9]+$ ]] && (( EMBED_DIMENSIONS > 0 )) \
  || die "EMBED_DIMENSIONS must be a positive integer"

token="$(read_env_value "$EMBED_KEY_ENV" "$env_file")" \
  || die "missing $EMBED_KEY_ENV in $env_file"
qkey="$(read_env_value "$QDRANT_KEY_ENV" "$env_file")" \
  || die "missing $QDRANT_KEY_ENV in $env_file"
unset qkey
if [[ -f "$config" ]]; then
  header_name="$(jq -r '.EMBED_AUTH_HEADER // "Authorization"' "$config")"
  scheme="$(jq -r '.EMBED_AUTH_SCHEME // "Bearer"' "$config")"
else
  header_name="${EMBED_AUTH_HEADER:-Authorization}"
  scheme="${EMBED_AUTH_SCHEME:-Bearer}"
fi
code="$(curl -sS -o /dev/null -w '%{http_code}' --connect-timeout 3 --max-time 6 \
  --noproxy '*' -H "$header_name: $scheme $token" "${EMBED_URL%/}/models" 2>/dev/null || echo 000)"
unset token
[[ "$code" == "200" ]] || die "embed /models unreachable ($EMBED_URL, HTTP $code)"

if is_dry_run; then log "dry-run: config not written"; exit 0; fi
[[ -f "$config" ]] || cp "$HERE/config.example.json" "$config"
tmp="$(mktemp "${config}.XXXXXX")"
jq --arg url "$EMBED_URL" --arg keyenv "$EMBED_KEY_ENV" \
   --arg qkeyenv "$QDRANT_KEY_ENV" \
   --arg model "$EMBED_MODEL" --argjson dims "$EMBED_DIMENSIONS" \
   '.EMBEDDING_BASE_URL = $url
    | .EMBEDDING_MODEL = $model
    | .EMBEDDING_DIMENSIONS = $dims
    | .EMBED_KEY_ENV = $keyenv
    | .QDRANT_KEY_ENV = $qkeyenv' "$config" > "$tmp"
mv "$tmp" "$config"
log "wrote $config (token not stored)"
