-- +goose Up
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "postgis";

-- Organization
CREATE TABLE companies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    legal_name TEXT NOT NULL,
    trade_name TEXT NOT NULL DEFAULT 'NIAGA KITA ABADI',
    tagline TEXT NOT NULL DEFAULT 'DISTRIBUSI & PERDAGANGAN',
    motto TEXT NOT NULL DEFAULT 'Dari Kita, Oleh Kita dan Untuk Kita',
    npwp TEXT,
    address TEXT,
    phone TEXT,
    email TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE branches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id),
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    address TEXT,
    phone TEXT,
    is_active BOOLEAN NOT NULL DEFAULT true,
    location GEOGRAPHY(POINT, 4326),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE branch_profiles (
    branch_id UUID PRIMARY KEY REFERENCES branches(id) ON DELETE CASCADE,
    display_name TEXT,
    logo_file_id UUID,
    primary_color TEXT,
    settings JSONB NOT NULL DEFAULT '{}',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE branch_bank_accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    branch_id UUID NOT NULL REFERENCES branches(id),
    bank_name TEXT NOT NULL,
    account_number TEXT NOT NULL,
    account_holder TEXT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Identity
CREATE TABLE roles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL
);

CREATE TABLE permissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT NOT NULL UNIQUE,
  domain TEXT NOT NULL,
    action TEXT NOT NULL
);

CREATE TABLE role_permissions (
    role_id UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    permission_id UUID NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
    PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    username TEXT NOT NULL UNIQUE,
    email TEXT UNIQUE,
    phone TEXT UNIQUE,
    password_hash TEXT NOT NULL,
    full_name TEXT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT true,
    must_change_password BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE employees (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL UNIQUE REFERENCES users(id),
    employee_code TEXT NOT NULL UNIQUE,
    branch_id UUID REFERENCES branches(id),
    hired_at DATE,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE user_roles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role_id UUID NOT NULL REFERENCES roles(id),
    branch_id UUID REFERENCES branches(id),
    is_primary BOOLEAN NOT NULL DEFAULT false,
    UNIQUE (user_id, role_id, branch_id)
);

CREATE TABLE sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    refresh_hash TEXT UNIQUE,
    user_agent TEXT,
    ip_address INET,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_user_id UUID REFERENCES users(id),
    branch_id UUID REFERENCES branches(id),
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id UUID,
    metadata JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_audit_logs_created ON audit_logs(created_at DESC);

-- Products & pricing (PCS canonical)
CREATE TABLE brands (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL UNIQUE,
    is_active BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    parent_id UUID REFERENCES categories(id),
    is_active BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE products (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sku TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    brand_id UUID REFERENCES brands(id),
    category_id UUID REFERENCES categories(id),
    barcode TEXT,
    pcs_per_carton INT NOT NULL CHECK (pcs_per_carton > 0),
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE product_photos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    file_id UUID NOT NULL,
    sort_order INT NOT NULL DEFAULT 0
);

CREATE TABLE price_versions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    version_code TEXT NOT NULL UNIQUE,
    effective_at TIMESTAMPTZ NOT NULL,
    created_by UUID REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE product_prices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id UUID NOT NULL REFERENCES products(id),
    price_version_id UUID NOT NULL REFERENCES price_versions(id),
    price_pcs BIGINT NOT NULL CHECK (price_pcs >= 0),
    price_carton BIGINT NOT NULL CHECK (price_carton >= 0),
    UNIQUE (product_id, price_version_id)
);

-- Suppliers & receiving
CREATE TABLE suppliers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    phone TEXT,
    address TEXT,
    is_active BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE goods_receipts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    receipt_number TEXT NOT NULL UNIQUE,
    supplier_id UUID NOT NULL REFERENCES suppliers(id),
    branch_id UUID REFERENCES branches(id),
    received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    status TEXT NOT NULL DEFAULT 'draft',
    created_by UUID REFERENCES users(id),
    confirmed_at TIMESTAMPTZ
);

