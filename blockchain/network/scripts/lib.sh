#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BLOCKCHAIN_DIR="$(cd "${SCRIPT_DIR}/../.." && pwd)"
NETWORK_DIR="${BLOCKCHAIN_DIR}/network"
COMPOSE_FILE="${NETWORK_DIR}/compose/compose-network.yaml"
COMPOSE_ENV_FILE="${NETWORK_DIR}/compose/.env"
FABRIC_VERSION="${FABRIC_VERSION:-2.5.14}"
CHANNEL_NAME="${CHANNEL_NAME:-p2pchannel}"
CC_NAME="${CC_NAME:-p2p-loan}"
CC_VERSION="${CC_VERSION:-1.1}"
CC_SEQUENCE="${CC_SEQUENCE:-2}"
TOOLS_IMAGE="hyperledger/fabric-tools:${FABRIC_VERSION}"

log() { printf '\n[%s] %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"; }
compose() {
  if [[ -f "${COMPOSE_ENV_FILE}" ]]; then
    docker compose --env-file "${COMPOSE_ENV_FILE}" -f "${COMPOSE_FILE}" "$@"
  else
    docker compose -f "${COMPOSE_FILE}" "$@"
  fi
}
# Git Bash otherwise rewrites the Linux container path /workspace to a host path.
tools() { MSYS_NO_PATHCONV=1 docker run --rm --name "p2p-tools-$RANDOM" --network p2p-fabric-network -v "${BLOCKCHAIN_DIR}:/workspace" -w /workspace "${TOOLS_IMAGE}" "$@"; }
tools_bootstrap() { MSYS_NO_PATHCONV=1 docker run --rm --name "p2p-tools-bootstrap-$RANDOM" -v "${BLOCKCHAIN_DIR}:/workspace" -w /workspace "${TOOLS_IMAGE}" "$@"; }
node_tools() { MSYS_NO_PATHCONV=1 docker run --rm --name "p2p-node-tools-$RANDOM" -v "${BLOCKCHAIN_DIR}:/workspace" -w /workspace/chaincode/p2p-loan "hyperledger/fabric-nodeenv:2.5" "$@"; }

setPeerPlatform() {
  export CORE_PEER_TLS_ENABLED=true
  export CORE_PEER_LOCALMSPID=PlatformOrgMSP
  export CORE_PEER_ADDRESS=peer0.platform.p2p.local:7051
  export CORE_PEER_TLS_ROOTCERT_FILE=/workspace/network/organizations/peerOrganizations/platform.p2p.local/peers/peer0.platform.p2p.local/tls/ca.crt
  export CORE_PEER_MSPCONFIGPATH=/workspace/network/organizations/peerOrganizations/platform.p2p.local/users/Admin@platform.p2p.local/msp
}
setPeerAuditor() {
  export CORE_PEER_TLS_ENABLED=true
  export CORE_PEER_LOCALMSPID=AuditorOrgMSP
  export CORE_PEER_ADDRESS=peer0.auditor.p2p.local:8051
  export CORE_PEER_TLS_ROOTCERT_FILE=/workspace/network/organizations/peerOrganizations/auditor.p2p.local/peers/peer0.auditor.p2p.local/tls/ca.crt
  export CORE_PEER_MSPCONFIGPATH=/workspace/network/organizations/peerOrganizations/auditor.p2p.local/users/Admin@auditor.p2p.local/msp
}
ordererArgs() {
  printf '%s\n' '-o' 'orderer0.p2p.local:7050' '--ordererTLSHostnameOverride' 'orderer0.p2p.local' '--tls' '--cafile' '/workspace/network/organizations/ordererOrganizations/p2p.local/orderers/orderer0.p2p.local/tls/ca.crt'
}
