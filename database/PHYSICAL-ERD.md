# NKA-DMS Physical Data Model (Implementation)

Derived from NKA-DBA-001 logical domains. Canonical PCS storage; money as BIGINT IDR.

```mermaid
erDiagram
  companies ||--o{ branches : has
  branches ||--|| branch_profiles : profile
  users ||--|| employees : maps
  users ||--o{ user_roles : roles
  roles ||--o{ role_permissions : grants
  products ||--o{ product_prices : priced
  price_versions ||--o{ product_prices : version
  branches ||--o{ inventory_balances : stock
  products ||--o{ inventory_balances : sku
  branches ||--o{ stock_movements : mutates
  customers }o--|| branches : owned_by
  sales_transactions }o--|| customers : sells_to
  sales_transactions ||--o{ sales_transaction_items : lines
  partner_orders ||--o{ partner_order_items : lines
  fee_policies ||--o{ fee_policy_versions : versions
  fee_policy_versions ||--o{ fee_tiers : tiers
```

DDL: `database/migrations/00001_foundation.sql`, `00002_permissions_seed.sql`.