CREATE TABLE goods_receipt_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    goods_receipt_id UUID NOT NULL REFERENCES goods_receipts(id) ON DELETE CASCADE,
    product_id UUID NOT NULL REFERENCES products(id),
    qty_pcs INT NOT NULL CHECK (qty_pcs > 0)
);

-- Distribution
CREATE TABLE distribution_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    request_number TEXT NOT NULL UNIQUE,
    branch_id UUID NOT NULL REFERENCES branches(id),
    status TEXT NOT NULL DEFAULT 'pending',
    created_by UUID REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE distribution_request_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    request_id UUID NOT NULL REFERENCES distribution_requests(id) ON DELETE CASCADE,
    product_id UUID NOT NULL REFERENCES products(id),
    qty_pcs INT NOT NULL CHECK (qty_pcs > 0)
);

CREATE TABLE distribution_shipments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    shipment_number TEXT NOT NULL UNIQUE,
    request_id UUID REFERENCES distribution_requests(id),
    status TEXT NOT NULL DEFAULT 'draft',
    dispatched_at TIMESTAMPTZ,
    created_by UUID REFERENCES users(id)
);

CREATE TABLE distribution_shipment_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    shipment_id UUID NOT NULL REFERENCES distribution_shipments(id) ON DELETE CASCADE,
    product_id UUID NOT NULL REFERENCES products(id),
    qty_pcs INT NOT NULL CHECK (qty_pcs > 0)
);

CREATE TABLE branch_goods_receipts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    shipment_id UUID NOT NULL REFERENCES distribution_shipments(id),
    branch_id UUID NOT NULL REFERENCES branches(id),
    received_at TIMESTAMPTZ,
    status TEXT NOT NULL DEFAULT 'pending',
    received_by UUID REFERENCES users(id)
);

-- Inventory
CREATE TABLE inventory_balances (
    branch_id UUID NOT NULL REFERENCES branches(id),
    product_id UUID NOT NULL REFERENCES products(id),
    qty_pcs INT NOT NULL DEFAULT 0 CHECK (qty_pcs >= 0),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (branch_id, product_id)
);

CREATE TABLE stock_movements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    branch_id UUID NOT NULL REFERENCES branches(id),
    product_id UUID NOT NULL REFERENCES products(id),
    qty_pcs INT NOT NULL,
    movement_type TEXT NOT NULL,
    reference_type TEXT,
    reference_id UUID,
    created_by UUID REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_stock_movements_branch ON stock_movements(branch_id, created_at DESC);

CREATE TABLE stock_opnames (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    branch_id UUID NOT NULL REFERENCES branches(id),
    status TEXT NOT NULL DEFAULT 'draft',
    opname_date DATE NOT NULL,
    submitted_at TIMESTAMPTZ,
    confirmed_at TIMESTAMPTZ,
    created_by UUID REFERENCES users(id)
);

CREATE TABLE stock_opname_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    opname_id UUID NOT NULL REFERENCES stock_opnames(id) ON DELETE CASCADE,
    product_id UUID NOT NULL REFERENCES products(id),
    system_qty_pcs INT NOT NULL,
    physical_qty_pcs INT NOT NULL,
    manifest_carry_qty_pcs INT NOT NULL DEFAULT 0
);

CREATE TABLE stock_adjustments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    branch_id UUID NOT NULL REFERENCES branches(id),
    product_id UUID NOT NULL REFERENCES products(id),
    qty_pcs INT NOT NULL,
    reason TEXT NOT NULL,
    adjustment_type TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    confirmed_by UUID REFERENCES users(id),
    confirmed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Manifest (no stock mutation)
CREATE TABLE sales_manifests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    manifest_number TEXT NOT NULL UNIQUE,
    branch_id UUID NOT NULL REFERENCES branches(id),
    sales_employee_id UUID NOT NULL REFERENCES employees(id),
    manifest_date DATE NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    verified_at TIMESTAMPTZ,
    closed_at TIMESTAMPTZ
);

