#!/usr/bin/env bash
set -euo pipefail
source "$(dirname "$0")/lib.sh"
PACKAGE_HOST="${NETWORK_DIR}/chaincode-packages/${CC_NAME}.tar.gz"
PACKAGE="/workspace/network/chaincode-packages/${CC_NAME}.tar.gz"
POLICY="AND('PlatformOrgMSP.peer','AuditorOrgMSP.peer')"
PACKAGE_DIR="${NETWORK_DIR}/chaincode-packages/${CC_NAME}-ccaas"
if [[ -z "${CC_VERSION}" ]] || [[ ! "${CC_SEQUENCE}" =~ ^[1-9][0-9]*$ ]]; then
  log "Invalid target CC_VERSION='${CC_VERSION}' or CC_SEQUENCE='${CC_SEQUENCE}'"
  exit 1
fi

query_committed_for_org() {
  local org="$1"
  tools bash -c "source /workspace/network/scripts/lib.sh; setPeer${org}; peer lifecycle chaincode querycommitted --channelID ${CHANNEL_NAME} --name ${CC_NAME}" 2>/dev/null || true
}

platform_committed="$(query_committed_for_org Platform)"
auditor_committed="$(query_committed_for_org Auditor)"
platform_ver="$(printf '%s\n' "${platform_committed}" | sed -n 's/.*Version: \([^,]*\),.*/\1/p' | head -n 1)"
platform_seq="$(printf '%s\n' "${platform_committed}" | sed -n 's/.*Sequence: \([0-9][0-9]*\).*/\1/p' | head -n 1)"
auditor_ver="$(printf '%s\n' "${auditor_committed}" | sed -n 's/.*Version: \([^,]*\),.*/\1/p' | head -n 1)"
auditor_seq="$(printf '%s\n' "${auditor_committed}" | sed -n 's/.*Sequence: \([0-9][0-9]*\).*/\1/p' | head -n 1)"

if [[ -n "${platform_seq}" || -n "${auditor_seq}" ]]; then
  if [[ "${platform_ver}" != "${auditor_ver}" || "${platform_seq}" != "${auditor_seq}" ]]; then
    log "Peer consensus mismatch: Platform(${platform_ver:-none}/${platform_seq:-none}) vs Auditor(${auditor_ver:-none}/${auditor_seq:-none})"
    exit 1
  fi
  if [[ "${platform_ver}" == "${CC_VERSION}" && "${platform_seq}" == "${CC_SEQUENCE}" ]]; then
    log "${CC_NAME} ${CC_VERSION}/${CC_SEQUENCE} is already committed on all peers; skipping lifecycle"
    exit 0
  fi
  expected_sequence="$((platform_seq + 1))"
  if [[ "${CC_SEQUENCE}" -ne "${expected_sequence}" || "${CC_VERSION}" == "${platform_ver}" ]]; then
    log "Committed definition is ${platform_ver}/${platform_seq}. Upgrade requires CC_SEQUENCE=${expected_sequence} and CC_VERSION != ${platform_ver} (got ${CC_VERSION}/${CC_SEQUENCE})."
    exit 1
  fi
  log "Upgrading ${CC_NAME} from ${platform_ver}/${platform_seq} to ${CC_VERSION}/${CC_SEQUENCE}"
else
  if [[ "${CC_SEQUENCE}" -ne 1 ]]; then
    log "Fresh deployment requires CC_SEQUENCE=1 (got ${CC_SEQUENCE})"
    exit 1
  fi
  log "Fresh deployment of ${CC_NAME} ${CC_VERSION}/${CC_SEQUENCE}"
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
readiness_json="$(tools bash -c "source /workspace/network/scripts/lib.sh; setPeerPlatform; peer lifecycle chaincode checkcommitreadiness --channelID ${CHANNEL_NAME} --name ${CC_NAME} --version ${CC_VERSION} --sequence ${CC_SEQUENCE} --signature-policy \"${POLICY}\" --output json")"
printf '%s\n' "${readiness_json}"
if ! printf '%s' "${readiness_json}" | grep -q '"PlatformOrgMSP": true' || ! printf '%s' "${readiness_json}" | grep -q '"AuditorOrgMSP": true'; then
  log "Commit readiness check failed: both PlatformOrgMSP and AuditorOrgMSP must approve ${CC_VERSION}/${CC_SEQUENCE}"
  exit 1
fi
log 'Committing definition with both peer endpoints'
tools bash -c "source /workspace/network/scripts/lib.sh; setPeerPlatform; peer lifecycle chaincode commit \$(ordererArgs) --channelID ${CHANNEL_NAME} --name ${CC_NAME} --version ${CC_VERSION} --sequence ${CC_SEQUENCE} --signature-policy \"${POLICY}\" --peerAddresses peer0.platform.p2p.local:7051 --tlsRootCertFiles /workspace/network/organizations/peerOrganizations/platform.p2p.local/peers/peer0.platform.p2p.local/tls/ca.crt --peerAddresses peer0.auditor.p2p.local:8051 --tlsRootCertFiles /workspace/network/organizations/peerOrganizations/auditor.p2p.local/peers/peer0.auditor.p2p.local/tls/ca.crt"
tools bash -c "source /workspace/network/scripts/lib.sh; setPeerPlatform; peer lifecycle chaincode querycommitted --channelID ${CHANNEL_NAME} --name ${CC_NAME}"
