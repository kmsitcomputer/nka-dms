# NKA-DMS — IMP-010 Final Integrated Remediation & Acceptance

**Execution date:** 8–9 December 2026  
**Environment:** Development and disposable cloned DEV only  
**Verdict:** **PARTIAL** — current register has 12/15 IMP-010 checkpoints DONE; CP-125, CP-127 and CP-129 remain PARTIAL.

## 1. Executive summary

The current Go API source was rebuilt into the DEV API image and verified in the running container by binary SHA-256. A separate disposable database clone and isolated media volume were used for mutable QA scenarios. No production service or production data was touched. Current-source API tests/vet/build passed. The integrated run added native iOS offline GPS visit, retry/restart recovery, gallery photo persistence and upload evidence, plus a cloned-DEV late-sale correction scenario.

The evidence does not support claiming IMP-010 PASS. CP-122 is DONE following the Owner's confirmation that offline radius validation and visit synchronization work, backed by the already-recorded Android/iOS visit evidence. No CP-122 test was repeated. CP-125, CP-127 and CP-129 remain PARTIAL for the specific gaps listed below. VG-030 remains PARTIAL; FAV-T04 is PASS for CP-130. The Owner-only VG-040 is unchanged.

## 2. Baseline and latest status

The baseline registry had 10/15 IMP-010 checkpoints DONE and five PARTIAL. Subsequent evidence closed CP-119 and CP-130; Owner confirmation closed CP-122 without rerunning its tests. The current register has 12/15 DONE and three PARTIAL (CP-125, CP-127 and CP-129). No checkpoint was promoted on build success alone. The current totals are based on the registry, not the target forecast in the mandate.

## 3. Existing evidence reused

No duplicate acceptance run was performed for CP-119, CP-022 or CP-028. CP-119 Owner confirmation and the previous Android Sales GPS/map/routing, Android gallery sync, customer/sale sync, late-record retention, OpenAPI, and conflict-status evidence were reused as dependencies. Existing routing geometry and map rendering evidence remains valid and was not rerun.

## 4. Remediation and source-current runtime

- Rebuilt Linux API binary from current Go source. SHA-256: `029c7ca5912558a29598eb0873ab32e4fa53dfb725437fa38a0beaf3152c8d04`.
- Recreated only DEV `docker-api-1` from the current binary; the running `/app/nka-api` hash matched `029c7ca5912558a29598eb0873ab32e4fa53dfb725437fa38a0beaf3152c8d04` and `/healthz` returned `{"data":{"status":"ok"}}`. The first primary-DEV probe used an unsupported `email` JSON field and received HTTP 401. The documented `username` field (with the same authorized Sales email value) then authenticated successfully; primary-DEV sync bootstrap returned HTTP 200, the existing 100 m radius, 26 products and one customer. No business records were changed.
- Created isolated `nka_imp010_test` DB clone and dedicated `nka_imp010_media` volume for QA writes.
- Fixed PostgreSQL type inference in the late correction JSON snapshot by explicitly casting sync outbox UUID to text. The first attempt rolled back atomically; retry of the same conflict succeeded.
- Fixed offline photo audit entity resolution to use `id` or `fileId`; added focused tests for both fields and the nil case.
- Updated sync-conflict OpenAPI response to describe the existing `corrected` result and required reason.
- Verification: `go test ./internal/server ./internal/syncpolicy ./internal/inventory`, `go vet ./internal/server ./internal/syncpolicy`, and current-source Linux API build passed. Normal Dockerfile build could not download Go 1.26 because the upstream toolchain endpoint timed out; the DEV image was built from the verified locally compiled binary instead.
- Final scoped recheck after this evidence/register update: the same Go tests and vet passed, mobile `tsc --noEmit -p apps/mobile/tsconfig.json` passed, the added evidence JSON parsed successfully, and `git diff --check` passed.

## 5. CP-122 — Offline GPS and visit

**Result: DONE (Owner-confirmed 9 December 2026).**

The Owner confirmed offline radius validation and visit synchronization work and asked that the existing proof be accepted without another test. Existing Web/Android map evidence, Android offline radius enforcement (no-reason visit rejected; reason-bearing visit queued locally), Android visit persistence/reconnect and server-applied evidence, and iOS visit reconnect/server-applied evidence are retained. The Owner also supplied an iOS screenshot showing visit entries marked `synced` / `server: applied`; that screenshot is recorded as UI evidence, not represented as a newly run test. The confirmation is recorded in `evidence/imp010-final/cp122-owner-confirmation-20261209.json`.

