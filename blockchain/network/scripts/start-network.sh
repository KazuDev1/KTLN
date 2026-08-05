#!/usr/bin/env bash
set -euo pipefail
source "$(dirname "$0")/lib.sh"
bash "${SCRIPT_DIR}/check-prerequisites.sh"
bash "${SCRIPT_DIR}/generate-crypto.sh"
log 'Starting isolated P2P Fabric containers'
compose up -d
for container in p2p-orderer0; do
  for attempt in $(seq 1 36); do
    status="$(docker inspect -f '{{.State.Health.Status}}' "$container" 2>/dev/null || true)"
    [[ "$status" == healthy ]] && break
    sleep 5
  done
  [[ "$(docker inspect -f '{{.State.Health.Status}}' "$container")" == healthy ]] || { docker logs "$container"; exit 1; }
done
for container in p2p-peer0-platform p2p-peer0-auditor; do
  for attempt in $(seq 1 24); do
    docker exec "$container" peer version >/dev/null 2>&1 && break
    sleep 3
  done
  docker exec "$container" peer version >/dev/null
done
bash "${SCRIPT_DIR}/create-channel.sh"
bash "${SCRIPT_DIR}/join-channel.sh"
bash "${SCRIPT_DIR}/update-anchor-peers.sh"
bash "${SCRIPT_DIR}/deploy-chaincode.sh"
bash "${SCRIPT_DIR}/verify-network.sh"
