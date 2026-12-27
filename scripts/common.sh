#!/usr/bin/env bash
# Shared fail-closed helpers; never prints a secret value.
die() { echo "${STEP:-qdrant-code}: ERROR: $*" >&2; exit 1; }
log() { echo "${STEP:-qdrant-code}: $*"; }
is_dry_run() { [[ " ${RAG_ARGS:-} " == *" --dry-run "* ]]; }
read_env_value() {
  local name="$1" file="$2" value
  [[ -f "$file" ]] || return 1
  value="$(sed -nE "s/^[[:space:]]*$name[[:space:]]*=[[:space:]]*(.*)$/\1/p" "$file" | head -n1 | tr -d '\r')"
  local quote='"'
  value="${value%$quote}"; value="${value#$quote}"
  quote="'"
  value="${value%$quote}"; value="${value#$quote}"
  [[ -n "$value" ]] || return 1
  printf '%s' "$value"
}

run_verify_and_index() {
  local log_file="$REPO_ROOT/logs/qdrant-code/start.log"
  mkdir -p "$(dirname "$log_file")"
  : > "$log_file"
  if ! bash "$HERE/scripts/verify.sh" >> "$log_file" 2>&1; then
    tail -n 40 "$log_file" >&2
    return 1
  fi
  if ! bash "$HERE/scripts/initial-index.sh" 2>> "$log_file"; then
    tail -n 40 "$log_file" >&2
    return 1
  fi
}

detect_node() {
  local candidate major
  if [[ -n "${NODE_BIN:-}" && -x "$NODE_BIN" ]]; then printf '%s' "$NODE_BIN"; return; fi
  candidate="$(git -C "$REPO_ROOT" config --get rag-index.node 2>/dev/null || true)"
  if [[ -n "$candidate" && -x "$candidate" ]]; then printf '%s' "$candidate"; return; fi
  candidate="$(command -v node || true)"
  major=0
  [[ -n "$candidate" && -x "$candidate" ]] && \
    major="$("$candidate" -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"
  if [[ "$major" =~ ^[0-9]+$ ]] && (( major >= 22 )); then printf '%s' "$candidate"; return; fi
  while IFS= read -r found; do
    [[ -x "$found" ]] || continue
    major="$("$found" -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"
    if [[ "$major" =~ ^[0-9]+$ ]] && (( major >= 22 )); then printf '%s' "$found"; return; fi
  done < <(find "$HOME/.nvm/versions/node" -maxdepth 3 -type f -path '*/bin/node' 2>/dev/null | sort -V)
  die "no executable Node >=22 found (which node / nvm)"
}
