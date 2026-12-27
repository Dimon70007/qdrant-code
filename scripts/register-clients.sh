#!/usr/bin/env bash
# Registers one stdio MCP entry in Cursor and OpenCode from the same config/pin.
set -euo pipefail
STEP=register-clients
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$HERE/scripts/common.sh"

[[ -n "${REPO_ROOT:-}" ]] || die "missing REPO_ROOT"
[[ -n "${ENV_FILE:-}" ]] || die "missing ENV_FILE"
[[ -f "$ENV_FILE" ]] || die "missing ENV_FILE $ENV_FILE"
node_bin="$(detect_node)"
entry="$INSTALL_DIR/build/index.js"
pin="$(tr -d '[:space:]' < "$PIN")"
embed_key_env="$(jq -r '.EMBED_KEY_ENV // empty' "$CONFIG")"
[[ -n "$embed_key_env" ]] || die "EMBED_KEY_ENV missing in $CONFIG"
qdrant_key_env="$(jq -r '.QDRANT_KEY_ENV // empty' "$CONFIG")"
[[ -n "$qdrant_key_env" ]] || die "QDRANT_KEY_ENV missing in $CONFIG"
token="$(read_env_value "$embed_key_env" "$ENV_FILE")" || die "missing $embed_key_env in $ENV_FILE"
qkey="$(read_env_value "$qdrant_key_env" "$ENV_FILE")" || die "missing $qdrant_key_env in $ENV_FILE"

env_json="$(jq -n \
  --arg node "$node_bin" --arg entry "$entry" --arg fork "$pin" \
  --arg embed_key_env "$embed_key_env" --arg repo "$REPO_ROOT" \
  --argjson cfg "$(cat "$CONFIG")" \
  '{
    NODE_BIN: $node, FORK_SHA: $fork, EMBED_KEY_ENV: $embed_key_env,
    REPO_ROOT: $repo,
    QDRANT_URL: $cfg.QDRANT_URL,
    EMBEDLLM_BASE_URL: $cfg.EMBEDDING_BASE_URL,
    EMBEDDING_BASE_URL: $cfg.EMBEDDING_BASE_URL,
    OPENAI_BASE_URL: $cfg.EMBEDDING_BASE_URL,
    EMBEDDING_MODEL: $cfg.EMBEDDING_MODEL,
    EMBEDDING_DIMENSIONS: ($cfg.EMBEDDING_DIMENSIONS|tostring),
    RAG_DEBOUNCE_MS: ($cfg.RAG_DEBOUNCE_MS|tostring),
    RAG_MAX_QUEUE_MS: ($cfg.RAG_MAX_QUEUE_MS|tostring),
    EMBEDDING_PROVIDER: "openai"
  }')"

cursor="$HOME/.cursor/mcp.json"
cursor_env="$HOME/.cursor/qdrant-code.env"
mkdir -p "$HOME/.cursor"
( umask 077
  {
    printf '%s=%s\n' "$embed_key_env" "$token"
    printf '%s=%s\n' "$qdrant_key_env" "$qkey"
  } > "$cursor_env"
)
chmod 600 "$cursor_env"
cursor_base='{}'
[[ -f "$cursor" ]] && cursor_base="$(cat "$cursor")"
printf '%s' "$cursor_base" | jq -e 'type == "object"' >/dev/null || die "$cursor is not a JSON object"
cursor_tmp="$(mktemp "${cursor}.XXXXXX")"
printf '%s' "$cursor_base" | jq --arg node "$node_bin" --arg entry "$entry" \
  --arg envfile "$cursor_env" --argjson env "$env_json" --arg repo "$REPO_ROOT" '
  .mcpServers["qdrant-code"] = {
    type: "stdio", command: $node, args: [$entry], envFile: $envfile, cwd: $repo,
    env: $env
  }' > "$cursor_tmp"
( umask 077; mv "$cursor_tmp" "$cursor" )

secrets="$HOME/.config/opencode/secrets"
mkdir -p "$secrets" && chmod 700 "$secrets"
( umask 077; printf '%s' "$token" > "$secrets/embedllm-master-key" )
( umask 077; printf '%s' "$qkey" > "$secrets/qdrant-api-key" )
chmod 600 "$secrets/embedllm-master-key" "$secrets/qdrant-api-key"
unset token qkey

opencode="$HOME/.config/opencode/opencode.json"
mkdir -p "$(dirname "$opencode")"
oc_base='{}'
[[ -f "$opencode" ]] && oc_base="$(cat "$opencode")"
printf '%s' "$oc_base" | jq -e 'type == "object"' >/dev/null || die "$opencode is not a JSON object"
oc_tmp="$(mktemp "${opencode}.XXXXXX")"
printf '%s' "$oc_base" | jq --arg node "$node_bin" --arg entry "$entry" \
  --arg ekey "$secrets/embedllm-master-key" --arg qkey "$secrets/qdrant-api-key" \
  --arg keyenv "$embed_key_env" --arg qkeyenv "$qdrant_key_env" \
  --arg repo "$REPO_ROOT" --argjson env "$env_json" '
  .["$schema"] //= "https://opencode.ai/config.json"
  | .mcp.servers["qdrant-code"] = {
      type: "local", command: [$node, $entry],
      cwd: $repo,
      environment: ($env + {
        ($keyenv): ("{file:" + $ekey + "}"),
        ($qkeyenv): ("{file:" + $qkey + "}")
      }),
      codemode: false, protocol: "legacy", timeout: {startup: 30000}
    }' > "$oc_tmp"
chmod 644 "$oc_tmp" && mv "$oc_tmp" "$opencode"
log "registered mcpServers.qdrant-code and mcp.servers.qdrant-code"
