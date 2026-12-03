# NKA-API-001 — API Architecture V1.0

Baseline registry logis LOCKED. Nama relatif di kolom operasi dipertahankan sebagai ringkasan; bukan URL lengkap atau kontrak siap generate. Tidak menebak HTTP method, schema request/response atau endpoint yang tidak tersedia.

| ID | Domain | Endpoint/operasi yang tersedia |
| --- | --- | --- |
| API-001 | Foundation | /api/v1; HTTPS; JSON; multipart; UUID; ISO8601; IDR; idempotency/version/request ID |
| API-002 | Authentication | /auth/login; /auth/logout; /auth/refresh; /auth/me; /auth/contexts; /auth/context; /auth/change-password; /auth/reset-password; /auth/sessions |
| API-003 | RBAC | /roles; /permissions; /users/{id}/roles; /me/permissions |
| API-004 | Company | /company; /company/profile; dashboard |
| API-005 | Branch | /branches; /branches/{id}; activate; deactivate; profile; settings; bank-accounts; map; nearby |
| API-006 | Employees | /employees; /employees/{id}; activate; deactivate; reassign; assignments; reset-password; performance |
| API-007 | Products | /products; search; barcode; activate; deactivate; /brands; /categories |
| API-008 | Pricing | /products/{id}/prices; current; units; /pricing/catalog; /units/convert |
| API-009 | Supplier | /suppliers; deactivate; receipts |
| API-010 | Goods Receiving | /goods-receipts; confirm |
| API-011 | Distribution | /distribution/requests; /distribution/shipments; dispatch; receive; delivery-note; discrepancies |
| API-012 | Inventory | /inventory/balances; products/{id}; movements; opening-stock; imports/preview; imports/confirm; import-template |
| API-013 | Opname | /stock-opnames; items; submit; confirm; /stock-adjustments; confirm |
| API-014 | Manifest | /sales-manifests; additions; returns; summary; verify; close |
| API-015 | Customer | /customers; search; nearby; map; visits; sales; partner-account; deactivate; /partner/profile; branch; catalog |
| API-016 | Customer Transfer | /customer-reassignments/preview; /customer-reassignments; list/detail; /customers/{id}/branch-history |
| API-017 | Routing | /routing/capabilities; coverage/check; directions; optimize; /geo/distance; customers/nearby; branches/nearby |
| API-018 | Route Visit | /sales-routes; stops; optimize; start; complete; /route-templates; generate; /visits/check-in; check-out; location-points; summary |
| API-019 | Sales | /sales-transactions; preview; detail/PATCH; payments; history; attachments |
| API-020 | Mitra | /partner-orders; assign; claim; process; realize; history |
| API-021 | Verification | /sales-verifications/pending; /sales-transactions/{id}/verify; request-correction; verifications |
| API-022 | Closing | /daily-closings; preview; validate; finalize; issues; late-transactions; /sales-transactions/{id}/corrections |
| API-023 | Fee | /fee-policies; versions; /fees/estimate; daily; summary; balances |
| API-024 | Fee Payout | /fee-payouts; preview; confirm; /fee-adjustments; /fees/outstanding |
| API-025 | BIOP | /expense-categories; /expenses; verify; settle; reimburse; outstanding; summary |
| API-026 | Finance | /financial/accounts; opening-balances; balances; movements; cash-flow; summary |
| API-027 | Remittance | /sales-remittances; preview; verify; /branch-remittances; preview; verify; /branch-settlements; balances; /reconciliations; confirm |
| API-028 | Return | /returns; verify; send-to-central; exchange; history |
| API-029 | Reporting | /dashboard/central; branch; warehouse; sales; partner; /reports/sales; sales-by-product; sales-by-customer; sales-performance; branch-performance; visits; route-performance; inventory; stock-movements; goods-receiving; distribution; stock-opnames; manifests; fees; fee-payouts; expenses; sales-remittances; branch-remittances; settlement-balances; cash-flow; cash-bank; returns; partner-orders; exports/status/download |
| API-030 | Sync | /sync/devices/register; bootstrap; changes; push; acknowledge; status; conflicts; resolve; attachments |
| API-031 | Notification/File | /notifications; unread-count; read; read-all; /announcements; /devices/push-token; /files/upload; metadata; download; thumbnail; delete hanya temporary unreferenced |
| API-032 | System | /system/settings; status; /audit-logs; /backups; verify; restore-history; healthz; readyz |

## Kontrak umum
HTTPS JSON dan multipart, versioning `/api/v1`, UUID, ISO8601, IDR, idempotency, version, request ID; response success/data/meta dan error code/message/details. HTTP 200/201/202/204/400/401/403/404/409/413/422/429/500/503. RBAC CENTRAL, BRANCH_OWNER, BRANCH_ADMIN, WAREHOUSE, SALES, PARTNER. Branch scope, validation server-side, pagination/filter, file access terproteksi. Web dan mobile canonical logic sama.

## Belum tersedia
OpenAPI YAML lengkap, request/response schema dan permission per aksi. Kontrak KMSITRouting aktual belum diverifikasi melalui VPS (`ssh kmsit`). Mapping Taking Order ke state machine/API harus diverifikasi tanpa mengarang endpoint baru.
