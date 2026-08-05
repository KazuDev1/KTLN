#!/usr/bin/env bash
set -euo pipefail
source "$(dirname "$0")/lib.sh"
for org in Platform Auditor; do
  if tools bash -c "source /workspace/network/scripts/lib.sh; setPeer${org}; peer channel list" | grep -qx "${CHANNEL_NAME}"; then
    log "${org} peer already joined ${CHANNEL_NAME}; skipping"
    continue
  fi
  log "Joining ${org} peer to ${CHANNEL_NAME}"
  tools bash -c "source /workspace/network/scripts/lib.sh; setPeer${org}; peer channel join -b /workspace/network/channel-artifacts/${CHANNEL_NAME}.block"
done