CREATE TABLE sales_manifest_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    manifest_id UUID NOT NULL REFERENCES sales_manifests(id) ON DELETE CASCADE,
    product_id UUID NOT NULL REFERENCES products(id),
    carry_qty_pcs INT NOT NULL DEFAULT 0,
    return_qty_pcs INT NOT NULL DEFAULT 0,
    addition_qty_pcs INT NOT NULL DEFAULT 0
);

-- Customers
CREATE TABLE customers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    branch_id UUID NOT NULL REFERENCES branches(id),
    name TEXT NOT NULL,
    address TEXT NOT NULL,
    phone TEXT NOT NULL,
    location GEOGRAPHY(POINT, 4326),
    photo_file_id UUID,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_customers_branch ON customers(branch_id);

CREATE TABLE customer_branch_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id UUID NOT NULL REFERENCES customers(id),
    from_branch_id UUID REFERENCES branches(id),
    to_branch_id UUID NOT NULL REFERENCES branches(id),
    moved_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    moved_by UUID REFERENCES users(id)
);

CREATE TABLE partner_accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id UUID NOT NULL UNIQUE REFERENCES customers(id),
    user_id UUID NOT NULL UNIQUE REFERENCES users(id),
    activated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Routes & visits
CREATE TABLE sales_routes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    branch_id UUID NOT NULL REFERENCES branches(id),
    sales_employee_id UUID NOT NULL REFERENCES employees(id),
    route_date DATE NOT NULL,
    status TEXT NOT NULL DEFAULT 'planned',
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ
);

CREATE TABLE sales_route_stops (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    route_id UUID NOT NULL REFERENCES sales_routes(id) ON DELETE CASCADE,
    customer_id UUID NOT NULL REFERENCES customers(id),
    stop_order INT NOT NULL,
    planned_at TIMESTAMPTZ
);

CREATE TABLE visits (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id UUID NOT NULL REFERENCES customers(id),
    sales_employee_id UUID NOT NULL REFERENCES employees(id),
    branch_id UUID NOT NULL REFERENCES branches(id),
    check_in_at TIMESTAMPTZ,
    check_out_at TIMESTAMPTZ,
    check_in_location GEOGRAPHY(POINT, 4326),
    gps_warning_reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Sales transactions
CREATE TABLE sales_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    transaction_number TEXT NOT NULL UNIQUE,
    branch_id UUID NOT NULL REFERENCES branches(id),
    customer_id UUID NOT NULL REFERENCES customers(id),
    sales_employee_id UUID NOT NULL REFERENCES employees(id),
    transaction_type TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft',
    transaction_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    subtotal BIGINT NOT NULL DEFAULT 0,
    verified_at TIMESTAMPTZ,
    verified_by UUID REFERENCES users(id),
    finalized_at TIMESTAMPTZ,
    price_version_id UUID REFERENCES price_versions(id),
    idempotency_key TEXT UNIQUE,
    version INT NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE sales_transaction_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    transaction_id UUID NOT NULL REFERENCES sales_transactions(id) ON DELETE CASCADE,
    product_id UUID NOT NULL REFERENCES products(id),
    qty_pcs INT NOT NULL CHECK (qty_pcs > 0),
    unit_price_pcs BIGINT NOT NULL,
    line_total BIGINT NOT NULL
);

CREATE TABLE sales_transaction_payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    transaction_id UUID NOT NULL REFERENCES sales_transactions(id) ON DELETE CASCADE,
    payment_method TEXT NOT NULL,
    amount BIGINT NOT NULL CHECK (amount > 0),
    attachment_file_id UUID,
    paid_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Mitra orders
CREATE TABLE partner_orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_number TEXT NOT NULL UNIQUE,
    customer_id UUID NOT NULL REFERENCES customers(id),
    branch_id UUID NOT NULL REFERENCES branches(id),
    status TEXT NOT NULL DEFAULT 'submitted',
    assigned_to UUID REFERENCES employees(id),
    claimed_by UUID REFERENCES employees(id),
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    realized_transaction_id UUID REFERENCES sales_transactions(id)
);

