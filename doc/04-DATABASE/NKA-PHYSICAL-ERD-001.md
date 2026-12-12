# NKA Physical ERD — DEV schema v24

**Generated:** 2026-12-11 from read-only schema metadata of local DEV PostgreSQL (`deploy/docker/docker-compose.dev.yml`). Snapshot is schema-only and contains no business rows, credentials, production data, or restore actions. Ordered SQL migrations remain canonical. The pg_dump schema covers application tables; PostGIS-owned `spatial_ref_sys` and the `geometry_columns` / `geography_columns` system views are excluded from the application ERD.

**Application inventory:** 78 public tables, 78 primary keys, 43 unique constraints, 39 CHECK constraints, 153 foreign-key constraints, and 532 application table columns. The columns CSV also lists 3 PostGIS-owned relations. Full schema DDL and metadata are in `generated/`.

Each entity lists PK, UK and FK columns. Remaining columns/defaults are in `generated/NKA-DEV-COLUMNS-20261211.csv`.

```mermaid
erDiagram
  announcements {
    uuid id PK
    uuid published_by FK
    uuid branch_id FK
  }
  audit_logs {
    uuid id PK
    uuid actor_user_id FK
    uuid branch_id FK
  }
  backup_records {
    uuid id PK
  }
  biop_expenses {
    uuid id PK
    uuid branch_id FK
    uuid category_id FK
    uuid verified_by FK
    uuid recorded_by FK
  }
  biop_reimbursements {
    uuid id PK
    uuid expense_id UK FK
    uuid reimbursed_by FK
    text idempotency_key UK
    uuid financial_account_id FK
  }
  biop_sales_liabilities {
    uuid id PK
    uuid expense_id UK FK
    uuid sales_employee_id FK
    uuid branch_id FK
    uuid recorded_by FK
    text idempotency_key UK
  }
  branch_bank_accounts {
    uuid id PK
    uuid branch_id FK
  }
  branch_fee_payouts {
    uuid id PK
    uuid branch_id FK
    uuid paid_by FK
    text idempotency_key UK
    uuid financial_account_id FK
  }
  branch_goods_receipts {
    uuid id PK
    uuid shipment_id FK
    uuid branch_id FK
    uuid received_by FK
  }
  branch_profiles {
    uuid branch_id PK FK
  }
  branch_remittances {
    uuid id PK
    uuid branch_id FK
    uuid verified_by FK
    text idempotency_key UK
    uuid financial_account_id FK
  }
  branches {
    uuid id PK
    uuid company_id FK
    text code UK
  }
  brands {
    uuid id PK
    text name UK
  }
  categories {
    uuid id PK
    uuid parent_id FK
  }
  companies {
    uuid id PK
  }
  customer_branch_history {
    uuid id PK
    uuid customer_id FK
    uuid from_branch_id FK
    uuid to_branch_id FK
    uuid moved_by FK
  }
  customers {
    uuid id PK
    uuid branch_id FK
  }
  daily_closings {
    uuid id PK
    uuid branch_id UK FK
    date closing_date UK
    uuid finalized_by FK
  }
  daily_fee_results {
    uuid id PK
    uuid branch_id UK FK
    uuid employee_id UK FK
    date fee_date UK
    text scope UK
  }
  device_push_tokens {
    uuid id PK
    uuid user_id UK FK
    text platform UK
    text token UK
  }
  distribution_request_items {
    uuid id PK
    uuid request_id FK
    uuid product_id FK
  }
  distribution_requests {
    uuid id PK
    text request_number UK
    uuid branch_id FK
    uuid created_by FK
  }
  distribution_shipment_items {
    uuid id PK
    uuid shipment_id FK
    uuid product_id FK
  }
  distribution_shipments {
    uuid id PK
    text shipment_number UK
    uuid request_id FK
    uuid created_by FK
  }
  employee_branch_history {
    uuid id PK
    uuid employee_id FK
    uuid from_branch_id FK
    uuid to_branch_id FK
    uuid moved_by FK
  }
  employees {
    uuid id PK
    uuid user_id UK FK
    text employee_code UK
    uuid branch_id FK
  }
  expense_categories {
    uuid id PK
    text code UK
  }
  fee_correction_adjustments {
    uuid id PK
    uuid correction_id FK
    uuid branch_id FK
    uuid employee_id FK
    uuid policy_version_id FK
  }
  fee_payouts {
    uuid id PK
    uuid employee_id FK
    uuid paid_by FK
    text idempotency_key UK
    uuid financial_account_id FK
  }
  fee_policies {
    uuid id PK
    uuid branch_id FK
    uuid employee_id FK "optional; individual Sales override"
  }
  fee_policy_versions {
    uuid id PK
    uuid policy_id FK
  }
  fee_tiers {
    uuid id PK
    uuid version_id FK
  }
  files {
    uuid id PK
    uuid uploaded_by FK
  }
  financial_accounts {
    uuid id PK
    uuid branch_id FK
  }
  financial_movements {
    uuid id PK
    uuid account_id FK
    uuid created_by FK
    text idempotency_key UK
  }
  goods_receipt_items {
    uuid id PK
    uuid goods_receipt_id FK
    uuid product_id FK
  }
  goods_receipts {
    uuid id PK
    text receipt_number UK
    uuid supplier_id FK
    uuid branch_id FK
    uuid created_by FK
  }
  goose_db_version {
    integer id PK
  }
  idempotency_keys {
    text key PK
  }
  inventory_balances {
    uuid branch_id PK FK
    uuid product_id PK FK
  }
  notifications {
    uuid id PK
    uuid user_id FK
  }
  partner_accounts {
    uuid id PK
    uuid customer_id UK FK
    uuid user_id UK FK
  }
  partner_order_items {
    uuid id PK
    uuid order_id FK
    uuid product_id FK
  }
  partner_orders {
    uuid id PK
    text order_number UK
    uuid customer_id FK
    uuid branch_id FK
    uuid assigned_to FK
    uuid claimed_by FK
    uuid realized_transaction_id FK
  }
  permissions {
    uuid id PK
    text code UK
  }
  price_versions {
    uuid id PK
    text version_code UK
    uuid created_by FK
  }
  product_photos {
    uuid id PK
    uuid product_id UK FK
    uuid file_id UK FK
  }
  product_prices {
    uuid id PK
    uuid product_id UK FK
    uuid price_version_id UK FK
  }
  products {
    uuid id PK
    text sku UK
    uuid brand_id FK
    uuid category_id FK
  }
  return_request_items {
    uuid id PK
    uuid return_id FK
    uuid product_id FK
    uuid exchange_product_id FK
  }
  return_requests {
    uuid id PK
    uuid branch_id FK
    uuid customer_id FK
    uuid verified_by FK
  }
  role_permissions {
    uuid role_id PK FK
    uuid permission_id PK FK
  }
  roles {
    uuid id PK
    text code UK
  }
  sales_manifest_items {
    uuid id PK
    uuid manifest_id FK
    uuid product_id FK
    uuid return_confirmed_by FK
  }
  sales_manifests {
    uuid id PK
    text manifest_number UK
    uuid branch_id FK
    uuid sales_employee_id FK
    uuid verified_by FK
    uuid closed_by FK
  }
  sales_remittances {
    uuid id PK
    uuid branch_id FK
    uuid sales_employee_id FK
    uuid verified_by FK
    text idempotency_key UK
    uuid financial_account_id FK
  }
  sales_route_stops {
    uuid id PK
    uuid route_id FK
    uuid customer_id FK
  }
  sales_route_template_days {
    uuid template_id PK FK
    smallint day_of_week PK
  }
  sales_route_template_stops {
    uuid id PK
    uuid template_id UK FK
    uuid customer_id UK FK
    integer stop_order UK
  }
  sales_route_templates {
    uuid id PK
    uuid branch_id FK
    uuid sales_employee_id FK
    uuid created_by FK
  }
  sales_routes {
    uuid id PK
    uuid branch_id FK
    uuid sales_employee_id FK
    uuid source_template_id FK
  }
  sales_transaction_items {
    uuid id PK
    uuid transaction_id FK
    uuid product_id FK
  }
  sales_transaction_payments {
    uuid id PK
    uuid transaction_id FK
  }
  sales_transactions {
    uuid id PK
    text transaction_number UK
    uuid branch_id FK
    uuid customer_id FK
    uuid sales_employee_id FK
    uuid verified_by FK
    uuid price_version_id FK
    text idempotency_key UK
    uuid sales_manifest_id FK
  }
  sessions {
    uuid id PK
    uuid user_id FK
    text token_hash UK
    text refresh_hash UK
  }
  stock_adjustments {
    uuid id PK
    uuid branch_id FK
    uuid product_id FK
    uuid confirmed_by FK
  }
  stock_movements {
    uuid id PK
    uuid branch_id FK
    uuid product_id FK
    uuid created_by FK
  }
  stock_opname_items {
    uuid id PK
    uuid opname_id FK
    uuid product_id FK
  }
  stock_opnames {
    uuid id PK
    uuid branch_id FK
    uuid created_by FK
  }
  suppliers {
    uuid id PK
    text code UK
  }
  sync_conflicts {
    uuid id PK
    uuid device_id FK
    uuid resolved_by FK
    uuid sync_outbox_id FK
  }
  sync_devices {
    uuid id PK
    uuid user_id FK
    text device_key UK
  }
  sync_outbox {
    uuid id PK
    uuid device_id FK
    text idempotency_key UK
  }
  system_settings {
    text key PK
  }
  transaction_corrections {
    uuid id PK
    uuid transaction_id FK
    uuid corrected_by FK
  }
  user_roles {
    uuid id PK
    uuid user_id UK FK
    uuid role_id UK FK
    uuid branch_id UK FK
  }
  users {
    uuid id PK
    text username UK
    text email UK
    text phone UK
  }
  visits {
    uuid id PK
    uuid customer_id FK
    uuid sales_employee_id FK
    uuid branch_id FK
  }
  branches ||--o{ announcements : "announcements branch id fkey"
  users ||--o{ announcements : "announcements published by fkey"
  users ||--o{ audit_logs : "audit logs actor user id fkey"
  branches ||--o{ audit_logs : "audit logs branch id fkey"
  branches ||--o{ biop_expenses : "biop expenses branch id fkey"
  expense_categories ||--o{ biop_expenses : "biop expenses category id fkey"
  users ||--o{ biop_expenses : "biop expenses recorded by fkey"
  users ||--o{ biop_expenses : "biop expenses verified by fkey"
  biop_expenses ||--o{ biop_reimbursements : "biop reimbursements expense id fkey"
  financial_accounts ||--o{ biop_reimbursements : "biop reimbursements financial account id fkey"
  users ||--o{ biop_reimbursements : "biop reimbursements reimbursed by fkey"
  branches ||--o{ biop_sales_liabilities : "biop sales liabilities branch id fkey"
  biop_expenses ||--o{ biop_sales_liabilities : "biop sales liabilities expense id fkey"
  users ||--o{ biop_sales_liabilities : "biop sales liabilities recorded by fkey"
  employees ||--o{ biop_sales_liabilities : "biop sales liabilities sales employee id fkey"
  branches ||--o{ branch_bank_accounts : "branch bank accounts branch id fkey"
  branches ||--o{ branch_fee_payouts : "branch fee payouts branch id fkey"
  financial_accounts ||--o{ branch_fee_payouts : "branch fee payouts financial account id fkey"
  users ||--o{ branch_fee_payouts : "branch fee payouts paid by fkey"
  branches ||--o{ branch_goods_receipts : "branch goods receipts branch id fkey"
  users ||--o{ branch_goods_receipts : "branch goods receipts received by fkey"
  distribution_shipments ||--o{ branch_goods_receipts : "branch goods receipts shipment id fkey"
  branches ||--o{ branch_profiles : "branch profiles branch id fkey"
  branches ||--o{ branch_remittances : "branch remittances branch id fkey"
  financial_accounts ||--o{ branch_remittances : "branch remittances financial account id fkey"
  users ||--o{ branch_remittances : "branch remittances verified by fkey"
  companies ||--o{ branches : "branches company id fkey"
  categories ||--o{ categories : "categories parent id fkey"
  customers ||--o{ customer_branch_history : "customer branch history customer id fkey"
  branches ||--o{ customer_branch_history : "customer branch history from branch id fkey"
  users ||--o{ customer_branch_history : "customer branch history moved by fkey"
  branches ||--o{ customer_branch_history : "customer branch history to branch id fkey"
  branches ||--o{ customers : "customers branch id fkey"
  branches ||--o{ daily_closings : "daily closings branch id fkey"
  users ||--o{ daily_closings : "daily closings finalized by fkey"
  branches ||--o{ daily_fee_results : "daily fee results branch id fkey"
  employees ||--o{ daily_fee_results : "daily fee results employee id fkey"
  users ||--o{ device_push_tokens : "device push tokens user id fkey"
  products ||--o{ distribution_request_items : "distribution request items product id fkey"
  distribution_requests ||--o{ distribution_request_items : "distribution request items request id fkey"
  branches ||--o{ distribution_requests : "distribution requests branch id fkey"
  users ||--o{ distribution_requests : "distribution requests created by fkey"
  products ||--o{ distribution_shipment_items : "distribution shipment items product id fkey"
  distribution_shipments ||--o{ distribution_shipment_items : "distribution shipment items shipment id fkey"
  users ||--o{ distribution_shipments : "distribution shipments created by fkey"
  distribution_requests ||--o{ distribution_shipments : "distribution shipments request id fkey"
  employees ||--o{ employee_branch_history : "employee branch history employee id fkey"
  branches ||--o{ employee_branch_history : "employee branch history from branch id fkey"
  users ||--o{ employee_branch_history : "employee branch history moved by fkey"
  branches ||--o{ employee_branch_history : "employee branch history to branch id fkey"
  branches ||--o{ employees : "employees branch id fkey"
  users ||--o{ employees : "employees user id fkey"
  branches ||--o{ fee_correction_adjustments : "fee correction adjustments branch id fkey"
  transaction_corrections ||--o{ fee_correction_adjustments : "fee correction adjustments correction id fkey"
  employees ||--o{ fee_correction_adjustments : "fee correction adjustments employee id fkey"
  fee_policy_versions ||--o{ fee_correction_adjustments : "fee correction adjustments policy version id fkey"
  employees ||--o{ fee_payouts : "fee payouts employee id fkey"
  financial_accounts ||--o{ fee_payouts : "fee payouts financial account id fkey"
  users ||--o{ fee_payouts : "fee payouts paid by fkey"
  branches ||--o{ fee_policies : "fee policies branch id fkey"
  fee_policies ||--o{ fee_policy_versions : "fee policy versions policy id fkey"
  fee_policy_versions ||--o{ fee_tiers : "fee tiers version id fkey"
  users ||--o{ files : "files uploaded by fkey"
  branches ||--o{ financial_accounts : "financial accounts branch id fkey"
  financial_accounts ||--o{ financial_movements : "financial movements account id fkey"
  users ||--o{ financial_movements : "financial movements created by fkey"
  goods_receipts ||--o{ goods_receipt_items : "goods receipt items goods receipt id fkey"
  products ||--o{ goods_receipt_items : "goods receipt items product id fkey"
  branches ||--o{ goods_receipts : "goods receipts branch id fkey"
  users ||--o{ goods_receipts : "goods receipts created by fkey"
  suppliers ||--o{ goods_receipts : "goods receipts supplier id fkey"
  branches ||--o{ inventory_balances : "inventory balances branch id fkey"
  products ||--o{ inventory_balances : "inventory balances product id fkey"
  users ||--o{ notifications : "notifications user id fkey"
  customers ||--o{ partner_accounts : "partner accounts customer id fkey"
  users ||--o{ partner_accounts : "partner accounts user id fkey"
  partner_orders ||--o{ partner_order_items : "partner order items order id fkey"
  products ||--o{ partner_order_items : "partner order items product id fkey"
  employees ||--o{ partner_orders : "partner orders assigned to fkey"
  branches ||--o{ partner_orders : "partner orders branch id fkey"
  employees ||--o{ partner_orders : "partner orders claimed by fkey"
  customers ||--o{ partner_orders : "partner orders customer id fkey"
  sales_transactions ||--o{ partner_orders : "partner orders realized transaction id fkey"
  users ||--o{ price_versions : "price versions created by fkey"
  files ||--o{ product_photos : "product photos file id fkey"
  products ||--o{ product_photos : "product photos product id fkey"
  price_versions ||--o{ product_prices : "product prices price version id fkey"
  products ||--o{ product_prices : "product prices product id fkey"
  brands ||--o{ products : "products brand id fkey"
  categories ||--o{ products : "products category id fkey"
  products ||--o{ return_request_items : "return request items exchange product id fkey"
  products ||--o{ return_request_items : "return request items product id fkey"
  return_requests ||--o{ return_request_items : "return request items return id fkey"
  branches ||--o{ return_requests : "return requests branch id fkey"
  customers ||--o{ return_requests : "return requests customer id fkey"
  users ||--o{ return_requests : "return requests verified by fkey"
  permissions ||--o{ role_permissions : "role permissions permission id fkey"
  roles ||--o{ role_permissions : "role permissions role id fkey"
  sales_manifests ||--o{ sales_manifest_items : "sales manifest items manifest id fkey"
  products ||--o{ sales_manifest_items : "sales manifest items product id fkey"
  users ||--o{ sales_manifest_items : "sales manifest items return confirmed by fkey"
  branches ||--o{ sales_manifests : "sales manifests branch id fkey"
  users ||--o{ sales_manifests : "sales manifests closed by fkey"
  employees ||--o{ sales_manifests : "sales manifests sales employee id fkey"
  users ||--o{ sales_manifests : "sales manifests verified by fkey"
  branches ||--o{ sales_remittances : "sales remittances branch id fkey"
  financial_accounts ||--o{ sales_remittances : "sales remittances financial account id fkey"
  employees ||--o{ sales_remittances : "sales remittances sales employee id fkey"
  users ||--o{ sales_remittances : "sales remittances verified by fkey"
  customers ||--o{ sales_route_stops : "sales route stops customer id fkey"
  sales_routes ||--o{ sales_route_stops : "sales route stops route id fkey"
  sales_route_templates ||--o{ sales_route_template_days : "sales route template days template id fkey"
  customers ||--o{ sales_route_template_stops : "sales route template stops customer id fkey"
  sales_route_templates ||--o{ sales_route_template_stops : "sales route template stops template id fkey"
  branches ||--o{ sales_route_templates : "sales route templates branch id fkey"
  users ||--o{ sales_route_templates : "sales route templates created by fkey"
  employees ||--o{ sales_route_templates : "sales route templates sales employee id fkey"
  branches ||--o{ sales_routes : "sales routes branch id fkey"
  employees ||--o{ sales_routes : "sales routes sales employee id fkey"
  sales_route_templates ||--o{ sales_routes : "sales routes source template id fkey"
  products ||--o{ sales_transaction_items : "sales transaction items product id fkey"
  sales_transactions ||--o{ sales_transaction_items : "sales transaction items transaction id fkey"
  sales_transactions ||--o{ sales_transaction_payments : "sales transaction payments transaction id fkey"
  branches ||--o{ sales_transactions : "sales transactions branch id fkey"
  customers ||--o{ sales_transactions : "sales transactions customer id fkey"
  price_versions ||--o{ sales_transactions : "sales transactions price version id fkey"
  employees ||--o{ sales_transactions : "sales transactions sales employee id fkey"
  sales_manifests ||--o{ sales_transactions : "sales transactions sales manifest id fkey"
  users ||--o{ sales_transactions : "sales transactions verified by fkey"
  users ||--o{ sessions : "sessions user id fkey"
  branches ||--o{ stock_adjustments : "stock adjustments branch id fkey"
  users ||--o{ stock_adjustments : "stock adjustments confirmed by fkey"
  products ||--o{ stock_adjustments : "stock adjustments product id fkey"
  branches ||--o{ stock_movements : "stock movements branch id fkey"
  users ||--o{ stock_movements : "stock movements created by fkey"
  products ||--o{ stock_movements : "stock movements product id fkey"
  stock_opnames ||--o{ stock_opname_items : "stock opname items opname id fkey"
  products ||--o{ stock_opname_items : "stock opname items product id fkey"
  branches ||--o{ stock_opnames : "stock opnames branch id fkey"
  users ||--o{ stock_opnames : "stock opnames created by fkey"
  sync_devices ||--o{ sync_conflicts : "sync conflicts device id fkey"
  users ||--o{ sync_conflicts : "sync conflicts resolved by fkey"
  sync_outbox ||--o{ sync_conflicts : "sync conflicts sync outbox id fkey"
  users ||--o{ sync_devices : "sync devices user id fkey"
  sync_devices ||--o{ sync_outbox : "sync outbox device id fkey"
  users ||--o{ transaction_corrections : "transaction corrections corrected by fkey"
  sales_transactions ||--o{ transaction_corrections : "transaction corrections transaction id fkey"
  branches ||--o{ user_roles : "user roles branch id fkey"
  roles ||--o{ user_roles : "user roles role id fkey"
  users ||--o{ user_roles : "user roles user id fkey"
  branches ||--o{ visits : "visits branch id fkey"
  customers ||--o{ visits : "visits customer id fkey"
  employees ||--o{ visits : "visits sales employee id fkey"
```
