#!/usr/bin/env bash
# Shared fail-closed helpers; never prints a secret value.
die() { echo "${STEP:-qdrant-code}: ERROR: $*" >&2; exit 1; }
log() { echo "${STEP:-qdrant-code}: $*"; }
is_dry_run() { [[ " ${RAG_ARGS:-} " == *" --dry-run "* ]]; }
read_env_value() {
  local name="$1" file="$2" value
  [[ -f "$file" ]] || return 1
  value="$(sed -nE "s/^[[:space:]]*$name[[:space:]]*=[[:space:]]*(.*)$/\1/p" "$file" | head -n1 | tr -d '\r')"
  value="${value%\"}"; value="${value#\"}"
  [[ -n "$value" ]] || return 1
  printf '%s' "$value"
}