CREATE TABLE partner_order_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID NOT NULL REFERENCES partner_orders(id) ON DELETE CASCADE,
    product_id UUID NOT NULL REFERENCES products(id),
    qty_pcs INT NOT NULL CHECK (qty_pcs > 0)
);

-- Closing
CREATE TABLE daily_closings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    branch_id UUID NOT NULL REFERENCES branches(id),
    closing_date DATE NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    finalized_at TIMESTAMPTZ,
    finalized_by UUID REFERENCES users(id),
    UNIQUE (branch_id, closing_date)
);

CREATE TABLE transaction_corrections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    transaction_id UUID NOT NULL REFERENCES sales_transactions(id),
    corrected_by UUID NOT NULL REFERENCES users(id),
    reason TEXT NOT NULL,
    before_snapshot JSONB NOT NULL,
    after_snapshot JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Fee
CREATE TABLE fee_policies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    scope TEXT NOT NULL,
    branch_id UUID REFERENCES branches(id),
    name TEXT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE fee_policy_versions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    policy_id UUID NOT NULL REFERENCES fee_policies(id),
    effective_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE fee_tiers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    version_id UUID NOT NULL REFERENCES fee_policy_versions(id) ON DELETE CASCADE,
    min_carton_equivalent NUMERIC(12,4) NOT NULL,
    max_carton_equivalent NUMERIC(12,4),
    rate_idr BIGINT NOT NULL
);

CREATE TABLE daily_fee_results (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    branch_id UUID NOT NULL REFERENCES branches(id),
    employee_id UUID REFERENCES employees(id),
    fee_date DATE NOT NULL,
    scope TEXT NOT NULL,
    amount_idr BIGINT NOT NULL,
    finalized BOOLEAN NOT NULL DEFAULT false,
    payout_id UUID,
    UNIQUE (branch_id, employee_id, fee_date, scope)
);

CREATE TABLE fee_payouts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL REFERENCES employees(id),
    amount_idr BIGINT NOT NULL,
    paid_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    paid_by UUID REFERENCES users(id),
    idempotency_key TEXT UNIQUE
);

-- BIOP
CREATE TABLE expense_categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE biop_expenses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    branch_id UUID NOT NULL REFERENCES branches(id),
    category_id UUID NOT NULL REFERENCES expense_categories(id),
    amount_idr BIGINT NOT NULL,
    description TEXT,
    expense_date DATE NOT NULL,
    photo_file_id UUID,
    status TEXT NOT NULL DEFAULT 'recorded',
    verified_by UUID REFERENCES users(id),
    verified_at TIMESTAMPTZ,
    recorded_by UUID REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE biop_reimbursements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    expense_id UUID NOT NULL UNIQUE REFERENCES biop_expenses(id),
    amount_idr BIGINT NOT NULL,
    reimbursed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    reimbursed_by UUID REFERENCES users(id),
    idempotency_key TEXT UNIQUE
);

-- Finance
CREATE TABLE financial_accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    branch_id UUID REFERENCES branches(id),
    account_type TEXT NOT NULL,
    name TEXT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE financial_movements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id UUID NOT NULL REFERENCES financial_accounts(id),
    amount_idr BIGINT NOT NULL,
    movement_type TEXT NOT NULL,
    reference_type TEXT,
    reference_id UUID,
    movement_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by UUID REFERENCES users(id)
);

CREATE TABLE sales_remittances (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    branch_id UUID NOT NULL REFERENCES branches(id),
    sales_employee_id UUID NOT NULL REFERENCES employees(id),
    remittance_date DATE NOT NULL,
    amount_idr BIGINT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    verified_by UUID REFERENCES users(id),
    verified_at TIMESTAMPTZ,
    idempotency_key TEXT UNIQUE
);

CREATE TABLE branch_remittances (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    branch_id UUID NOT NULL REFERENCES branches(id),
    amount_idr BIGINT NOT NULL,
    remitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    status TEXT NOT NULL DEFAULT 'pending',
    verified_by UUID REFERENCES users(id),
    idempotency_key TEXT UNIQUE
);

