# NKA-IMP-EXECUTION-001 — Codex Final Takeover

**Date:** 2026-12-04 (Asia/Jakarta)  
**Result:** implementation/acceptance remediation remains in progress. This report records verified progress and remaining work; it is not Owner acceptance.

## Current registers

The execution checkpoint register contains 162 checkpoints: **129 DONE, 33 PARTIAL**. Nine IMP groups (IMP-001–004 and IMP-006–009) have all their checkpoints marked DONE; IMP-005 also has all its checkpoints marked DONE, but this is not equivalent to passing every mapped verification gate. IMP-010 has 3 DONE / 12 PARTIAL, IMP-011 has 1 DONE / 13 PARTIAL, and IMP-012 has 9 DONE / 8 PARTIAL.

The 40 verification gates currently contain **27 PASS, 12 PARTIAL, 1 OPEN**. VG-040 remains OPEN and is reserved for the Owner. FAV closure is not complete; the Technical Finding Register remains authoritative for each finding. Do not infer acceptance from build results, API checks, or checkpoint completion alone.

## Work verified in this continuation

- Mobile app entry no longer waits indefinitely for SecureStore before showing login. Token lookup now routes to login on rejection or after a two-second timeout; successful lookup still routes to the session home. The login and index stack headers are hidden to preserve the logo-led login screen.
- Mobile TypeScript passed after the prior changes. Web TypeScript (`npm run lint -w @nka/web`), Go server/routing package tests, and Web production build also pass after the Central dashboard changes.
- Android x86_64 Release APK rebuilt from current source, contains `assets/index.android.bundle`, installed and launched in the API 37 emulator without Metro, and rendered the universal login form. Latest APK SHA-256: `b5cf5aa324fb3a15b9f954b4ef724dbfce5413d083aedce0d9a9ccdc6fa4b137`. Clean app data was cleared before verifying the login screen in evidence/codex-final/android-release-current-login-20261204.png. Local Release signing uses the project debug key; this is not production release signing.
- iOS Release simulator build rebuilt with embedded `main.jsbundle`, installed and launched on iPhone 17 Pro / iOS 26.5 without Metro, and rendered the universal login form. Latest bundle SHA-256: `7d741aeb28099ac3c55a95032fa6e1aac8da57c6eccfb6bfd4f6e0c5dc568591`. The simulator app data was cleared before verifying the login screen in evidence/codex-final/ios-release-current-login-20261204.png. This is simulator evidence, not a signed device/release archive.
- Safari opened `https://nkadms.kmsit.localhost`, authenticated as the Central DEV test account, and rendered the live Central dashboard. After rebuilding/recreating the Web DEV container, the vhost returned HTTP 200 and the Safari page reloaded the current dashboard bundle. At 1440px and 390px viewport widths, document widths were 1423px and 373px respectively (no horizontal overflow). This does not establish full mockup or business-flow acceptance.
- Android Release login submission against the local `http://10.0.2.2:19080` DEV URL returned “Network request failed”: cleartext is enabled only in the Android Debug manifest. A direct host-side DEV login check returned HTTP 200 for the supplied test account, confirming the account/API while leaving mobile Release login unverified. The Release networking policy was not weakened for this local test.
- A fresh Android Debug build from the current source, connected to Metro and DEV, completed the Central test-account login in the app (HTTP 200), loaded `/dashboard/central`, rendered the live branch and audit-activity widgets, then logged out successfully (HTTP 204). The current evidence is one role in Debug; it does not clear Android Release login or six-role acceptance.
- Mobile UI changes add role-specific dashboard metric cards and real central branch/activity data. Web Central dashboard now includes API-backed 12-month omzet/PCS, finalized fee, current inventory, category totals, branch share/top branches/map (for stored coordinates), activity, and operational alerts. OpenAPI documents the Central dashboard response. Safari DEV DOM checks at 1440px and 390px showed no horizontal overflow. The dashboard remains short of the six locked role mockups; target/agenda/map coordinates are unavailable in current DEV data.
- Mobile sync now runs when the authenticated home screen loads, in addition to the existing foreground-resume hook. Offline sync maps open server conflicts to local outbox conflict status by idempotency key; the full offline lifecycle remains unaccepted.
- API and Web DEV images were rebuilt locally. Running Web container image digest matched the newly built image (`sha256:39c8236b7099b5d9a09802481d252b6927a2e52f49946c34754bdece77d159cce`). Central API response includes the documented dashboard aggregates; Safari authenticated render showed the live widgets and data-aware empty states.
- The six-role API script initially exposed that the DEV Admin test account had SALES marked as its primary role despite also having the BRANCH_ADMIN assignment. In the local DEV database, the existing BRANCH_ADMIN assignment was made primary (no permissions or account were added). Re-running the API sweep returned the expected role, dashboard HTTP 200, and push-status HTTP 200 for all six accounts (`evidence/codex-final/six-role-api-20261204-121957.log`). Safari also authenticated and rendered the dashboard/menu for all six roles (`evidence/codex-final/web-six-role-runtime-20261204.log`). This verifies role login/dashboard rendering; FS-UI page/action coverage and mockup parity remain partial.
- Shared Web resource lists now map API fields to named domain columns instead of rendering raw JSON. Safari verified the populated customer row and the zero-product empty state at desktop/mobile widths. Pending sales verification lists now expose a confirmation-gated verify action for Central/Admin and invalidate the queue after success; Safari verified the empty state and role route, but no pending transaction existed to exercise the mutation (`evidence/codex-final/web-domain-list-20261204.log`, `web-verification-empty-20261204.log`). Web TypeScript/build and Go server/routing tests pass after these changes.
- DEV retry endpoint was re-tested from the rebuilt API image using disposable test rows: `failed` returned to `pending`, while `late_after_closing` remained unchanged. Rows were removed after the check. The DEV image health check returned HTTP 200; no production service was modified.
- Offline reconciliation now maps open server conflicts back to their local idempotency keys so the local outbox can display `conflict`. Sync now runs at authenticated home entry and app resume; this remains partial until the whole mobile lifecycle is exercised.

