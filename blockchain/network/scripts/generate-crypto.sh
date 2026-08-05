#!/usr/bin/env bash
set -euo pipefail
source "$(dirname "$0")/lib.sh"
ORG_DIR="${NETWORK_DIR}/organizations"
if [[ -d "${ORG_DIR}/peerOrganizations" ]]; then log 'Crypto material already exists; skipping generation'; exit 0; fi
log 'Generating disposable development MSP/TLS material with cryptogen'
mkdir -p "${ORG_DIR}" "${NETWORK_DIR}/channel-artifacts" "${NETWORK_DIR}/system-genesis-block" "${NETWORK_DIR}/chaincode-packages"
tools_bootstrap bash -c 'cd /workspace/network/config && cryptogen generate --config=cryptogen.yaml --output=/workspace/network/organizations'
log 'Generating orderer genesis block and p2pchannel transaction'
tools_bootstrap bash -c 'export FABRIC_CFG_PATH=/workspace/network/config; configtxgen -profile P2PGenesis -channelID system-channel -outputBlock /workspace/network/system-genesis-block/genesis.block; configtxgen -profile P2PChannel -channelID p2pchannel -outputCreateChannelTx /workspace/network/channel-artifacts/p2pchannel.tx'