-- Returns
CREATE TABLE return_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    branch_id UUID NOT NULL REFERENCES branches(id),
    customer_id UUID NOT NULL REFERENCES customers(id),
    status TEXT NOT NULL DEFAULT 'requested',
    requested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    verified_at TIMESTAMPTZ,
    verified_by UUID REFERENCES users(id)
);

CREATE TABLE return_request_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    return_id UUID NOT NULL REFERENCES return_requests(id) ON DELETE CASCADE,
    product_id UUID NOT NULL REFERENCES products(id),
    qty_pcs INT NOT NULL CHECK (qty_pcs > 0),
    exchange_product_id UUID REFERENCES products(id),
    exchange_qty_pcs INT
);

-- Notifications & files
CREATE TABLE files (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    storage_path TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size_bytes BIGINT NOT NULL,
    uploaded_by UUID REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id),
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    deep_link TEXT,
    read_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE device_push_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id),
    platform TEXT NOT NULL,
    token TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, platform)
);

CREATE TABLE announcements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    target_roles TEXT[],
    published_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    published_by UUID REFERENCES users(id)
);

-- Sync
CREATE TABLE sync_devices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id),
    device_key TEXT NOT NULL UNIQUE,
    last_sync_at TIMESTAMPTZ,
    registered_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE sync_outbox (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    device_id UUID NOT NULL REFERENCES sync_devices(id),
    entity_type TEXT NOT NULL,
    payload JSONB NOT NULL,
    idempotency_key TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'pending',
    attempts INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE sync_conflicts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    device_id UUID NOT NULL REFERENCES sync_devices(id),
    entity_type TEXT NOT NULL,
    client_payload JSONB NOT NULL,
    server_payload JSONB NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    resolved_at TIMESTAMPTZ,
    resolved_by UUID REFERENCES users(id)
);

CREATE TABLE idempotency_keys (
    key TEXT PRIMARY KEY,
    response_status INT,
    response_body JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL
);

-- System
CREATE TABLE system_settings (
    key TEXT PRIMARY KEY,
    value JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE backup_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    backup_type TEXT NOT NULL,
    storage_path TEXT NOT NULL,
    checksum_sha256 TEXT,
    verified_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- +goose Down
DROP TABLE IF EXISTS backup_records, system_settings, idempotency_keys, sync_conflicts, sync_outbox, sync_devices;
DROP TABLE IF EXISTS announcements, device_push_tokens, notifications, files;
DROP TABLE IF EXISTS return_request_items, return_requests;
DROP TABLE IF EXISTS branch_remittances, sales_remittances, financial_movements, financial_accounts;
DROP TABLE IF EXISTS biop_reimbursements, biop_expenses, expense_categories;
DROP TABLE IF EXISTS fee_payouts, daily_fee_results, fee_tiers, fee_policy_versions, fee_policies;
DROP TABLE IF EXISTS transaction_corrections, daily_closings;
DROP TABLE IF EXISTS partner_order_items, partner_orders;
DROP TABLE IF EXISTS sales_transaction_payments, sales_transaction_items, sales_transactions;
DROP TABLE IF EXISTS visits, sales_route_stops, sales_routes;
DROP TABLE IF EXISTS partner_accounts, customer_branch_history, customers;
DROP TABLE IF EXISTS sales_manifest_items, sales_manifests;
DROP TABLE IF EXISTS stock_adjustments, stock_opname_items, stock_opnames, stock_movements, inventory_balances;
DROP TABLE IF EXISTS branch_goods_receipts, distribution_shipment_items, distribution_shipments;
DROP TABLE IF EXISTS distribution_request_items, distribution_requests;
DROP TABLE IF EXISTS goods_receipt_items, goods_receipts, suppliers;
DROP TABLE IF EXISTS product_prices, price_versions, product_photos, products, categories, brands;
DROP TABLE IF EXISTS audit_logs, sessions, user_roles, employees, users, role_permissions, permissions, roles;
DROP TABLE IF EXISTS branch_bank_accounts, branch_profiles, branches, companies;