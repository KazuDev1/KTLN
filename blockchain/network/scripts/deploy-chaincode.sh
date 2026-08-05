#!/usr/bin/env bash
set -euo pipefail
source "$(dirname "$0")/lib.sh"
PACKAGE_HOST="${NETWORK_DIR}/chaincode-packages/${CC_NAME}.tar.gz"
PACKAGE="/workspace/network/chaincode-packages/${CC_NAME}.tar.gz"
POLICY="AND('PlatformOrgMSP.peer','AuditorOrgMSP.peer')"
PACKAGE_DIR="${NETWORK_DIR}/chaincode-packages/${CC_NAME}-ccaas"
if committed_definition="$(tools bash -c "source /workspace/network/scripts/lib.sh; setPeerPlatform; peer lifecycle chaincode querycommitted --channelID ${CHANNEL_NAME} --name ${CC_NAME}" 2>/dev/null)"; then
  committed_version="$(printf '%s\n' "${committed_definition}" | sed -n 's/.*Version: \([^,]*\),.*/\1/p' | head -n 1)"
  committed_sequence="$(printf '%s\n' "${committed_definition}" | sed -n 's/.*Sequence: \([0-9][0-9]*\).*/\1/p' | head -n 1)"
  if [[ "${committed_version}" == "${CC_VERSION}" && "${committed_sequence}" == "${CC_SEQUENCE}" ]]; then
    log "${CC_NAME} ${CC_VERSION}/${CC_SEQUENCE} is already committed; skipping lifecycle"
    exit 0
  fi
  [[ "${CC_SEQUENCE}" =~ ^[0-9]+$ && "${committed_sequence}" =~ ^[0-9]+$ && "${CC_SEQUENCE}" -gt "${committed_sequence}" ]] || {
    log "Committed definition is ${committed_version:-unknown}/${committed_sequence:-unknown}. Set a higher CC_SEQUENCE and a new CC_VERSION to upgrade."
    exit 1
  }
  log "Upgrading ${CC_NAME} from ${committed_version}/${committed_sequence} to ${CC_VERSION}/${CC_SEQUENCE}"
fi
log "Packaging ${CC_NAME} as Fabric CCaaS (required by Docker Engine API compatibility)"
rm -rf "${PACKAGE_DIR}"
mkdir -p "${PACKAGE_DIR}"
printf '{"type":"ccaas","label":"%s_%s"}\n' "${CC_NAME}" "${CC_VERSION}" > "${PACKAGE_DIR}/metadata.json"
printf '{"address":"p2p-loan:9999","dial_timeout":"10s","tls_required":false}\n' > "${PACKAGE_DIR}/connection.json"
tar -C "${PACKAGE_DIR}" -czf "${PACKAGE_DIR}/code.tar.gz" connection.json
tar -C "${PACKAGE_DIR}" -czf "${PACKAGE_HOST}" metadata.json code.tar.gz
PACKAGE_ID="$(tools bash -c "peer lifecycle chaincode calculatepackageid ${PACKAGE}")"
log "Calculated package ID: ${PACKAGE_ID}"
log 'Building and starting the external p2p-loan service with the calculated package ID'
CHAINCODE_ID="${PACKAGE_ID}" compose --profile chaincode up -d --build p2p-loan
for org in Platform Auditor; do
  log "Installing ${CC_NAME} on ${org}"
  tools bash -c "source /workspace/network/scripts/lib.sh; setPeer${org}; peer lifecycle chaincode install ${PACKAGE}"
done
for org in Platform Auditor; do
  log "Approving definition for ${org}"
  tools bash -c "source /workspace/network/scripts/lib.sh; setPeer${org}; peer lifecycle chaincode approveformyorg \$(ordererArgs) --channelID ${CHANNEL_NAME} --name ${CC_NAME} --version ${CC_VERSION} --package-id ${PACKAGE_ID} --sequence ${CC_SEQUENCE} --signature-policy \"${POLICY}\""
done
log 'Checking commit readiness'
tools bash -c "source /workspace/network/scripts/lib.sh; setPeerPlatform; peer lifecycle chaincode checkcommitreadiness --channelID ${CHANNEL_NAME} --name ${CC_NAME} --version ${CC_VERSION} --sequence ${CC_SEQUENCE} --signature-policy \"${POLICY}\" --output json"
log 'Committing definition with both peer endpoints'
tools bash -c "source /workspace/network/scripts/lib.sh; setPeerPlatform; peer lifecycle chaincode commit \$(ordererArgs) --channelID ${CHANNEL_NAME} --name ${CC_NAME} --version ${CC_VERSION} --sequence ${CC_SEQUENCE} --signature-policy \"${POLICY}\" --peerAddresses peer0.platform.p2p.local:7051 --tlsRootCertFiles /workspace/network/organizations/peerOrganizations/platform.p2p.local/peers/peer0.platform.p2p.local/tls/ca.crt --peerAddresses peer0.auditor.p2p.local:8051 --tlsRootCertFiles /workspace/network/organizations/peerOrganizations/auditor.p2p.local/peers/peer0.auditor.p2p.local/tls/ca.crt"
tools bash -c "source /workspace/network/scripts/lib.sh; setPeerPlatform; peer lifecycle chaincode querycommitted --channelID ${CHANNEL_NAME} --name ${CC_NAME}"
