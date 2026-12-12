# Technical source audit — 2026-12-11

This record applies the Owner's Technical Completion DoD. It records implementation/source/build evidence only; it does not claim Owner functional acceptance or VG PASS.

## Mobile camera, gallery, GPS and permissions

- `apps/mobile/src/native/fieldTools.ts` implements native camera permission request, native camera capture, simulator-specific camera-unavailable messaging, persistent document-directory photo copies, gallery/document-picker selection, foreground GPS permission and current-position capture with a bounded timeout, plus enrolled-biometric checks.
- `apps/mobile/app.config.ts` declares Expo Camera, Image Picker, Location and Local Authentication plugins with camera/photo/location usage descriptions. iOS `Info.plist` contains the camera and photo-library usage descriptions; native Android manifest/config is generated through the Expo plugins.
- Camera and GPS/photos use existing canonical app flows; no new business API or scope was added. Device camera capture remains an Owner/device acceptance item.

## Biometric session gate

- `apps/mobile/src/native/biometric.ts` offers optional enrollment after password login, stores the opt-in in SecureStore, and calls the native Local Authentication API before rendering an existing authenticated session.
- `apps/mobile/app/_layout.tsx` gates the authenticated app and background sync until biometric authentication succeeds; the user can retry or clear the local token and return to password login.
- `apps/mobile/app/login.tsx` keeps password authentication canonical and treats the biometric offer as optional. Mobile TypeScript and both Expo platform bundle exports passed after this change. No biometric UI or enrolled-device acceptance is claimed.

## DB integrity source

- DEV's schema-only export and physical ERD are in `doc/04-DATABASE/generated/` and `doc/04-DATABASE/NKA-PHYSICAL-ERD-001.md`.
- Application migration/source scan records FK, PK, unique/check constraints, row-lock/idempotency and transaction patterns. Focused existing DB/media integrity evidence remains under `evidence/codex-final/cp148-postgres-constraints-concurrency.log` and `evidence/qwen-final/media-photo-idempotency-20261206.json`.
- This is not a claim that every business write path has undergone exhaustive concurrency or Owner workflow acceptance.

## Metrics and readiness endpoints

- `apps/api/internal/server/server.go` mounts `/healthz` and `/readyz`; `apps/api/internal/server/handlers_platform.go` mounts `/system/metrics` and `/system/metrics/prometheus` and configures FCM/APNs providers from server configuration. API `go build ./...` and `go vet ./...` passed.
- No external push-provider delivery or production monitoring configuration is claimed; provider credentials and Owner environment are separate from compiling the implementation.

## Source menu inventory

- `UI-MENU-SOURCE-MAP.csv` is generated from `apps/web/src/config/roleMenusStructured.ts`, `apps/web/src/App.tsx`, and `apps/mobile/app/(tabs)/more.tsx`.
- 191 entries resolve to current source references: 93 Web and 98 Android/iOS entries covering seven roles. During this audit, native routes for company profile, audit/backup, stock distribution and supplier/receiving were added to bring those existing Web capabilities into mobile role menus. This inventory covers menu-to-source navigation only; remaining action-level gaps are listed in `FUNCTIONAL-UI-ACTION-MAP.md` and CP-132/133/134/145/161.

## iOS native build attempt

- An iOS Simulator build with signing disabled was stopped at 488 MiB free disk while compiling universal React Native dependencies. Its interrupted NKA-DMS DerivedData `Build` cache was removed; no simulator data was touched. The retry targets the booted ARM64 simulator architecture with ad-hoc simulator signing; its result is recorded separately when complete.


## Native display-name follow-up — 2026-12-11

The initial universal iOS build attempt noted above was stopped to protect free disk. It was superseded by successful current-source Debug simulator builds for both iOS workspaces using x86_64, and successful Android Debug builds for both native project paths. Built artifacts report `Niaga Kita` and the canonical unchanged identifier `com.niaga.kitaabadi.dms`. See `mobile-app-name-20261211.json`; no app was installed or launched.

## OpenAPI response coverage follow-up — 2026-12-12

The 62 missing-success-content rows in `openapi-success-response-schema-gaps-20261211.json` have been remediated with response schemas inferred from canonical handlers. Rechecking all 62 shows 0 missing. The complete contract currently has 199 successful response entries with content declared (including explicit empty content for the intentional 204 logout response), 139 component schemas, and 0 route-method pairs missing per the repository checker (160 source route-method pairs, 196 operations in the contract). Redocly CLI 2.91.0 lint passes with 0 errors and 3 warnings: `info-license` plus two ambiguous product photo/brand/category paths. Static contract coverage is not equivalent to runtime payload assertions for every API and does not close all FAV-T10 DB concurrency work. See `openapi-success-schema-remediation-20261212.json` and `openapi-redocly-lint-20261212.log`.

## Warehouse account password reset — 2026-12-12

At Owner request, used the canonical DEV Central employee password-reset API for `warehouse@niagakitaabadi.com`. The API returned HTTP 200 and `mustChangePassword=true`; a subsequent DEV login using the requested password returned HTTP 200. Credential values and access tokens are not stored in evidence. No production service was contacted. Evidence: `evidence/imp011/cp132-password-change/warehouse-password-reset-20261212.json`.

## UI source trace follow-up — 2026-12-12

Generated `FUNCTIONAL-UI-ACTION-TRACE.csv` resolves all 191 menu destinations (Web and shared Android/iOS) to current source and includes 1,048 API call-site traces (986 direct `apiFetch`/`fetch`, 62 imported shared API helpers) with method and endpoint expression. Call sites match 39 API mount middleware source lines used by the screens; permission requirement is taken from the mount and role grant overlap from `ACTION-LEVEL-PERMISSION-REGISTRY.md`. 843 distinct platform-role-method-endpoint combinations (152 distinct method/endpoint templates before role/platform expansion) are represented across the call sites. No menu screen or API call site is unresolved. This is static inventory: it does not map calls to individual visible controls, expand 354 interpolated call-site expressions (72 distinct endpoint templates), establish conditional role reachability, or prove handler-specific resource scope and runtime behavior. See `evidence/technical-completion-001/ui-action-trace-20261212.json`; CP-161 remains PARTIAL for these uncovered dimensions.

## Dependency advisory triage — 2026-12-12

A local `npm audit` and `npm audit --omit=dev` both report 44 advisories (36 moderate, 7 high, 1 critical). High/critical packages include `tar` (critical), `@expo/cli`, `@xmldom/xmldom`, `cacache`, `decode-uri-component`, `image-size`, `postcss`, and direct `query-string`. npm proposes an Expo 58.1.x major upgrade and `query-string` 10.0.1 major upgrade for key findings. These were not applied because the repository is locked to Expo 52 / React Native 0.76 and such a dependency migration needs compatibility work. The advisory list is a dependency risk signal, not proof of runtime exploitability. Full counts, ranges, proposals, and input hashes: `npm-audit-triage-20261212.json`. No manifest or lockfile was changed for this audit; production was untouched.
