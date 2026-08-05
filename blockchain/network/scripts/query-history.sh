#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
npm --prefix gateway run loan-history
