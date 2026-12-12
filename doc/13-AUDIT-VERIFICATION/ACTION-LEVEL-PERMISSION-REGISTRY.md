# Action-level Permission Registry — implementation mapping

This registry records the permissions seeded in `database/migrations/00002_permissions_seed.sql` and the handlers mounted by `apps/api/internal/server/server.go`. Central bypass is implemented by `rbac.Require`. Multi-role sessions union the permissions for the user's assigned roles; `roleCode` remains the selected primary context and role-only checks still apply where specified.

## Role grants from the current seed

| Role | Seeded permission codes |
|---|---|
| CENTRAL | All permission codes in the seed. |
| BRANCH_OWNER | `branch.read`, `user.read`, `user.write`, `product.read`, `inventory.read`, `inventory.write`, `customer.read`, `customer.write`, `sales.read`, `sales.write`, `mitra.order`, `verify.transactions`, `closing.finalize`, `correction.write`, `fee.configure`, `fee.payout`, `biop.read`, `biop.write`, `finance.read`, `finance.write`, `report.read`, `sync.resolve`. |
| BRANCH_ADMIN | Same seed grants as BRANCH_OWNER. |
| WAREHOUSE | `product.read`, `inventory.read`, `inventory.write`, `customer.read`, `sales.read`, `report.read`. |
| SALES | `customer.read`, `customer.write`, `sales.read`, `sales.write`, `sales.own`, `mitra.order`, `product.read`, `biop.read`, `biop.write`, `report.read`. |
| SALES_RETAIL | `sales.read`, `sales.write`, `sales.own`, `product.read`, `report.read`. No customer, visit, fee, BIOP, reimbursement, or return-processing permission. |
| PARTNER | `customer.read`, `product.read`, `mitra.order`, `report.read`. |

## Mounted action map

