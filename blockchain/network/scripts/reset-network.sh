#!/usr/bin/env bash
set -euo pipefail
source "$(dirname "$0")/lib.sh"
read -r -p 'Delete only p2p containers, named volumes, generated crypto and artifacts? Type RESET-P2P: ' answer
[[ "$answer" == RESET-P2P ]] || { echo 'Reset cancelled'; exit 1; }
compose down -v --remove-orphans
rm -rf "${NETWORK_DIR}/organizations" "${NETWORK_DIR}/channel-artifacts" "${NETWORK_DIR}/system-genesis-block" "${NETWORK_DIR}/chaincode-packages"
log 'P2P network reset complete'
