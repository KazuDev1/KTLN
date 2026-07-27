#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
export LOAN_ID="${LOAN_ID:-LOAN-TEST-$(date -u +%Y%m%d%H%M%S)}"
echo "Running synthetic transaction flow for ${LOAN_ID}"
npm --prefix "${ROOT}/gateway" run create-loan
npm --prefix "${ROOT}/gateway" run read-loan
npm --prefix "${ROOT}/gateway" run verify-loan
npm --prefix "${ROOT}/gateway" run approve-loan
npm --prefix "${ROOT}/gateway" run read-loan
npm --prefix "${ROOT}/gateway" run loan-history
