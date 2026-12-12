#!/usr/bin/env bash
# Quick token check for all six Owner DEV accounts (for CI/scoped acceptance).
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
export NKA_API_BASE="${NKA_API_BASE:-https://nkadms.kmsit.localhost}"
: "${NKA_DEV_PASSWORD:?Set NKA_DEV_PASSWORD locally; never store credentials in Git}"
export NKA_DEV_PASSWORD
exec "$DIR/six-role-acceptance.sh"