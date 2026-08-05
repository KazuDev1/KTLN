#!/usr/bin/env bash
set -euo pipefail
bash "$(cd "$(dirname "$0")/.." && pwd)/network/scripts/stop-network.sh"
