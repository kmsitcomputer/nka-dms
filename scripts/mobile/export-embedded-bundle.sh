#!/usr/bin/env bash
# Embeds the JS bundle for acceptance builds (no Metro at runtime).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT/apps/mobile"
export EXPO_PUBLIC_API_URL="${EXPO_PUBLIC_API_URL:-http://127.0.0.1:19080}"
if ! command -v npx >/dev/null 2>&1; then
  echo "Node/npx tidak ditemukan di PATH. Jalankan dari lingkungan yang memiliki Node 22."
  exit 1
fi
npx expo export:embed --platform ios --dev false
npx expo export:embed --platform android --dev false
echo "Embedded bundles exported. Rebuild native: npm run ios / npm run android di apps/mobile"