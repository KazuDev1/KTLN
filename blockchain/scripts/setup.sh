#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
bash "${ROOT}/network/scripts/check-prerequisites.sh"
echo 'Run ./scripts/start.sh to generate crypto and start the network.'