| API actions | Permission check | Additional handler scope |
|---|---|---|
| `GET /company` | `company.read` | Central only by seed. |
| `PUT /company` | `company.write` | Central only by seed. |
| `GET /branches` and branch profile reads | `branch.read` | Branch handlers apply branch scope; Central has global scope. |
| Branch/profile writes | `branch.write` | Central or selected branch scope in the handler. |
| Employee and role reads | `user.read` | Branch/role scope in handler where implemented. |
| Employee and role writes | `user.write` | Branch/role scope in handler where implemented. |
| `GET/PATCH /auth/profile` and `POST /auth/password/change` | Authenticated session | Self-only profile fields (full name, email, phone); password change verifies the current password; username, role and branch placement remain administrator-managed. |
| `POST /employees/{id}/transfer` | `user.write` and `roleCode=CENTRAL` | Pusat-only transfer; active destination branch required; branch role scopes and employee history update in one transaction. The employee page exposes this action for Sales Toko. |
| Product reads/search/catalog | `product.read` | Active/effective product rules in handler. |
| Product writes and photo actions | `product.write` | Central seed grant only. |
| Price reads | `product.read` | Effective price selection in handler. |
| `GET /pricing/versions?productId={uuid}` | `product.read` | Returns at most 200 stored versions for that product, newest effective date first, including future-effective rows; no writes. |
| Price writes/versioning | `pricing.write` | Central seed grant only. |
| Supplier, receipt, distribution, stock, opname, adjustment and manifest reads | `inventory.read` | Branch scope is applied by the individual handlers. |
| Supplier, receipt, distribution, stock, opname, adjustment and manifest writes | `inventory.write` | Branch and lifecycle checks are applied by the individual handlers. |
| Customer list/search/map/detail | `customer.read` | Non-Central access is branch scoped. |
| Customer create/update | `customer.write` | Non-Central access is branch scoped. |
| Customer reassignment | `customer.write` plus `roleCode=CENTRAL` | Handler records source/target branch history transactionally. |
| Route/visit reads | `sales.read` or `sales.own` | Existing handlers apply employee/branch scope where implemented. |
| Route/visit writes | `sales.write` or `sales.own` | Existing handlers apply employee/branch scope where implemented. |
| Route template create/list/generate/deactivate | `sales.write` or `sales.read` | Sales employee owns templates; branch and employee scope checked; generation is weekday checked and idempotent. |
| Visit check-in/out and history | `sales.own` and applicable `sales.write` | Customer/employee branch scope; Central-configured GPS radius; outside-radius reason required while visit remains allowed. |
| Sales transaction reads | `sales.read` or `sales.own` | Sales sees own transactions; non-Central branch roles see their branch. |
| Sales transaction create/revise | `sales.write` | Sales ownership, pre-finalization and payment/stock rules are checked in handler. |
| Sales Retail transaction and sync | `sales.write` / `sales.own` plus `roleCode=SALES_RETAIL` | Branch/employee are server-derived; customerId is forbidden; retail source is server-derived; sync bootstrap omits customers; only sale, manifest and proof-photo entities can sync. Per-entity role/permission guards run before enqueue for every role; Partner bootstrap is limited to its own linked customer, and its outbox may only contain its own return request. |
| Transaction verification | `verify.transactions` | Handler limits to pending transaction in actor's branch (Central global). |
| Final transaction correction | `correction.write` plus `roleCode=BRANCH_ADMIN` or `CENTRAL` | Requires finalized state, a reason, complete replacement items/payments and commits before/after history, stock delta, original-day Sales/Branch fee delta ledger, and unpaid fee result refresh atomically. Paid fee payouts remain unchanged; signed historical adjustment is retained. |
| Partner order actions | `mitra.order` | Claim/realization ownership and state checks are in handler. |
| Pending verification actions | `verify.transactions` | Admin lifecycle checks are in handler. |
| Daily closing preview/finalize | `closing.finalize` | Branch required; closing date/state is checked. |
| Fee policy reads/version writes | `fee.configure` | Central can bind a branch policy and a branch or individual-Sales policy; individual Sales policies are Central-only and tied to the employee's active branch. Branch Owner is forced to its active branch. One active policy per scope/branch/employee binding; versions use Jakarta calendar-day effectiveness and contiguous progressive tiers. |
| Fee summary | `sales.own` or `fee.configure` | Sales summary filters to own employee; branch contexts filter to branch. |
| Fee calculation | `fee.configure` | Central/Branch Owner/Branch Admin scope; calculates Sales and Branch independently using effective historical tiers; finalized or paid result cannot be silently overwritten. |
| Fee finalization | `fee.configure` | Requires the corresponding daily closing to be finalized before daily fee results become payable. |
| Sales fee payout | `fee.payout` | Central/Branch Owner/Branch Admin; effective finalized fee less prior payouts determines the full outstanding payment; same-branch account and idempotency are enforced; payout and negative account movement commit atomically. Positive correction deltas can be paid as a subsequent full outstanding adjustment. |
| Branch fee payout | `fee.payout` plus `roleCode=CENTRAL` | Central pays the full finalized branch fee outstanding from a Pusat account; each payout has a ledger row, idempotency key and matching negative account movement. |
| BIOP category/expense reads | `biop.read` | Current user/branch scope in handlers. |
| BIOP expense create/reimbursement/liability | `biop.write` | Central, Branch Owner, Branch Admin and Sales may write within existing handler limits; branch, state, same-branch account and duplicate-settlement checks apply. Reimbursement posts a positive account movement atomically. Branch Admin can record a one-time liability to the expense's active Sales recorder; it is mutually exclusive with reimbursement and appears in BIOP list settlement fields. |
| BIOP verification | `verify.transactions` | Central and branch verification roles with the permission may verify within the existing branch scope. Sales has `biop.write` for expense entry but cannot verify; Web/mobile controls now follow this distinction and the API mount enforces it by action. |
| Finance account, balance, movement, cash-flow and cash-flow export reads | `finance.read` | Branch roles see their branch accounts/movements only; Central sees global data and can filter by branch. Balance and period cash/bank inflow, outflow and net are computed from financial movements. JSON and Excel use the same scope and Asia/Jakarta date filters. |
| Finance account creation and opening balance | `finance.write` | Non-Central account scope is forced to the active branch; opening balance is one-time, ledger-backed and idempotent. |
| Sales remittance create/verify | `sales.own` or `finance.write` | Sales can record only own active-branch remittance with an idempotency key; same-branch Branch Admin or Central verifies pending rows once into a same-branch account and posts the matching positive movement atomically. |
| Manifest additions and actual return confirmation | `sales.own` / `inventory.write` | Sales can add stock-to-carry quantities only to own manifest. Warehouse confirms each SKU's actual return; canonical reconciliation records expected/actual/difference without inventory movement. |
| Branch remittance create/verify | `finance.write` | Branch Owner/Admin can record a positive partial remittance in their branch; only Central can verify pending rows into a Pusat account, posting the positive movement and reducing cumulative outstanding obligation. |
| Financial movement history | `finance.read` | Scoped account joins, Central optional branch filter, newest-first immutable ledger entries. |
| Return reads | `sales.own`, `inventory.read` or `mitra.order` | Handler scope applies. |
| Return writes | `sales.own`, `inventory.write` or `mitra.order` | Lifecycle and stock checks apply. |
| Dashboard and reports | `report.read` | Dashboard endpoints enforce Central/branch/warehouse/Sales/Mitra role; sales reports now filter by own Sales, partner customer or branch. |
| Visit performance report | `report.read` | Required date window; Sales own employee, branch roles own branch and Central global; includes planned targets, visited/unvisited targets, completed visits, unique customers and average duration. |
| Sync bootstrap/change/status reads | Any registered module read permission | Changes are limited to the authenticated user's registered devices. Branch roles receive branch customers; Partner receives only its own linked customer; Retail does not receive customer rows. |
| Sync device/push writes | Existing role/permission allowlist per entity, plus the route mount grant | Before enqueue (including late data), SALES may sync customer/sale/manifest/visit/BIOP/return/photo; SALES_RETAIL sale/manifest/photo; PARTNER its own return; WAREHOUSE branch return; Branch Owner/Admin customer and BIOP. Other entity-role pairs are denied. Device ownership and idempotency are checked. |
| Sync conflict review and stock-sale resolution | `sync.resolve` in the handler and route write gate | Central or same-branch Admin sees open client payload plus server snapshot. Insufficient-stock sale remains queued without stock/sale mutation; after stock is handled, `accept_client` replays it through the canonical atomic sale handler and normal verification state. `accept_server` cannot discard a field sale. Late-after-closing payloads stay preserved until historical correction; generic conflicts without a locked canonical action remain open. |
| Notifications and announcements | Authenticated session | Notification and device-token reads/writes are restricted to the current user. Announcement reads filter by branch and target roles; only Central or Branch Admin publishes, with Branch Admin restricted to its branch. The target role set includes all seven roles, including Sales Retail. |
| File upload/download | Authenticated session | Upload stores the authenticated uploader. Download is allowed to Central, the uploader, a reader with `product.read` for active product photos, or a same-branch user; Partner does not use the same-branch fallback. |
| System settings/status/backups/audit logs | `system.admin` | Seed currently grants only Central. |
| GPS radius setting | `system.admin` plus `roleCode=CENTRAL` | Positive radius in meters; setting change is audited; no default radius is seeded. |

