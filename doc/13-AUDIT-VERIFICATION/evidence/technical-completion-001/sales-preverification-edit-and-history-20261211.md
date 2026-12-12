# Sales pre-verification edit and transaction history — 2026-12-11

## Source changes

- `apps/api/internal/server/handlers_sales.go`: a Sales employee can revise only their own branch transaction in `draft` or `pending_verification`. The write is row-locked and rejects an already verified/finalized transaction. The operation retains price-at-transaction calculations, manifest quantity checks, stock movement deltas, payment splits/attachments and audit logging. Store customer changes are validated as active and in the same branch; Retail sales remain unlinked to a store.
- The sales history query now returns the linked customer name. Direct Retail transactions have no customer name and the clients label them `Penjualan retail`.
- `apps/web/src/pages/SalesPage.tsx` and `apps/mobile/app/(tabs)/sales.tsx`: Sales and Sales Retail get an edit action for draft/pending-verification history rows. The form loads the scoped detail, preserves payment methods/splits and receipt attachments, and saves through the existing PATCH route. Editing a verified row is not offered; server state remains authoritative if verification races an edit.
- `contracts/openapi/nka-api-v1.yaml`: documents the pre-verification state guard and history/detail customer fields.

## Technical verification

- `go build ./...` from `apps/api`: PASS.
- Web TypeScript project `tsc --noEmit -p tsconfig.json`: PASS.
- Mobile TypeScript project `tsc --noEmit -p tsconfig.json`: PASS.
- OpenAPI YAML parse: PASS.
- Current-source DEV API/Web images were rebuilt and recreated; exact image and executable/bundle hashes, DEV health/vhost response, screenshot checksums, and current-source Android/iOS JS export hashes are in `sales-preverification-edit-and-history-20261211.json`.

An earlier read-only Web inspection opened the Sales history and loaded (but did not submit) the edit form. The screenshot hashes and observed row are recorded in the JSON evidence. No transaction was created or edited. This observation is not Owner acceptance and makes no claim about Android/iOS runtime. Under the Owner's 2026-12-11 amendment, Codex does not perform further functional browser, simulator, visual, E2E, or acceptance tests. CP-132 remains PARTIAL because its other scoped source actions and exhaustive action traceability still have technical gaps; missing Owner test evidence is not the reason.
