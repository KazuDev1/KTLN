#!/usr/bin/env bash
set -euo pipefail
source "$(dirname "$0")/lib.sh"
BLOCK="/workspace/network/channel-artifacts/${CHANNEL_NAME}.block"
if [[ -f "${NETWORK_DIR}/channel-artifacts/${CHANNEL_NAME}.block" ]]; then log "${CHANNEL_NAME} block already exists; skipping create"; exit 0; fi
log "Creating channel ${CHANNEL_NAME}"
tools bash -c "source /workspace/network/scripts/lib.sh; setPeerPlatform; peer channel create -c ${CHANNEL_NAME} -f /workspace/network/channel-artifacts/${CHANNEL_NAME}.tx --outputBlock ${BLOCK} \$(ordererArgs)"