Screenshots and prior failed Debug launch evidence are in `evidence/codex-final/EVIDENCE-REGISTER.md` and its sibling files.

## Remaining implementation and acceptance work

- **IMP-010:** complete offline lifecycle tests, canonical conflict application and retry behavior only where the existing locked rules define the outcome. Late-after-closing treatment and conflict canonicalization remain partial where the business outcome is not specified. Do not invent an approval or correction policy.
- **IMP-011:** complete FS-UI-001–010 routes/forms/actions for all six roles on Web, Android, and iOS; compare every role dashboard to its locked mockup in light and dark modes. Web login and all six role dashboard/menu renders are verified; full page/action and visual/device acceptance is not. GPS/maps/KMSITRouting, camera/photo, biometrics, offline transitions, physical devices, and release signing remain separately unaccepted.
- **Design follow-up from the Central simulator check:** the mobile screen now renders the actual branch and recent-activity collections returned by the existing API, and its tab bar uses icons; it still lacks other locked dashboard panels, role-accurate mobile navigation labels, and mockup parity.
- **IMP-012:** close database/API contract, performance/security, notifications, operational monitoring, rollback/manual review, action-map coverage, and technical findings based on the existing requirements and accessible DEV evidence. Production credentials, external push providers, external policies, and Owner decisions remain external dependencies where applicable.
- Fee/BIOP/remittance/closing/return/manifest and correction reconciliation must be completed against current locked decisions and source data. Existing positive/negative fee adjustment tests do not resolve unspecified overpayment recovery.
- Web visual parity is not established by the login screenshot. Existing six-role mockups show richer dashboard regions and actions than the implemented screens. Visual Design Lock remains PARTIAL.

## Acceptance boundary

Keep VG-033, VG-034, and VG-035 PARTIAL: native standalone login runtime is verified, but the full role/workflow/device matrix and mockup parity are not. VG-040 remains OPEN for Owner acceptance. No commit, push, or production deployment was made.

## Targeted verification commands/results

