# NKA Amendment — Sales Retail and Manifest

**Execution ID:** NKA-AMENDMENT-SALES-RETAIL-MANIFEST-001  
**Environment:** DEV; QA integration ran on an isolated database clone  
**Date:** 2026-12-11

## Summary

Added the `SALES_RETAIL` role while preserving `SALES` as the internal role for Sales Toko. The new role is branch-affiliated, uses the canonical transaction and manifest engines, records a retail source marker, and has no customer, visit, fee, BIOP, or return-processing permission. DEV account `retail@niagakitaabadi.com` was created through the employee API on branch TST1 with the Owner-provided password. Login and role context were verified.

Manifest returns are now entered as actual returned quantities by Warehouse. Reconciliation derives sold quantities from canonical transactions linked to that manifest and scoped to its employee, branch, and SKU. Return confirmation changes the manifest ledger only; it does not create stock movements.

## Implemented changes

- Migration `00024_sales_retail_manifest_return.sql`: role/permissions, nullable customer foreign key for direct sales, canonical `sales_source`, and actual-return confirmation metadata. Existing rows retain source `store`.
- Backend: direct Retail sales, authenticated branch/employee identity, fee exclusion for Retail personal scope, canonical manifest reconciliation, Warehouse return confirmation, Retail sync restrictions, and customer-free Retail sync bootstrap.
- Web and Expo: Retail role branding, navigation, direct-sale form, manifest, remittance, own reports, and fee-free presentation. Warehouse manifest screen accepts actual return quantities.
- OpenAPI, action/permission mapping, role decision documentation, and this implementation report were updated.

## Verification evidence

The machine-readable results are in [`sales-retail-manifest-dev-qa-20261211.json`](evidence/sales-retail-manifest-001/sales-retail-manifest-dev-qa-20261211.json).

| Area | Result |
|---|---|
| Migration | v24 applied successfully to the isolated QA clone, then DEV. Existing active branch/product counts and the existing sale row were preserved. |
| Backend | `go test ./internal/server -count=1` PASS after changes. |
| Web source | TypeScript no-emit PASS; Docker Web production build PASS; `https://nkadms.kmsit.localhost/` returned 200. |
| Android/iOS source bundles | TypeScript no-emit PASS; Expo Android export PASS; Expo iOS export PASS. Combined `--platform all` is not supported by current dependencies because `react-native-web` is absent; native exports do not require it. |
| Account | Canonical employee API returned 201; Retail login and `/auth/me` returned the expected `SALES_RETAIL` / TST1 context. Product, sales, manifest, dashboard, report, and remittance reads returned 200. Customer, visits, fee, BIOP, returns, and route endpoints returned 403. |
| Sync privacy | Retail bootstrap returned no customer entries. Customer offline sync was denied and created no customer row. Offline Retail sale applied; the same idempotency key returned `already_queued` and left one sale row. |
| Direct sale | QA clone recorded a sale with `customer_id IS NULL` and `sales_source='retail'`; canonical sale reduced branch inventory from 800 to 798 PCS and updated its linked manifest to carry 10 / sold 2 / remaining 8. |
| Carton + PCS | One stored-price carton plus two PCS was charged at Rp123.376 (Rp117.500 + 2 × Rp2.938); 42 PCS left branch stock and the manifest recorded 42 PCS sold. |
| Manifest return | Warehouse confirmation recorded 7 actual PCS returned against 8 expected; difference was 1 PCS. Stock stayed at 798 before and after return confirmation. |
| Warehouse assignment | Warehouse sales options included Sales Retail; Warehouse created a 1-carton + 2-PCS Retail manifest. Its employee and branch IDs matched; stock stayed at 600 PCS. |
| Fees/closing/remittance | QA Admin verified Retail transactions and closed the test business date. Fee calculation recorded 45 Retail PCS in branch volume and zero Retail personal fee rows. No active fee policy existed in the QA snapshot, so the branch fee amount was Rp0 there. Retail remittance creation returned 201. |
| Isolation | A Retail account on PST returned no TST1 sales/manifests; other-employee sale detail was not readable. Retail price-write attempt returned 403. |

## DEV account

- Username/email: `retail@niagakitaabadi.com`
- Role: `SALES_RETAIL`
- Branch: TST1 — Niaga Kita Abadi
- Employee code: `RETAIL-TST1-001`
- Password: the Owner-provided `[DEV password is stored outside Git]` (not stored in this report or evidence)

## IMP/CP impact

No new IMP or checkpoint was created. The amendment extends existing scope tracked by IMP-002 (role/RBAC), IMP-005 CP-046–047 (manifest/reconciliation), IMP-006 CP-056–062 (canonical sales and corrections), IMP-010 CP-121 (offline manifest/sync), and IMP-011 cross-platform UI/API mappings. Existing checkpoint statuses were retained; additional source-current evidence is appended to the related rows in `EXECUTION-CHECKPOINT-STATUS.csv`.

## Acceptance still open

The implementation and isolated backend scenarios are verified, but this is **not final acceptance**. Authenticated Sales Retail Manifest read-only UI was exercised against local DEV Web and Android Emulator on 2026-12-11: the page rendered, the create form opened, 26 active SKUs exposed carton and loose-PCS fields (52 numeric inputs in Web), and no browser/API errors or mutation occurred. Screenshots and hashes are in `evidence/sales-retail-manifest-001/retail-manifest-web-android-readonly-20261211.json`. iOS Simulator initially failed login because the manually maintained iOS target had an empty entitlement file and the app binary was unsigned. Added the keychain access group to `ios/nkadms/nkadms.entitlements`, rebuilt and installed a locally ad-hoc signed Debug simulator app, then authenticated Sales Retail and opened Manifest. XCUITest reports the manifest screen and 52 native quantity fields for 26 SKUs; screenshot and executable hash are in the read-only evidence JSON. The iOS repair is local simulator signing only. UI submission/return, offline interaction, and correction/history behavior on Retail-linked manifest sales remain open. The Web image and Android/iOS JavaScript bundles being built do not substitute for those acceptance tests. No production service was changed, and no commit, push, or production deployment was performed.