The existing DEV GPS-radius setting is 100 m. The cloned-DEV boundary scenario observed 552.95 m: without a reason it returned `GPS_REASON_REQUIRED` and inserted no visit; with a reason it applied one visit and persisted the warning reason. No new radius policy or GPS freshness threshold was introduced. CP-122 tests were not repeated after the Owner's confirmation.

## 6. CP-125 — Synchronization engine

**Result: PARTIAL.**

iOS visit and photo records persisted locally during API outage and synchronized after reconnect; server returned applied and the device state updated. Existing Android customer/sale/manifest/gallery evidence and CP-119 confirmation were reused.

**Verified foreground recovery:** A source-current iOS Release Simulator Sales flow exercises native SQLite BIOP end-to-end: the disposable category loaded from clone bootstrap; with only the clone API stopped the UI showed `biop · pending`, queue count 1 and attempts 0; after restoring the API and tapping foreground sync the UI showed `biop · synced / server: applied`, one sent and zero failed. Evidence: `evidence/imp010-final/cp125-biop-offline-replay-cloned-dev-20261209.json` and its screenshots. On Android API 37, a BIOP queued while offline survived app termination. After connectivity was restored, the app was kept headless and JobScheduler was triggered; the current Release binary completed `sent=1 failed=0 conflicts=0`, clone API push returned 202 and changes returned 200, and clone DB confirmed exact `CP125_BG_ONLY_DIAG_2115` Rp42,000 expense, `applied` outbox and matching `biop.offline_applied` audit. The UI showed server-applied status. Evidence: `evidence/imp010-final/cp125-android-headless-biop-applied-20261209.json` and `cp125-android-background-biop-applied-20261209.png`. This proves the Android headless BIOP application path. Owner confirmation on 2026-12-10 additionally covers Android automatic Sales retry without reopening, all offline data types and dependency order, offline data retention, manual retry, app-reopen recovery, lost photo response, duplicate prevention, and BIOP/Sales recovery after server outage. The attestation is recorded in `evidence/imp010-final/cp125-cp127-owner-acceptance-20261210.json`; the Android scenarios are accepted without rerun. Existing customer, sale, manifest, visit, return and photo evidence is retained. The remaining CP-125 gap is OS-scheduled iOS background execution, which is restricted in Simulator and has no signed physical iPhone available. Do not repeat accepted visit/photo flows.

## 7. CP-127 — Retry and recovery

**Result: PARTIAL.**

On iOS, an offline visit remained pending after a failed request, survived app termination/relaunch, then synchronized when the cloned API returned. On Android, one visit remained pending/attempts 0 while the clone API was stopped; after force-stop/relaunch and reconnect it became synced/server applied/attempt 1. The clone DB held one outbox record and one visit. Both platform scenarios verify no loss or duplicate for this visit path. A separate Android API 37 Sales run now verifies BIOP foreground retry: Rp43,210 was locally queued with API off, manual sync displayed `Network request failed` while preserving the item, and after the isolated clone API returned the app reported 1 sent/0 failed. Clone API recorded bootstrap 200, push 202, changes 200; clone DB confirmed exactly one pending-review BIOP, applied outbox and matching audit. See `evidence/imp010-final/cp127-biop-android-outage-retry-20261209.json` and the three linked screenshots. Visit/photo evidence was not rerun.

**Owner-confirmed Android coverage:** The Owner reports successful Android tests for automatic Sales retry without reopening, all data types/dependency order, offline retention, manual retry, app-reopen recovery, lost photo response, duplicate prevention, and BIOP/Sales after server outage. The attestation is recorded in `evidence/imp010-final/cp125-cp127-owner-acceptance-20261210.json`; these scenarios are not rerun. Source-current cloned-DEV response-lost-after-commit evidence for visit, return, customer, manifest, sale, BIOP and photo remains linked in the `cp127-*-response-lost-after-commit-20261209.json` files. Remaining CP-127 gap: OS-scheduled iOS background execution is restricted in Simulator and no signed physical iPhone is available. Existing iOS and Android visit/photo evidence remains accepted; do not repeat those flows.

## 8. CP-129 — Offline photo synchronization

**Result: PARTIAL.**