## Verification limits

This is a source-derived implementation mapping, not runtime authorization acceptance. Group middleware applies permission families by HTTP method; handler action, lifecycle and resource scope rules are recorded in the action rows below. Owner functional and negative authorization acceptance remains in VG-005/FAV-T09. No permission is inferred beyond the seed or an existing locked decision.

## Source trace follow-up — 2026-12-12

`FUNCTIONAL-UI-ACTION-TRACE.csv` adds source line references for each menu destination and literal API client call found in its screen source. The trace resolves exact mount-level permission middleware from `apps/api/internal/server/server.go` and role grant overlap from this registry for each literal API call site. Handler-specific authorization and resource scope still require separate verification before treating source evidence as runtime authorization. That earlier trace was superseded by the static event-control trace below. The source map is complete, but CP-161 remains PARTIAL until handler resource/state scope review is closed. Runtime/visual acceptance remains Owner-owned.

## Source trace continuation — 2026-12-12

Historical trace counts above are retained. The current trace is summarized in the dated superseding entry at the end of this document.


## Current source-derived handler/action trace — 2026-12-12

The static action trace now has 2,652 event-control rows; 634 rows link to canonical API operations and all 634 resolve to a Go Chi handler, route registration source and mount middleware source through `API-ROUTE-HANDLER-MAP.json`. The source map contains 194 unique API route/method registrations; the 196 OpenAPI operations cover all 194 (the two additional operations document `/healthz` and `/readyz`). 250 control/API rows follow imported shared helpers across files. The 51 no-seeded-grant role/action links are statically hidden; none is statically visible or visibility-unresolved. Role-selected Sales/Branch remittance methods, manifest verify/close and Warehouse-only return confirmation, query-disabled Warehouse correction UI, notifications, announcements, customer transfer and file scopes are mapped to source. Static evidence does not claim runtime reachability or Owner acceptance. See `UI-CONTROL-ACTION-TRACE.csv`, `API-ROUTE-HANDLER-MAP.json`, and `evidence/technical-completion-001/ui-control-action-trace-mutation-callbacks-20261212.json`.


## Current technical status

CP-161 source/route mapping is complete, but CP-161 remains PARTIAL until the recorded handler resource/state scope review is finished. The current trace resolves all menu rows and event-control source sites, maps every canonical API link to a Go route/handler and permission mount, and cross-references source-reviewed handler action/resource/state rules in this registry. The reviewed notification/file/transfer/manifest scope is recorded in `FUNCTIONAL-UI-ACTION-MAP.md`; the full directive-specified 205-entry source scope matrix remains open. It does not claim runtime reachability or Owner acceptance.


### 2026-12-12 source review finding

Announcement targeting now supports all seven roles, including `SALES_RETAIL`, in both the Web target-role selector and API allow-list. `POST /announcements` request body is defined in `contracts/openapi/nka-api-v1.yaml`. No new role or permission was introduced; this applies the existing seven-role decision.
