# Technical checks — 2026-12-11

Environment: macOS; Node v22.23.5 supplied in `/tmp/nka-node-v22.23.5/node-v22.23.5-darwin-x64/bin` because the interactive shell PATH did not include Node/npm. No runtime app or business workflow was used.

| Check | Result | Notes |
|---|---|---|
| `go build ./...` (`apps/api`) | PASS | Source compiled. |
| `go vet ./...` (`apps/api`) | PASS | Static analysis completed. |
| Web TypeScript (`npm run lint -w @nka/web`) | PASS | TypeScript project build completed. |
| Web production build (`npm run build -w @nka/web`) | PASS | Vite 6.4.6; advisory: bundled JS chunk exceeds 500 kB. |
| Mobile TypeScript (`tsc --noEmit -p apps/mobile/tsconfig.json`) | PASS | Expo mobile source typecheck completed. |
| Expo public config export | PASS | `apps/mobile/app.config.ts` resolved. |
| Docker Compose DEV config | PASS | `docker compose -f deploy/docker/docker-compose.dev.yml config -q`. |
| OpenAPI/source route coverage | PASS | 160 source route-method pairs; 196 documented pairs; 0 missing pairs. Response-schema depth is a separate CP-149 review item. |
| Expo Doctor (`npm exec --yes expo-doctor -- --verbose`) | PASS | Expo Doctor 1.21.9 ran the full diagnostic; 17/17 checks passed, no issues detected. |
| Android native builds | PASS | Root and `apps/mobile/android` current-source Debug builds succeeded. APK metadata confirms application ID `com.niaga.kitaabadi.dms` and launcher label `Niaga Kita`; artifact/hash is in `mobile-app-name-20261211.json`. |
| iOS Simulator native builds | PASS | Root and `apps/mobile/ios` current-source Debug x86_64 builds succeeded with signing disabled. Built Info.plist confirms `CFBundleDisplayName=Niaga Kita` and bundle ID `com.niaga.kitaabadi.dms`. The earlier universal build was stopped for disk headroom and superseded by these successful targeted builds. |

No functional browser, Android/iOS UI, business workflow, E2E, UAT or full test suite was run. Project-scoped Gradle and Xcode intermediates were cleaned after preserving the Android APK evidence; no simulator/device data or other project caches were removed.
