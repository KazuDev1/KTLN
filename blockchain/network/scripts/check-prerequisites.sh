#!/usr/bin/env bash
set -euo pipefail
source "$(dirname "$0")/lib.sh"
command -v docker >/dev/null || { echo 'docker is required'; exit 1; }
docker info >/dev/null
docker compose version >/dev/null
log "Docker prerequisite check passed; Fabric CLI is provided by ${TOOLS_IMAGE}"
