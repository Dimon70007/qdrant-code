#!/usr/bin/env bash
# Submodule-local dependency installer. Must be launched with sudo by prepare.
set -euo pipefail
if [[ "$(id -u)" -ne 0 ]]; then
  echo "install-docker: ERROR: must be invoked with sudo" >&2
  exit 1
fi
STEP=install-docker
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$HERE/scripts/common.sh"
official_list="$(find /etc/apt/sources.list.d -maxdepth 1 -type f \
  \( -name 'official*' -o -name 'ubuntu.sources' \) -print -quit)"
if [[ -n "$official_list" ]]; then
  apt-get update -o Dir::Etc::sourcelist="$official_list" -o Dir::Etc::sourceparts=- \
    -o APT::Get::List-Cleanup=0
else
  apt-get update
fi
apt-get install -y docker.io docker-compose-v2
systemctl enable --now docker
usermod -aG docker "${SUDO_USER:-$USER}" || true
docker info >/dev/null || die "docker daemon unavailable after install"
log "docker installed and enabled"
