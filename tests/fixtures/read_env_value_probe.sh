#!/usr/bin/env bash
# Boundary probe for the qdrant-code env reader: prints the value it would use.
set -euo pipefail
source "$1"
read_env_value "$2" "$3"
