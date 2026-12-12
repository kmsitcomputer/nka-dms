# NKA-DMS Acceptance Procedure — VG-001–040

**Purpose:** Owner-only repeatable acceptance runbook for the existing 40 Verification Gates. This document supplies test steps and evidence fields; it does not mark a gate accepted. Owner runs business/UI/platform acceptance on an isolated DEV dataset. Codex technical completion is governed separately by `NKA-TECHNICAL-COMPLETION-001`; a VG remaining NOT RUN does not prevent a technically complete CP from being DONE. Do not use production data. Preserve the eight locked assets and the baseline requirements.

## Run controls

1. Record run ID, date/time, build commit/tree hash, API image ID, migration version, Web build hash, mobile build IDs, device/simulator versions, tester and environment URL.
2. Take a DEV database and media backup; verify its checksum. Restore into a uniquely named isolated database and media directory before destructive scenarios. Confirm test records are namespaced with the run ID.
3. Use one account per role, then a separate multi-role account. Record role, branch context and permission set for every action. Capture both allowed and denied results.
4. For each gate, store request/response or screen recording, relevant database before/after query, logs with secrets redacted, and test data IDs. Mark PASS only when every expected result below is observed. Mark PARTIAL for any untested criterion; BLOCKED only for a named external dependency; VG-040 is Owner-only.
5. Clean only run-scoped test data after preserving evidence. Repeat backup restore after the run and compare expected table/media counts and checksums.

## Gate procedures