On iOS, gallery selection while offline produced a persistent local photo outbox row. The local file survived app restart (1,811,343 bytes, SHA-256 `7730cffc0ce2c357c083903f3c22605d467880aa10d0601b40aca8af1b93320c`). Reconnect uploaded and applied a server file with matching byte count/hash. After the audit ID fix, a separate authenticated source-current API run returned upload 201 and photo push 202/applied; audit entity type/id matched the returned file ID and isolated media hash was verified. On Android, in-app CameraView/CameraX now opens reliably after checking permission state without requesting already-granted permission again. A synthetic AVD image was captured; one pending photo row and a permanent document-directory JPEG (19,523 bytes, SHA-256 `5dc9a07e8c6d41c2d16d5e3194d8be431cd63aa303280ddb86fe6f3fa4e9cf70`) survived force-stop/relaunch with network disabled. Existing Android gallery acceptance was reused.

**Open:** Android camera capture, persistent offline queueing, reconnect, canonical server application, audit and file/blob hash match are verified on the isolated cloned DEV; Android UI also displayed `photo · synced` / `server: applied`. iOS gallery offline persistence/reconnect/hash evidence and the Owner-provided iOS screenshot showing `photo · synced` / `server: applied` are retained. The Owner confirmed Android and iOS photo flows and sync already work; these paths must not be repeated. Remaining CP-129 gaps are physical iPhone camera capture (no attached physical iPhone/signing identity) and OS-triggered background retry (tracked with CP-125). Evidence: `evidence/imp010-final/cp129-android-camera-reconnect-server-applied-20261209.json`, `cp129-android-reconnect-ui-server-applied-20261209.json`, `cp129-ios-photo-sync-runtime-20261208.json`, `owner-ios-visit-photo-sync-ui-20261209.json`, `cp129-ios-physical-camera-remediation-20261209.json`, and `cp129-ios-camera-startup-recovery-20261209.json`.

## 9. CP-130 — Synchronization after closing

**Result: DONE.**

On the disposable DEV clone, a late transaction dated 5 December 2026 was initially retained as `late_after_closing`; Admin resolution returned `corrected/applied`. The sale retained its original transaction date and historical price. The existing closing stayed `finalized`. Stock changed 240 → 192 PCS, original-date omzet became Rp246,000, Sales progressive fee changed Rp0 → Rp300, Branch progressive fee changed Rp0 → Rp300 across the QA tier boundary, and the remittance preview showed Rp246,000 additional obligation. Audit actions `transaction.late_corrected` and `sync.late_sale_corrected` were recorded. Same-key replay returned `already_queued`; duplicate sale count stayed one.

| Komponen | Baseline terukur sebelum correction (closing sudah finalized) | Setelah late correction | Expected / verified |
|---|---:|---:|---:|---|
| Stok (PCS) | 240 | 192 | -48 once |
| Omzet tanggal asli | Rp0 untuk fixture QA | Rp246.000 | Original date, once |
| Fee Sales | Rp0 untuk fixture QA | Rp300 | Daily progressive recomputation |
| Fee Cabang | Rp0 untuk fixture QA | Rp300 | Independent daily progressive recomputation |
| Setoran/remittance | No prior payment fixture in the first scenario | Rp246.000 obligation preview | Paid-adjustment scenario separately verified below |
| Jumlah transaksi | 0 untuk fixture QA | 1 | One finalized sale |
| Audit record | No correction audit for this fixture | 2 correction/sync actions | Actor/reason captured |

A second isolated-clone scenario used a finalized Dec 5 closing and a verified Rp123,000 branch remittance. After a late Rp123,000 sale was accepted through canonical correction, preview totals changed from omzet/obligation Rp123,000 and outstanding Rp0 to omzet/obligation Rp246,000 and outstanding Rp123,000; verified remittance remained Rp123,000. Assertions confirmed the verified history was unchanged and outstanding equals obligation less paid. Evidence: `evidence/imp010-final/cp130-paid-remittance-adjustment-20261209.json`. The disposable clone was restored from its pre-test snapshot; primary DEV and production were untouched. Together with the correction/stock/fee/audit evidence above, CP-130 is DONE and FAV-T04 is PASS.

Evidence: `evidence/imp010-final/cp130-late-correction-cloned-dev-20261208.json`.

## 10. FAV-T04

The Owner’s 12-point decision is already recorded in `doc/01-BUSINESS/NKA-LOCKED-DECISION-REGISTER.md`; no re-approval was requested. The original finding that the policy was undefined is superseded. The canonical workflow now preserves closing/date/price and reconciles stock, turnover, daily Sales/Branch fee, remittance preview, audit and idempotency. FAV-T04 is PASS: the previously-paid setoran branch and numeric before/after correction reconciliation are now verified in isolated cloned DEV; see the CP-130 evidence files.

