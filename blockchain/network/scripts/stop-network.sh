#!/usr/bin/env bash
set -euo pipefail
source "$(dirname "$0")/lib.sh"
log 'Stopping only P2P containers; ledger volumes and crypto material are retained'
compose stop