| VG | Procedure and expected result | Evidence to retain |
|---|---|---|
| VG-001 | Compare HEAD to baseline `0145867b8e772cd9d6885e13f7e727a0dc86dea9`; verify all manifest entries and checksums; trace all 64 GAP and architecture/UI locks to CPs. No locked source changes. | `git status`, HEAD, manifest/checksum output, RTM coverage report. |
| VG-002 | Hash the eight registered visual assets before and after builds; verify Web, Android and iOS load the supplied official logo bytes. Compare each role screen with its locked mockup. | Hash output and screenshots for all three platforms. |
| VG-003 | Start DEV from a cleanly built current source; wait for migrations and health/readiness; exercise API, Web and mobile startup. Confirm DB/Redis and worker health. | Compose config/build logs, image IDs, migration version, health output. |
| VG-004 | Login with valid and invalid credentials; call `/me`, contexts, change context, refresh/session lifecycle and logout; verify revoked/expired sessions are denied. | Redacted HTTP traces, session rows before/after, audit rows. |
| VG-005 | Execute read/write actions for each of six roles and multi-role context; verify only registered actions pass and every forbidden action returns 403. Include direct API calls bypassing UI. | Permission matrix, HTTP status captures, registry revision. |
| VG-006 | Create records in two branches. Read, update, export, transfer and mutate inventory as each branch role; verify no cross-branch leakage and Central scope is correct. | Request traces and branch-keyed DB queries. |
| VG-007 | Create/update brand/category/product as authorized Central; create immediate and scheduled prices; search/list from all role contexts. Confirm inactive products and future prices behave by effective time. | API/UI captures and price/version rows. |
| VG-008 | Use SKUs with different PCS-per-carton values; verify canonical PCS storage and display of whole cartons plus remainder. Compare fee-volume conversion separately. | Inputs, rendered quantities and DB rows/calculation output. |
| VG-009 | Receive supplier stock at Central and Branch; verify quantity-only receipt, status lifecycle and one stock movement per confirmed receipt. | Receipt states, balances/movement ledger before/after. |
| VG-010 | Request/dispatch Central stock and partially/fully receive at a Branch. Dispatch reduces Central once; Branch changes only by accepted quantity; reject duplicate/invalid transitions. | Request, dispatch and receipt traces; both ledgers. |
| VG-011 | Exercise opening stock import, sale, receipt, distribution and return of manifest stock. Verify manifest itself does not mutate stock and no branch balance becomes negative. | Import preview/confirm file, movement ledger and balances. |
| VG-012 | Create, submit and confirm stock opname with carried manifest stock, discrepancy reason and damaged/lost adjustment. Verify repeated confirmation cannot double-apply. | Opname snapshots, status, movement ledger, retry response. |
| VG-013 | Create manifest, record carry/return/addition, verify and close. Confirm quantities are auditable and manifest actions do not alter inventory balances. | Manifest UI/API traces and unchanged balance query. |
| VG-014 | Create/edit/search/map customers with required fields and coordinates; all Sales of the same Branch can update them, other Branch cannot. | Form validation, API results, map capture, DB scope query. |
| VG-015 | Central transfers a customer between active branches; confirm new ownership, history, and old transaction branch remain unchanged. Verify non-Central denial. | Transfer before/after rows, history, permission response. |
| VG-016 | Call configured local routing gateway for car and motorcycle profiles, valid/invalid coordinates, coverage, auth/rate-limit and multi-stop optimization. Verify manual fallback and GPS warning behavior. | Redacted gateway traces, service health/coverage, route map. If contract/service unavailable, attach exact failure and keep BLOCKED. |
| VG-017 | Plan/start/complete route and check in/out at customers; test valid coordinates and out-of-radius reason. From a daily route stop, open POS and submit a sale for the preselected customer; complete the visit without a reason. A submitted sale in pending verification, verified or finalized status counts as an order. For a visit without a submitted sale, verify checkout is rejected without a reason, then submit a reason and verify it persists in visit history and performance aggregation. | Web/Android/iOS captures, POS customer prefill, visit API responses/rows, no-order reason persistence, report totals. |
| VG-018 | Run Canvassing and Taking Order using scheduled effective prices. Revise an owned transaction before finalization; another Sales user cannot view/edit it. | Transaction lifecycle, price version IDs, denied request. |
| VG-019 | Complete cash and bank-transfer payment at exact total; reject under/overpayment and unsupported methods. Verify attachments are optional and transaction requires full settlement. | Payment rows, UI validation, API response for each case. |
| VG-020 | Submit Mitra order, assign/claim once, verify order alone changes neither stock nor fee; realize it once as a paid sale and confirm both fee scopes see the sale. Test duplicate claim/realization. | Order states, idempotency responses, stock and fee source rows. |
| VG-021 | Queue pending sales, verify as Admin, revise as owning Sales before closing and verify invalidation; finalize closing only when eligible transactions are verified. | Before/after statuses, closing rows, denied/duplicate transitions. |
| VG-022 | As Branch Admin, correct a finalized sale without Central approval. Correct items, prices and payments with reason; verify original timestamp, before/after history, stock delta, omzet, both fee deltas, remittance/settlement impact and audit. Verify Sales cannot edit afterward and no permanent deletion exists. | Correction request, snapshots, movement, fee and settlement deltas, audit rows. Do not PASS if any financial effect is absent. |
| VG-023 | Configure versioned progressive fee tiers at start-of-day effective times. Test multiple SKUs, fractional cartons, tier boundaries, half-up rounding once per day, finalized fee immutability and historical rate. | Policy versions/tiers, independently calculated expected totals, stored daily results. |
| VG-024 | Pay Branch and Sales fees independently; attempt repeated/concurrent payout and payout after correction. Ensure no double payout and unpaid balances remain payable. | Concurrent request traces, payout rows, balance reconciliation. |
| VG-025 | Record, verify and reimburse BIOP including insufficient same-day funds/branch liability path. Confirm it does not change omzet or fees and cannot reimburse twice. | Expense/reimbursement rows, branch settlement math, duplicate attempt. |
| VG-026 | Seed financial accounts/opening balances; record daily Sales remittance and flexible partial Branch remittance. Reconcile omzet less verified BIOP and paid Sales fee; Branch fee remains separate. | Account and movement ledgers, allocation/reconciliation report and independent arithmetic. |
| VG-027 | Create and verify return; exchange replacement item. Confirm no refund, no omzet/fee reduction, and stock changes only for accepted returned/replacement goods as rules specify. | Return lifecycle, stock movements, unchanged sales/fee totals. |
| VG-028 | For each role, select periods/branch filters and compare dashboards, sales reports and Excel export with source SQL totals. Verify role-scoped access. | Screens, export workbook, independent SQL calculations. |
| VG-029 | Create/read/mark internal notifications and publish/consume announcement. On configured devices, exercise FCM/APNs token lifecycle and delivery; record provider rejection without inventing credentials. | Notification rows, push provider response and device screenshots. |
| VG-030 | Disconnect network; create customer, visit, manifest, sale, BIOP and return drafts on mobile. Reconnect and retry. Verify payload retention, no duplicate effects, Admin resolution of stock conflicts and late sync after closing through historical correction. | Offline/online screen recording, local outbox, sync requests, server entities and audit. |
| VG-031 | Submit concurrent identical idempotency keys for sale, sync, fee payout and BIOP reimbursement; test conflicting payloads and conflict resolution. Exactly one financial/stock effect must occur. | Load script, response set, DB unique rows and stock/financial deltas. |
| VG-032 | On supported Web browsers, sign in as all six roles; traverse every FS-UI-001–010 page/action, validation, search/filter/pagination, empty/error/loading state, theme and responsive breakpoint. No dead controls or raw JSON. | Browser/version matrix, role/action checklist, screenshots/video, console/network logs. |
| VG-033 | Install current Android development build on emulator and supported physical device; test all six role workflows, camera/gallery/GPS/biometric permissions, lifecycle, offline sync and API reconnect. Separately record release AAB/signing readiness. | APK/build hash, device matrix, screen recordings, permission traces. |
| VG-034 | Install current iOS development build on simulator and supported physical device; test the same six roles, camera/gallery/GPS/biometric permissions, lifecycle, offline sync and reconnect. Separately record release signing/archive readiness. | Xcode build ID, simulator/device matrix, screen recordings, permission traces. |
| VG-035 | Compare every locked role screen across Web/Android/iOS with eight source assets, colors, layout, icons, light/dark mode and responsive behavior. | Annotated side-by-side captures and asset hashes. |
| VG-036 | Run dependency/security review, auth/RBAC/branch negative cases, input/size limits, headers/CORS, SQL constraints, concurrency and agreed performance workload. No secrets in repository/logs. | Tool versions, reports, representative traces, latency/error percentiles. |
| VG-037 | Create DEV database and media backup; verify format/checksum; restore both into isolated targets; compare table/media counts and sample content; run application read/write checks against restored targets. | Commands, archive checksums, target names, counts, successful cleanup. |
| VG-038 | Follow install/configuration, backup/restore, rollback and incident procedures in DEV; verify six role manuals against actual screens and current APIs. | Timed rehearsal log, rollback result, manual/page review checklist. |
| VG-039 | Re-evaluate FAV-T01–T12 against actual tests: routing, offline conflict/late sync, fee/BIOP duplication, correction, customer transfer, permission, DDL/OpenAPI constraints, asset identity, backup/restore. Close each only with direct evidence. | Finding-by-finding evidence links and updated status; do not reconstruct unavailable gate definitions. |
| VG-040 | Owner reviews the complete evidence set and issues final acceptance explicitly. | Owner decision record. This gate is not executable by the implementation agent. |

## Per-gate result record

For each gate, copy this record into the execution evidence log:

```text
VG: 
CPs: 
Run ID / timestamp / tester: 
Environment / build and image identifiers: 
Scenario and preconditions: 
Command or UI steps: 
Expected result: 
Actual result: 
Evidence paths/links: 
Status (PASS / PARTIAL / BLOCKED / NOT RUN / OPEN): 
Failure or remaining criterion: 
```

Human final acceptance (VG-040) and production deployment authorization remain separate from technical PASS results.
