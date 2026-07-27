#!/usr/bin/env bash
set -euo pipefail
source "$(dirname "$0")/lib.sh"
MARKER="${NETWORK_DIR}/channel-artifacts/.anchor-peers-applied"
if [[ -f "${MARKER}" ]]; then log 'Anchor-peer updates already applied; skipping'; exit 0; fi
for org in Platform Auditor; do
  msp="${org}OrgMSP"
  update="/workspace/network/channel-artifacts/${org,,}Org-anchors.tx"
  log "Generating and submitting anchor-peer update for ${msp}"
  tools_bootstrap bash -c "export FABRIC_CFG_PATH=/workspace/network/config; configtxgen -profile P2PChannel -outputAnchorPeersUpdate ${update} -channelID ${CHANNEL_NAME} -asOrg ${msp}"
  tools bash -c "source /workspace/network/scripts/lib.sh; setPeer${org}; peer channel update \$(ordererArgs) -c ${CHANNEL_NAME} -f ${update}"
done
touch "${MARKER}"