| Check | Result |
| --- | --- |
| Mobile TypeScript (`npx tsc --noEmit -p apps/mobile/tsconfig.json`) | PASS |
| Android Release x86_64 current-source build and embedded bundle | PASS |
| Android API 37 emulator standalone launch to login | PASS; no Metro |
| Android Release login request to local HTTP DEV API | FAIL; cleartext blocked by Android Release network policy |
| DEV test account direct API login | PASS; HTTP 200 from host, does not prove mobile client login |
| DEV retry behavior: failed vs late_after_closing | PASS; failed requeued, late row retained, test data deleted |
| Android Debug in-app Central login/dashboard/logout | PASS; HTTP 200/HTTP 204, Metro + local DEV |
| iOS Release simulator build and embedded bundle | PASS |
| iPhone 17 Pro simulator standalone launch to login | PASS; no Metro |
| Safari local HTTPS vhost login render | PASS; login-only |
| Safari Central DEV dashboard after current Web image redeploy | PASS; dashboard content rendered, 1440px document width 1423px and 390px document width 373px |
| Six role and full business acceptance | NOT COMPLETE |
| Full locked mockup visual parity | NOT COMPLETE |
| VG-040 Owner acceptance | OPEN / Owner-only |

## Subsequent runtime and UX verification — 2026-12-04

This continuation supersedes the earlier “mobile login acceptance remains partial due no authenticated in-app run” statement for the tested Debug simulator paths only. Android API 37 x86_64 and iPhone 17 Pro Debug apps now authenticated as Branch Admin against DEV and rendered API-backed screens. Android dashboard data and iOS product data were captured under `evidence/codex-final/`. The earlier Release-app TLS failure remains applicable: the local `.localhost` certificate was rejected by iOS URLSession, so Release/physical-device trust is not accepted.

Safari also executed the finalized correction against a DEV-only TST1 test sale twice, verified the visible success state and consistent stored total/payment/stock/correction history. The QA sale and finalized daily closing remain in DEV as auditable test history because correction snapshots are append-only. The native correction forms have not been submitted on Android/iOS.

An iOS top safe-area wrapper was added to the central mobile dashboard after the simulator revealed the identity header underlapping the Dynamic Island. The updated iPhone screenshot shows the header below the safe area. Latest targeted checks: Web build PASS, mobile TypeScript PASS, Android Debug x86_64 build PASS, iOS Debug build PASS after `pod install`, API `/readyz` HTTP 200, and `git diff --check` PASS. Checkpoint statuses remain PARTIAL where other role/platform/UI actions are outstanding; this does not close IMP-011, FAVs, all VG gates or acceptance. VG-040 remains Owner-only.


## Continuation update — current local integration and dependency finding (2026-12-04)

- Rechecked Web/API DEV wiring after the mobile correction run: the HTTPS vhost serves the latest Vite bundle (SHA-256 `23f3b59cc9c4a33fa548a2fcbe39c72cb6b773a10b3e1d740b4780c234eca120`); vhost auth routing returns the expected unauthenticated 401 JSON, and direct DEV API `/readyz` returns HTTP 200 JSON. Safari authenticated correction E2E and Android/iOS Debug simulator auth/data rendering are recorded in `evidence/codex-final/final-correction-web-20261204.log`; Release and physical-device acceptance remain open.
- Mobile dashboard iOS safe-area fix is in `apps/mobile/src/dashboard/MobileDashboard.tsx`; iOS evidence confirms header clearance below Dynamic Island. Android app data and iOS simulator Keychain were cleared after tests.
- Removed the unused direct `query-string` dependency; Web production build, mobile TypeScript, and `git diff --check` pass. `npm audit` now reports 24 advisories (18 moderate, 5 high, 1 critical). npm's aggregate fix proposes Expo 58, a major jump from the tested Expo 52/RN 0.76 baseline; no cross-SDK upgrade was applied without compatible native validation. See the Technical Finding Register.
- Current checkpoint/gate counts were not promoted from PARTIAL on the basis of these targeted runs. This continuation remains progress evidence, not acceptance; VG-040 remains Owner-only.
