#!/usr/bin/env bash
set -euo pipefail
NODE_DIR="${NODE_BINARY:-$HOME/.local/node/node-v22.23.4-darwin-x64/bin}"
export PATH="$NODE_DIR:$PATH"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT/apps/mobile"
export EXPO_PUBLIC_API_URL="${EXPO_PUBLIC_API_URL:-http://localhost:19080}"
cd ios
pod install
xcodebuild -workspace NKADMS.xcworkspace -scheme nkadms -configuration Release \
  -sdk iphonesimulator \
  -destination "${IOS_SIM_DEST:-platform=iOS Simulator,name=iPhone 17 Pro}" \
  CODE_SIGNING_ALLOWED=YES \
  CODE_SIGN_IDENTITY=- \
  build
echo "Build selesai. Pasang dengan: xcrun simctl install booted ios/build/Build/Products/Release-iphonesimulator/NKADMS.app"
