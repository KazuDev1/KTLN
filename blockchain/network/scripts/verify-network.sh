#!/usr/bin/env bash
set -euo pipefail
source "$(dirname "$0")/lib.sh"
for org in Platform Auditor; do
  log "Channel list for ${org}"
  tools bash -c "source /workspace/network/scripts/lib.sh; setPeer${org}; peer channel list"
  tools bash -c "source /workspace/network/scripts/lib.sh; setPeer${org}; peer channel getinfo -c ${CHANNEL_NAME}"
done
tools bash -c "source /workspace/network/scripts/lib.sh; setPeerPlatform; peer lifecycle chaincode querycommitted --channelID ${CHANNEL_NAME} --name ${CC_NAME}"
compose ps