## 11. Android and iOS matrix

| Scenario | Android | iOS |
|---|---|---|
| Map/routing | Existing targeted Release evidence reused | Existing current-source route evidence reused |
| Native offline visit/reconnect | PASS on current-source Release AVD; durable queue survived process restart and applied once | PASS on iPhone 17 Pro Simulator |
| Outside-radius reason enforcement | PASS for source-current offline cached-radius UI and reason-bearing SQLite queue; evidence `cp122-android-offline-radius-ui-20261208.json` | Server validation/reason override PASS on cloned DEV; native cached-radius UI remains unverified |
| Persistent retry through app restart | PASS for visit queue; one attempt applied | PASS for visit queue |
| Gallery offline photo/reconnect | Existing Android gallery PASS reused | PASS, bytes/hash verified |
| Camera-origin offline photo | Capture, persistent local queue, reconnect and server-applied UI verified | Photo sync evidence retained; physical camera requires an attached iPhone |

## 12. Database and financial integrity

All write scenarios used only cloned DEV data and an isolated media volume. CP-130 database checks found one sale and one stock movement for the idempotency key, unchanged finalized closing, original date/price version, correct daily aggregate, distinct Sales and Branch fee adjustments, and two audit actions. The failed SQL inference attempt rolled back before the corrected retry. No production or primary DEV business records were used for these QA writes.

## 13. Fixture cleanup

Evidence files are retained under `doc/13-AUDIT-VERIFICATION/evidence/imp010-final/`. After evidence capture, all four isolated QA sets were removed: `nka-imp010-test-api` / `nka_imp010_test` / `nka_imp010_media`, `nka-imp010-android-api` / `nka_imp010_androidqa` / `nka_imp010_android_media`, the camera follow-up `nka-imp010-cam-api` / `nka_imp010_camqa` / `nka_imp010_cam_media`, and the radius follow-up `nka-imp010-radius-api` / `nka_imp010_radiusqa` / `nka_imp010_radius_media`. Android QA app local data was cleared after evidence capture. Verification returned no matching QA container, database or volume, and primary DEV `/healthz` remained HTTP 200. Clone and primary DEV authenticated bootstrap both returned the existing 100 m radius. The initial HTTP 401 was caused by the probe using the wrong JSON field and is superseded by the corrected HTTP 200 login/bootstrap recorded in `cp122-primary-dev-current-api-20261208.json`. Production and primary DEV business data/media were untouched. Evidence: `evidence/imp010-final/fixture-cleanup-20261208.json`.

## 14. Changed files

- API: `apps/api/internal/server/handlers_platform.go`, focused sync audit tests, late correction implementation/tests, OpenAPI sync contract.
- Mobile: offline timestamp/conflict resolution source touched by this execution context; current iOS Release evidence recorded.
- Registers: execution checkpoint CSV, verification gates CSV, technical finding register, evidence register, locked decision record, and documentation manifest/checksums.
- New evidence and this integrated report: `doc/13-AUDIT-VERIFICATION/evidence/imp010-final/` and this file.

## 15. Registry reconciliation

The current execution checkpoint register records CP-122 DONE (Owner-confirmed) and CP-125/127/129 PARTIAL. On 2026-12-10, the Owner confirmed the listed Android synchronization/retry/recovery scenarios in `evidence/imp010-final/cp125-cp127-owner-acceptance-20261210.json`; these close the corresponding Android evidence gaps without rerun. CP-125/127 remain PARTIAL only for OS-scheduled iOS background execution, which cannot be exercised in the current Simulator environment. The 162-checkpoint registry remains authoritative for counts. FAV-T04 is PASS for CP-130 scope. VG-030 remains PARTIAL and VG-040 remains OPEN and Owner-controlled.

## 16. Remaining blockers

- Cross-platform entity/dependency and OS background lifecycle coverage.
- Broader retry/recovery lifecycle coverage beyond the already-proven response-loss-after-commit visit replay and existing conflict-resolution/status evidence.
- iOS physical-camera capture remains unverified. Current environment check reports no attached iPhone and zero valid code-signing identities. Android camera capture and Android/iOS photo sync are already evidenced and must not be repeated. OS-triggered background retry remains unverified.

## 17. Final verdict

**IMP-010: PARTIAL.** Implementation work completed in this execution is evidenced; acceptance cannot be marked PASS/DONE while the above criteria remain unproven. IMP-011/012 progress is tracked separately in the current execution checkpoint register. No production deployment, commit or push was performed.
