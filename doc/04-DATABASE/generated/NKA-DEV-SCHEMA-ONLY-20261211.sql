--
-- PostgreSQL database dump
--

-- Dumped from database version 16.4 (Debian 16.4-1.pgdg110+2)
-- Dumped by pg_dump version 16.4 (Debian 16.4-1.pgdg110+2)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: tiger; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA tiger;


--
-- Name: tiger_data; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA tiger_data;


--
-- Name: topology; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA topology;


--
-- Name: SCHEMA topology; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON SCHEMA topology IS 'PostGIS Topology schema';


--
-- Name: fuzzystrmatch; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS fuzzystrmatch WITH SCHEMA public;


--
-- Name: EXTENSION fuzzystrmatch; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION fuzzystrmatch IS 'determine similarities and distance between strings';


--
-- Name: pgcrypto; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA public;


--
-- Name: EXTENSION pgcrypto; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION pgcrypto IS 'cryptographic functions';


--
-- Name: postgis; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS postgis WITH SCHEMA public;


--
-- Name: EXTENSION postgis; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION postgis IS 'PostGIS geometry and geography spatial types and functions';


--
-- Name: postgis_tiger_geocoder; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS postgis_tiger_geocoder WITH SCHEMA tiger;


--
-- Name: EXTENSION postgis_tiger_geocoder; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION postgis_tiger_geocoder IS 'PostGIS tiger geocoder and reverse geocoder';


--
-- Name: postgis_topology; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS postgis_topology WITH SCHEMA topology;


--
-- Name: EXTENSION postgis_topology; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION postgis_topology IS 'PostGIS topology spatial types and functions';


--
-- Name: reject_transaction_correction_mutation(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.reject_transaction_correction_mutation() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    RAISE EXCEPTION 'transaction correction history is append-only';
END;
$$;


--
-- Name: touch_sync_outbox_updated_at(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.touch_sync_outbox_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    NEW.updated_at = clock_timestamp();
    RETURN NEW;
END;
$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: announcements; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.announcements (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    title text NOT NULL,
    body text NOT NULL,
    target_roles text[],
    published_at timestamp with time zone DEFAULT now() NOT NULL,
    published_by uuid,
    branch_id uuid
);


--
-- Name: audit_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.audit_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    actor_user_id uuid,
    branch_id uuid,
    action text NOT NULL,
    entity_type text NOT NULL,
    entity_id uuid,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: backup_records; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.backup_records (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    backup_type text NOT NULL,
    storage_path text NOT NULL,
    checksum_sha256 text,
    verified_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: biop_expenses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.biop_expenses (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    branch_id uuid NOT NULL,
    category_id uuid NOT NULL,
    amount_idr bigint NOT NULL,
    description text,
    expense_date date NOT NULL,
    photo_file_id uuid,
    status text DEFAULT 'recorded'::text NOT NULL,
    verified_by uuid,
    verified_at timestamp with time zone,
    recorded_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT biop_expenses_amount_positive CHECK ((amount_idr > 0))
);


--
-- Name: biop_reimbursements; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.biop_reimbursements (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    expense_id uuid NOT NULL,
    amount_idr bigint NOT NULL,
    reimbursed_at timestamp with time zone DEFAULT now() NOT NULL,
    reimbursed_by uuid,
    idempotency_key text,
    financial_account_id uuid,
    CONSTRAINT biop_reimbursements_amount_positive CHECK ((amount_idr > 0))
);


--
-- Name: biop_sales_liabilities; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.biop_sales_liabilities (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    expense_id uuid NOT NULL,
    sales_employee_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    amount_idr bigint NOT NULL,
    recorded_by uuid NOT NULL,
    idempotency_key text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT biop_sales_liabilities_amount_idr_check CHECK ((amount_idr > 0))
);


--
-- Name: branch_bank_accounts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.branch_bank_accounts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    branch_id uuid NOT NULL,
    bank_name text NOT NULL,
    account_number text NOT NULL,
    account_holder text NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: branch_fee_payouts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.branch_fee_payouts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    branch_id uuid NOT NULL,
    fee_date date NOT NULL,
    amount_idr bigint NOT NULL,
    paid_at timestamp with time zone DEFAULT now() NOT NULL,
    paid_by uuid,
    idempotency_key text NOT NULL,
    financial_account_id uuid,
    CONSTRAINT branch_fee_payouts_amount_idr_check CHECK ((amount_idr > 0))
);


--
-- Name: branch_goods_receipts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.branch_goods_receipts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    shipment_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    received_at timestamp with time zone,
    status text DEFAULT 'pending'::text NOT NULL,
    received_by uuid
);


--
-- Name: branch_profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.branch_profiles (
    branch_id uuid NOT NULL,
    display_name text,
    logo_file_id uuid,
    primary_color text,
    settings jsonb DEFAULT '{}'::jsonb NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: branch_remittances; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.branch_remittances (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    branch_id uuid NOT NULL,
    amount_idr bigint NOT NULL,
    remitted_at timestamp with time zone DEFAULT now() NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    verified_by uuid,
    idempotency_key text,
    financial_account_id uuid,
    CONSTRAINT branch_remittances_amount_positive CHECK ((amount_idr > 0))
);


--
-- Name: branches; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.branches (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    address text,
    phone text,
    is_active boolean DEFAULT true NOT NULL,
    location public.geography(Point,4326),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: brands; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.brands (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    is_active boolean DEFAULT true NOT NULL
);


--
-- Name: categories; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.categories (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    parent_id uuid,
    is_active boolean DEFAULT true NOT NULL
);


--
-- Name: companies; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.companies (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    legal_name text NOT NULL,
    trade_name text DEFAULT 'NIAGA KITA ABADI'::text NOT NULL,
    tagline text DEFAULT 'DISTRIBUSI & PERDAGANGAN'::text NOT NULL,
    motto text DEFAULT 'Dari Kita, Oleh Kita dan Untuk Kita'::text NOT NULL,
    npwp text,
    address text,
    phone text,
    email text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: customer_branch_history; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.customer_branch_history (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    customer_id uuid NOT NULL,
    from_branch_id uuid,
    to_branch_id uuid NOT NULL,
    moved_at timestamp with time zone DEFAULT now() NOT NULL,
    moved_by uuid
);


--
-- Name: customers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.customers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    branch_id uuid NOT NULL,
    name text NOT NULL,
    address text NOT NULL,
    phone text NOT NULL,
    location public.geography(Point,4326),
    photo_file_id uuid,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: daily_closings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.daily_closings (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    branch_id uuid NOT NULL,
    closing_date date NOT NULL,
    status text DEFAULT 'open'::text NOT NULL,
    finalized_at timestamp with time zone,
    finalized_by uuid
);


--
-- Name: daily_fee_results; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.daily_fee_results (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    branch_id uuid NOT NULL,
    employee_id uuid,
    fee_date date NOT NULL,
    scope text NOT NULL,
    amount_idr bigint NOT NULL,
    finalized boolean DEFAULT false NOT NULL,
    payout_id uuid,
    CONSTRAINT daily_fee_results_amount_nonnegative CHECK ((amount_idr >= 0))
);


--
-- Name: device_push_tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.device_push_tokens (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    platform text NOT NULL,
    token text NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: distribution_request_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.distribution_request_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    request_id uuid NOT NULL,
    product_id uuid NOT NULL,
    qty_pcs integer NOT NULL,
    CONSTRAINT distribution_request_items_qty_pcs_check CHECK ((qty_pcs > 0))
);


--
-- Name: distribution_requests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.distribution_requests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    request_number text NOT NULL,
    branch_id uuid NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: distribution_shipment_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.distribution_shipment_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    shipment_id uuid NOT NULL,
    product_id uuid NOT NULL,
    qty_pcs integer NOT NULL,
    CONSTRAINT distribution_shipment_items_qty_pcs_check CHECK ((qty_pcs > 0))
);


--
-- Name: distribution_shipments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.distribution_shipments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    shipment_number text NOT NULL,
    request_id uuid,
    status text DEFAULT 'draft'::text NOT NULL,
    dispatched_at timestamp with time zone,
    created_by uuid
);


--
-- Name: employee_branch_history; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.employee_branch_history (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    employee_id uuid NOT NULL,
    from_branch_id uuid,
    to_branch_id uuid NOT NULL,
    moved_by uuid NOT NULL,
    moved_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: employees; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.employees (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    employee_code text NOT NULL,
    branch_id uuid,
    hired_at date,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: expense_categories; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.expense_categories (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    is_active boolean DEFAULT true NOT NULL
);


--
-- Name: fee_correction_adjustments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fee_correction_adjustments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    correction_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    employee_id uuid,
    fee_date date NOT NULL,
    scope text NOT NULL,
    policy_version_id uuid,
    before_fee_idr bigint NOT NULL,
    corrected_fee_idr bigint NOT NULL,
    delta_idr bigint NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT fee_correction_adjustments_check CHECK ((((scope = 'SALES'::text) AND (employee_id IS NOT NULL)) OR ((scope = 'BRANCH'::text) AND (employee_id IS NULL)))),
    CONSTRAINT fee_correction_adjustments_scope_check CHECK ((scope = ANY (ARRAY['SALES'::text, 'BRANCH'::text])))
);


--
-- Name: fee_payouts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fee_payouts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    employee_id uuid NOT NULL,
    amount_idr bigint NOT NULL,
    paid_at timestamp with time zone DEFAULT now() NOT NULL,
    paid_by uuid,
    idempotency_key text,
    financial_account_id uuid,
    fee_date date,
    scope text DEFAULT 'SALES'::text NOT NULL,
    CONSTRAINT fee_payouts_amount_positive CHECK ((amount_idr > 0)),
    CONSTRAINT fee_payouts_scope_check CHECK ((scope = 'SALES'::text))
);


--
-- Name: fee_policies; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fee_policies (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    scope text NOT NULL,
    branch_id uuid,
    name text NOT NULL,
    is_active boolean DEFAULT true NOT NULL
);


--
-- Name: fee_policy_versions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fee_policy_versions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    policy_id uuid NOT NULL,
    effective_at timestamp with time zone NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: fee_tiers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fee_tiers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    version_id uuid NOT NULL,
    min_carton_equivalent numeric(12,4) NOT NULL,
    max_carton_equivalent numeric(12,4),
    rate_idr bigint NOT NULL,
    CONSTRAINT fee_tiers_max_above_min CHECK (((max_carton_equivalent IS NULL) OR (max_carton_equivalent > min_carton_equivalent))),
    CONSTRAINT fee_tiers_min_nonnegative CHECK ((min_carton_equivalent >= (0)::numeric)),
    CONSTRAINT fee_tiers_rate_nonnegative CHECK ((rate_idr >= 0))
);


--
-- Name: files; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.files (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    storage_path text NOT NULL,
    mime_type text NOT NULL,
    size_bytes bigint NOT NULL,
    uploaded_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    sha256 text,
    CONSTRAINT files_sha256_check CHECK (((sha256 IS NULL) OR (sha256 ~ '^[0-9a-f]{64}$'::text)))
);


--
-- Name: financial_accounts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.financial_accounts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    branch_id uuid,
    account_type text NOT NULL,
    name text NOT NULL,
    is_active boolean DEFAULT true NOT NULL
);


--
-- Name: financial_movements; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.financial_movements (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    account_id uuid NOT NULL,
    amount_idr bigint NOT NULL,
    movement_type text NOT NULL,
    reference_type text,
    reference_id uuid,
    movement_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by uuid,
    idempotency_key text,
    CONSTRAINT financial_movements_direction_sign CHECK ((((movement_type = ANY (ARRAY['fee_sales_payout'::text, 'fee_branch_payout'::text])) AND (amount_idr < 0)) OR ((movement_type <> ALL (ARRAY['fee_sales_payout'::text, 'fee_branch_payout'::text])) AND (amount_idr >= 0))))
);


--
-- Name: goods_receipt_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.goods_receipt_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    goods_receipt_id uuid NOT NULL,
    product_id uuid NOT NULL,
    qty_pcs integer NOT NULL,
    CONSTRAINT goods_receipt_items_qty_pcs_check CHECK ((qty_pcs > 0))
);


--
-- Name: goods_receipts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.goods_receipts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    receipt_number text NOT NULL,
    supplier_id uuid NOT NULL,
    branch_id uuid,
    received_at timestamp with time zone DEFAULT now() NOT NULL,
    status text DEFAULT 'draft'::text NOT NULL,
    created_by uuid,
    confirmed_at timestamp with time zone
);


--
-- Name: goose_db_version; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.goose_db_version (
    id integer NOT NULL,
    version_id bigint NOT NULL,
    is_applied boolean NOT NULL,
    tstamp timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: goose_db_version_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.goose_db_version ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME public.goose_db_version_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: idempotency_keys; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.idempotency_keys (
    key text NOT NULL,
    response_status integer,
    response_body jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone NOT NULL
);


--
-- Name: inventory_balances; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.inventory_balances (
    branch_id uuid NOT NULL,
    product_id uuid NOT NULL,
    qty_pcs integer DEFAULT 0 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT inventory_balances_qty_pcs_check CHECK ((qty_pcs >= 0))
);


--
-- Name: notifications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notifications (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    title text NOT NULL,
    body text NOT NULL,
    deep_link text,
    read_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: partner_accounts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.partner_accounts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    customer_id uuid NOT NULL,
    user_id uuid NOT NULL,
    activated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: partner_order_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.partner_order_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    order_id uuid NOT NULL,
    product_id uuid NOT NULL,
    qty_pcs integer NOT NULL,
    qty_cartons integer DEFAULT 0 NOT NULL,
    price_pcs bigint DEFAULT 0 NOT NULL,
    price_carton bigint DEFAULT 0 NOT NULL,
    line_total bigint DEFAULT 0 NOT NULL,
    CONSTRAINT partner_order_items_line_total_check CHECK ((line_total >= 0)),
    CONSTRAINT partner_order_items_price_carton_check CHECK ((price_carton >= 0)),
    CONSTRAINT partner_order_items_price_pcs_check CHECK ((price_pcs >= 0)),
    CONSTRAINT partner_order_items_qty_cartons_check CHECK ((qty_cartons >= 0)),
    CONSTRAINT partner_order_items_qty_pcs_check CHECK ((qty_pcs > 0))
);


--
-- Name: partner_orders; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.partner_orders (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    order_number text NOT NULL,
    customer_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    status text DEFAULT 'submitted'::text NOT NULL,
    assigned_to uuid,
    claimed_by uuid,
    submitted_at timestamp with time zone DEFAULT now() NOT NULL,
    realized_transaction_id uuid
);


--
-- Name: permissions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.permissions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code text NOT NULL,
    domain text NOT NULL,
    action text NOT NULL
);


--
-- Name: price_versions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.price_versions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    version_code text NOT NULL,
    effective_at timestamp with time zone NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: product_photos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.product_photos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    product_id uuid NOT NULL,
    file_id uuid NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL
);


--
-- Name: product_prices; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.product_prices (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    product_id uuid NOT NULL,
    price_version_id uuid NOT NULL,
    price_pcs bigint NOT NULL,
    price_carton bigint NOT NULL,
    CONSTRAINT product_prices_price_carton_check CHECK ((price_carton >= 0)),
    CONSTRAINT product_prices_price_pcs_check CHECK ((price_pcs >= 0))
);


--
-- Name: products; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.products (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    sku text NOT NULL,
    name text NOT NULL,
    brand_id uuid,
    category_id uuid,
    barcode text,
    pcs_per_carton integer NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT products_pcs_per_carton_check CHECK ((pcs_per_carton > 0))
);


--
-- Name: return_request_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.return_request_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    return_id uuid NOT NULL,
    product_id uuid NOT NULL,
    qty_pcs integer NOT NULL,
    exchange_product_id uuid,
    exchange_qty_pcs integer,
    CONSTRAINT return_request_items_qty_pcs_check CHECK ((qty_pcs > 0))
);


--
-- Name: return_requests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.return_requests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    branch_id uuid NOT NULL,
    customer_id uuid NOT NULL,
    status text DEFAULT 'requested'::text NOT NULL,
    requested_at timestamp with time zone DEFAULT now() NOT NULL,
    verified_at timestamp with time zone,
    verified_by uuid
);


--
-- Name: role_permissions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.role_permissions (
    role_id uuid NOT NULL,
    permission_id uuid NOT NULL
);


--
-- Name: roles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.roles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code text NOT NULL,
    name text NOT NULL
);


--
-- Name: sales_manifest_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sales_manifest_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    manifest_id uuid NOT NULL,
    product_id uuid NOT NULL,
    carry_qty_pcs integer DEFAULT 0 NOT NULL,
    return_qty_pcs integer DEFAULT 0 NOT NULL,
    addition_qty_pcs integer DEFAULT 0 NOT NULL,
    sold_qty_pcs integer DEFAULT 0 NOT NULL,
    remaining_qty_pcs integer DEFAULT 0 NOT NULL,
    difference_qty_pcs integer DEFAULT 0 NOT NULL,
    returned_qty_pcs integer,
    return_confirmed_at timestamp with time zone,
    return_confirmed_by uuid,
    CONSTRAINT sales_manifest_items_remaining_qty_pcs_check CHECK ((remaining_qty_pcs >= 0)),
    CONSTRAINT sales_manifest_items_returned_qty_pcs_check CHECK (((returned_qty_pcs IS NULL) OR (returned_qty_pcs >= 0))),
    CONSTRAINT sales_manifest_items_sold_qty_pcs_check CHECK ((sold_qty_pcs >= 0))
);


--
-- Name: sales_manifests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sales_manifests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    manifest_number text NOT NULL,
    branch_id uuid NOT NULL,
    sales_employee_id uuid NOT NULL,
    manifest_date date NOT NULL,
    status text DEFAULT 'open'::text NOT NULL,
    verified_at timestamp with time zone,
    closed_at timestamp with time zone,
    verified_by uuid,
    closed_by uuid
);


--
-- Name: sales_remittances; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sales_remittances (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    branch_id uuid NOT NULL,
    sales_employee_id uuid NOT NULL,
    remittance_date date NOT NULL,
    amount_idr bigint NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    verified_by uuid,
    verified_at timestamp with time zone,
    idempotency_key text,
    financial_account_id uuid,
    CONSTRAINT sales_remittances_amount_positive CHECK ((amount_idr > 0))
);


--
-- Name: sales_route_stops; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sales_route_stops (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    route_id uuid NOT NULL,
    customer_id uuid NOT NULL,
    stop_order integer NOT NULL,
    planned_at timestamp with time zone
);


--
-- Name: sales_route_template_days; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sales_route_template_days (
    template_id uuid NOT NULL,
    day_of_week smallint NOT NULL,
    CONSTRAINT sales_route_template_days_day_of_week_check CHECK (((day_of_week >= 1) AND (day_of_week <= 7)))
);


--
-- Name: sales_route_template_stops; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sales_route_template_stops (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    template_id uuid NOT NULL,
    customer_id uuid NOT NULL,
    stop_order integer NOT NULL,
    CONSTRAINT sales_route_template_stops_stop_order_check CHECK ((stop_order > 0))
);


--
-- Name: sales_route_templates; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sales_route_templates (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    branch_id uuid NOT NULL,
    sales_employee_id uuid NOT NULL,
    name text NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: sales_routes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sales_routes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    branch_id uuid NOT NULL,
    sales_employee_id uuid NOT NULL,
    route_date date NOT NULL,
    status text DEFAULT 'planned'::text NOT NULL,
    started_at timestamp with time zone,
    completed_at timestamp with time zone,
    source_template_id uuid
);


--
-- Name: sales_transaction_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sales_transaction_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    transaction_id uuid NOT NULL,
    product_id uuid NOT NULL,
    qty_pcs integer NOT NULL,
    unit_price_pcs bigint NOT NULL,
    line_total bigint NOT NULL,
    CONSTRAINT sales_transaction_items_qty_pcs_check CHECK ((qty_pcs > 0))
);


--
-- Name: sales_transaction_payments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sales_transaction_payments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    transaction_id uuid NOT NULL,
    payment_method text NOT NULL,
    amount bigint NOT NULL,
    attachment_file_id uuid,
    paid_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT sales_transaction_payments_amount_check CHECK ((amount > 0))
);


--
-- Name: sales_transactions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sales_transactions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    transaction_number text NOT NULL,
    branch_id uuid NOT NULL,
    customer_id uuid,
    sales_employee_id uuid NOT NULL,
    transaction_type text NOT NULL,
    status text DEFAULT 'draft'::text NOT NULL,
    transaction_at timestamp with time zone DEFAULT now() NOT NULL,
    subtotal bigint DEFAULT 0 NOT NULL,
    verified_at timestamp with time zone,
    verified_by uuid,
    finalized_at timestamp with time zone,
    price_version_id uuid,
    idempotency_key text,
    version integer DEFAULT 1 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    sales_manifest_id uuid,
    sales_source text DEFAULT 'store'::text NOT NULL,
    CONSTRAINT sales_transactions_sales_source_check CHECK ((sales_source = ANY (ARRAY['store'::text, 'retail'::text])))
);


--
-- Name: sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sessions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    token_hash text NOT NULL,
    refresh_hash text,
    user_agent text,
    ip_address inet,
    expires_at timestamp with time zone NOT NULL,
    revoked_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: stock_adjustments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.stock_adjustments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    branch_id uuid NOT NULL,
    product_id uuid NOT NULL,
    qty_pcs integer NOT NULL,
    reason text NOT NULL,
    adjustment_type text NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    confirmed_by uuid,
    confirmed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: stock_movements; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.stock_movements (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    branch_id uuid NOT NULL,
    product_id uuid NOT NULL,
    qty_pcs integer NOT NULL,
    movement_type text NOT NULL,
    reference_type text,
    reference_id uuid,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: stock_opname_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.stock_opname_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    opname_id uuid NOT NULL,
    product_id uuid NOT NULL,
    system_qty_pcs integer NOT NULL,
    physical_qty_pcs integer NOT NULL,
    manifest_carry_qty_pcs integer DEFAULT 0 NOT NULL
);


--
-- Name: stock_opnames; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.stock_opnames (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    branch_id uuid NOT NULL,
    status text DEFAULT 'draft'::text NOT NULL,
    opname_date date NOT NULL,
    submitted_at timestamp with time zone,
    confirmed_at timestamp with time zone,
    created_by uuid
);


--
-- Name: suppliers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.suppliers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    phone text,
    address text,
    is_active boolean DEFAULT true NOT NULL
);


--
-- Name: sync_conflicts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sync_conflicts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    device_id uuid NOT NULL,
    entity_type text NOT NULL,
    client_payload jsonb NOT NULL,
    server_payload jsonb NOT NULL,
    status text DEFAULT 'open'::text NOT NULL,
    resolved_at timestamp with time zone,
    resolved_by uuid,
    sync_outbox_id uuid
);


--
-- Name: sync_devices; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sync_devices (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    device_key text NOT NULL,
    last_sync_at timestamp with time zone,
    registered_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: sync_outbox; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sync_outbox (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    device_id uuid NOT NULL,
    entity_type text NOT NULL,
    payload jsonb NOT NULL,
    idempotency_key text NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);


--
-- Name: system_settings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.system_settings (
    key text NOT NULL,
    value jsonb NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: transaction_corrections; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.transaction_corrections (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    transaction_id uuid NOT NULL,
    corrected_by uuid NOT NULL,
    reason text NOT NULL,
    before_snapshot jsonb NOT NULL,
    after_snapshot jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: user_roles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_roles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    role_id uuid NOT NULL,
    branch_id uuid,
    is_primary boolean DEFAULT false NOT NULL
);


--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    username text NOT NULL,
    email text,
    phone text,
    password_hash text NOT NULL,
    full_name text NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    must_change_password boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: visits; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.visits (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    customer_id uuid NOT NULL,
    sales_employee_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    check_in_at timestamp with time zone,
    check_out_at timestamp with time zone,
    check_in_location public.geography(Point,4326),
    gps_warning_reason text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    no_order_reason text,
    CONSTRAINT visits_no_order_reason_check CHECK (((no_order_reason IS NULL) OR (length(btrim(no_order_reason)) > 0)))
);


--
-- Name: announcements announcements_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.announcements
    ADD CONSTRAINT announcements_pkey PRIMARY KEY (id);


--
-- Name: audit_logs audit_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_pkey PRIMARY KEY (id);


--
-- Name: backup_records backup_records_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.backup_records
    ADD CONSTRAINT backup_records_pkey PRIMARY KEY (id);


--
-- Name: biop_expenses biop_expenses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.biop_expenses
    ADD CONSTRAINT biop_expenses_pkey PRIMARY KEY (id);


--
-- Name: biop_reimbursements biop_reimbursements_expense_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.biop_reimbursements
    ADD CONSTRAINT biop_reimbursements_expense_id_key UNIQUE (expense_id);


--
-- Name: biop_reimbursements biop_reimbursements_idempotency_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.biop_reimbursements
    ADD CONSTRAINT biop_reimbursements_idempotency_key_key UNIQUE (idempotency_key);


--
-- Name: biop_reimbursements biop_reimbursements_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.biop_reimbursements
    ADD CONSTRAINT biop_reimbursements_pkey PRIMARY KEY (id);


--
-- Name: biop_sales_liabilities biop_sales_liabilities_expense_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.biop_sales_liabilities
    ADD CONSTRAINT biop_sales_liabilities_expense_id_key UNIQUE (expense_id);


--
-- Name: biop_sales_liabilities biop_sales_liabilities_idempotency_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.biop_sales_liabilities
    ADD CONSTRAINT biop_sales_liabilities_idempotency_key_key UNIQUE (idempotency_key);


--
-- Name: biop_sales_liabilities biop_sales_liabilities_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.biop_sales_liabilities
    ADD CONSTRAINT biop_sales_liabilities_pkey PRIMARY KEY (id);


--
-- Name: branch_bank_accounts branch_bank_accounts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branch_bank_accounts
    ADD CONSTRAINT branch_bank_accounts_pkey PRIMARY KEY (id);


--
-- Name: branch_fee_payouts branch_fee_payouts_idempotency_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branch_fee_payouts
    ADD CONSTRAINT branch_fee_payouts_idempotency_key_key UNIQUE (idempotency_key);


--
-- Name: branch_fee_payouts branch_fee_payouts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branch_fee_payouts
    ADD CONSTRAINT branch_fee_payouts_pkey PRIMARY KEY (id);


--
-- Name: branch_goods_receipts branch_goods_receipts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branch_goods_receipts
    ADD CONSTRAINT branch_goods_receipts_pkey PRIMARY KEY (id);


--
-- Name: branch_profiles branch_profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branch_profiles
    ADD CONSTRAINT branch_profiles_pkey PRIMARY KEY (branch_id);


--
-- Name: branch_remittances branch_remittances_idempotency_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branch_remittances
    ADD CONSTRAINT branch_remittances_idempotency_key_key UNIQUE (idempotency_key);


--
-- Name: branch_remittances branch_remittances_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branch_remittances
    ADD CONSTRAINT branch_remittances_pkey PRIMARY KEY (id);


--
-- Name: branches branches_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branches
    ADD CONSTRAINT branches_code_key UNIQUE (code);


--
-- Name: branches branches_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branches
    ADD CONSTRAINT branches_pkey PRIMARY KEY (id);


--
-- Name: brands brands_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.brands
    ADD CONSTRAINT brands_name_key UNIQUE (name);


--
-- Name: brands brands_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.brands
    ADD CONSTRAINT brands_pkey PRIMARY KEY (id);


--
-- Name: categories categories_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categories
    ADD CONSTRAINT categories_pkey PRIMARY KEY (id);


--
-- Name: companies companies_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.companies
    ADD CONSTRAINT companies_pkey PRIMARY KEY (id);


--
-- Name: customer_branch_history customer_branch_history_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customer_branch_history
    ADD CONSTRAINT customer_branch_history_pkey PRIMARY KEY (id);


--
-- Name: customers customers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customers
    ADD CONSTRAINT customers_pkey PRIMARY KEY (id);


--
-- Name: daily_closings daily_closings_branch_id_closing_date_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.daily_closings
    ADD CONSTRAINT daily_closings_branch_id_closing_date_key UNIQUE (branch_id, closing_date);


--
-- Name: daily_closings daily_closings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.daily_closings
    ADD CONSTRAINT daily_closings_pkey PRIMARY KEY (id);


--
-- Name: daily_fee_results daily_fee_results_branch_id_employee_id_fee_date_scope_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.daily_fee_results
    ADD CONSTRAINT daily_fee_results_branch_id_employee_id_fee_date_scope_key UNIQUE (branch_id, employee_id, fee_date, scope);


--
-- Name: daily_fee_results daily_fee_results_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.daily_fee_results
    ADD CONSTRAINT daily_fee_results_pkey PRIMARY KEY (id);


--
-- Name: device_push_tokens device_push_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.device_push_tokens
    ADD CONSTRAINT device_push_tokens_pkey PRIMARY KEY (id);


--
-- Name: device_push_tokens device_push_tokens_user_platform_token_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.device_push_tokens
    ADD CONSTRAINT device_push_tokens_user_platform_token_key UNIQUE (user_id, platform, token);


--
-- Name: distribution_request_items distribution_request_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.distribution_request_items
    ADD CONSTRAINT distribution_request_items_pkey PRIMARY KEY (id);


--
-- Name: distribution_requests distribution_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.distribution_requests
    ADD CONSTRAINT distribution_requests_pkey PRIMARY KEY (id);


--
-- Name: distribution_requests distribution_requests_request_number_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.distribution_requests
    ADD CONSTRAINT distribution_requests_request_number_key UNIQUE (request_number);


--
-- Name: distribution_shipment_items distribution_shipment_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.distribution_shipment_items
    ADD CONSTRAINT distribution_shipment_items_pkey PRIMARY KEY (id);


--
-- Name: distribution_shipments distribution_shipments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.distribution_shipments
    ADD CONSTRAINT distribution_shipments_pkey PRIMARY KEY (id);


--
-- Name: distribution_shipments distribution_shipments_shipment_number_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.distribution_shipments
    ADD CONSTRAINT distribution_shipments_shipment_number_key UNIQUE (shipment_number);


--
-- Name: employee_branch_history employee_branch_history_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_branch_history
    ADD CONSTRAINT employee_branch_history_pkey PRIMARY KEY (id);


--
-- Name: employees employees_employee_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employees
    ADD CONSTRAINT employees_employee_code_key UNIQUE (employee_code);


--
-- Name: employees employees_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employees
    ADD CONSTRAINT employees_pkey PRIMARY KEY (id);


--
-- Name: employees employees_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employees
    ADD CONSTRAINT employees_user_id_key UNIQUE (user_id);


--
-- Name: expense_categories expense_categories_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.expense_categories
    ADD CONSTRAINT expense_categories_code_key UNIQUE (code);


--
-- Name: expense_categories expense_categories_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.expense_categories
    ADD CONSTRAINT expense_categories_pkey PRIMARY KEY (id);


--
-- Name: fee_correction_adjustments fee_correction_adjustments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fee_correction_adjustments
    ADD CONSTRAINT fee_correction_adjustments_pkey PRIMARY KEY (id);


--
-- Name: fee_payouts fee_payouts_idempotency_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fee_payouts
    ADD CONSTRAINT fee_payouts_idempotency_key_key UNIQUE (idempotency_key);


--
-- Name: fee_payouts fee_payouts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fee_payouts
    ADD CONSTRAINT fee_payouts_pkey PRIMARY KEY (id);


--
-- Name: fee_policies fee_policies_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fee_policies
    ADD CONSTRAINT fee_policies_pkey PRIMARY KEY (id);


--
-- Name: fee_policy_versions fee_policy_versions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fee_policy_versions
    ADD CONSTRAINT fee_policy_versions_pkey PRIMARY KEY (id);


--
-- Name: fee_tiers fee_tiers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fee_tiers
    ADD CONSTRAINT fee_tiers_pkey PRIMARY KEY (id);


--
-- Name: files files_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.files
    ADD CONSTRAINT files_pkey PRIMARY KEY (id);


--
-- Name: financial_accounts financial_accounts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.financial_accounts
    ADD CONSTRAINT financial_accounts_pkey PRIMARY KEY (id);


--
-- Name: financial_movements financial_movements_idempotency_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.financial_movements
    ADD CONSTRAINT financial_movements_idempotency_key_key UNIQUE (idempotency_key);


--
-- Name: financial_movements financial_movements_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.financial_movements
    ADD CONSTRAINT financial_movements_pkey PRIMARY KEY (id);


--
-- Name: goods_receipt_items goods_receipt_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.goods_receipt_items
    ADD CONSTRAINT goods_receipt_items_pkey PRIMARY KEY (id);


--
-- Name: goods_receipts goods_receipts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.goods_receipts
    ADD CONSTRAINT goods_receipts_pkey PRIMARY KEY (id);


--
-- Name: goods_receipts goods_receipts_receipt_number_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.goods_receipts
    ADD CONSTRAINT goods_receipts_receipt_number_key UNIQUE (receipt_number);


--
-- Name: goose_db_version goose_db_version_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.goose_db_version
    ADD CONSTRAINT goose_db_version_pkey PRIMARY KEY (id);


--
-- Name: idempotency_keys idempotency_keys_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.idempotency_keys
    ADD CONSTRAINT idempotency_keys_pkey PRIMARY KEY (key);


--
-- Name: inventory_balances inventory_balances_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_balances
    ADD CONSTRAINT inventory_balances_pkey PRIMARY KEY (branch_id, product_id);


--
-- Name: notifications notifications_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_pkey PRIMARY KEY (id);


--
-- Name: partner_accounts partner_accounts_customer_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.partner_accounts
    ADD CONSTRAINT partner_accounts_customer_id_key UNIQUE (customer_id);


--
-- Name: partner_accounts partner_accounts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.partner_accounts
    ADD CONSTRAINT partner_accounts_pkey PRIMARY KEY (id);


--
-- Name: partner_accounts partner_accounts_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.partner_accounts
    ADD CONSTRAINT partner_accounts_user_id_key UNIQUE (user_id);


--
-- Name: partner_order_items partner_order_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.partner_order_items
    ADD CONSTRAINT partner_order_items_pkey PRIMARY KEY (id);


--
-- Name: partner_orders partner_orders_order_number_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.partner_orders
    ADD CONSTRAINT partner_orders_order_number_key UNIQUE (order_number);


--
-- Name: partner_orders partner_orders_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.partner_orders
    ADD CONSTRAINT partner_orders_pkey PRIMARY KEY (id);


--
-- Name: permissions permissions_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.permissions
    ADD CONSTRAINT permissions_code_key UNIQUE (code);


--
-- Name: permissions permissions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.permissions
    ADD CONSTRAINT permissions_pkey PRIMARY KEY (id);


--
-- Name: price_versions price_versions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.price_versions
    ADD CONSTRAINT price_versions_pkey PRIMARY KEY (id);


--
-- Name: price_versions price_versions_version_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.price_versions
    ADD CONSTRAINT price_versions_version_code_key UNIQUE (version_code);


--
-- Name: product_photos product_photos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_photos
    ADD CONSTRAINT product_photos_pkey PRIMARY KEY (id);


--
-- Name: product_photos product_photos_product_id_file_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_photos
    ADD CONSTRAINT product_photos_product_id_file_id_key UNIQUE (product_id, file_id);


--
-- Name: product_prices product_prices_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_prices
    ADD CONSTRAINT product_prices_pkey PRIMARY KEY (id);


--
-- Name: product_prices product_prices_product_id_price_version_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_prices
    ADD CONSTRAINT product_prices_product_id_price_version_id_key UNIQUE (product_id, price_version_id);


--
-- Name: products products_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_pkey PRIMARY KEY (id);


--
-- Name: products products_sku_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_sku_key UNIQUE (sku);


--
-- Name: return_request_items return_request_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.return_request_items
    ADD CONSTRAINT return_request_items_pkey PRIMARY KEY (id);


--
-- Name: return_requests return_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.return_requests
    ADD CONSTRAINT return_requests_pkey PRIMARY KEY (id);


--
-- Name: role_permissions role_permissions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.role_permissions
    ADD CONSTRAINT role_permissions_pkey PRIMARY KEY (role_id, permission_id);


--
-- Name: roles roles_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.roles
    ADD CONSTRAINT roles_code_key UNIQUE (code);


--
-- Name: roles roles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.roles
    ADD CONSTRAINT roles_pkey PRIMARY KEY (id);


--
-- Name: sales_manifest_items sales_manifest_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_manifest_items
    ADD CONSTRAINT sales_manifest_items_pkey PRIMARY KEY (id);


--
-- Name: sales_manifests sales_manifests_manifest_number_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_manifests
    ADD CONSTRAINT sales_manifests_manifest_number_key UNIQUE (manifest_number);


--
-- Name: sales_manifests sales_manifests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_manifests
    ADD CONSTRAINT sales_manifests_pkey PRIMARY KEY (id);


--
-- Name: sales_remittances sales_remittances_idempotency_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_remittances
    ADD CONSTRAINT sales_remittances_idempotency_key_key UNIQUE (idempotency_key);


--
-- Name: sales_remittances sales_remittances_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_remittances
    ADD CONSTRAINT sales_remittances_pkey PRIMARY KEY (id);


--
-- Name: sales_route_stops sales_route_stops_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_route_stops
    ADD CONSTRAINT sales_route_stops_pkey PRIMARY KEY (id);


--
-- Name: sales_route_template_days sales_route_template_days_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_route_template_days
    ADD CONSTRAINT sales_route_template_days_pkey PRIMARY KEY (template_id, day_of_week);


--
-- Name: sales_route_template_stops sales_route_template_stops_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_route_template_stops
    ADD CONSTRAINT sales_route_template_stops_pkey PRIMARY KEY (id);


--
-- Name: sales_route_template_stops sales_route_template_stops_template_id_customer_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_route_template_stops
    ADD CONSTRAINT sales_route_template_stops_template_id_customer_id_key UNIQUE (template_id, customer_id);


--
-- Name: sales_route_template_stops sales_route_template_stops_template_id_stop_order_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_route_template_stops
    ADD CONSTRAINT sales_route_template_stops_template_id_stop_order_key UNIQUE (template_id, stop_order);


--
-- Name: sales_route_templates sales_route_templates_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_route_templates
    ADD CONSTRAINT sales_route_templates_pkey PRIMARY KEY (id);


--
-- Name: sales_routes sales_routes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_routes
    ADD CONSTRAINT sales_routes_pkey PRIMARY KEY (id);


--
-- Name: sales_transaction_items sales_transaction_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_transaction_items
    ADD CONSTRAINT sales_transaction_items_pkey PRIMARY KEY (id);


--
-- Name: sales_transaction_payments sales_transaction_payments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_transaction_payments
    ADD CONSTRAINT sales_transaction_payments_pkey PRIMARY KEY (id);


--
-- Name: sales_transactions sales_transactions_idempotency_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_transactions
    ADD CONSTRAINT sales_transactions_idempotency_key_key UNIQUE (idempotency_key);


--
-- Name: sales_transactions sales_transactions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_transactions
    ADD CONSTRAINT sales_transactions_pkey PRIMARY KEY (id);


--
-- Name: sales_transactions sales_transactions_transaction_number_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_transactions
    ADD CONSTRAINT sales_transactions_transaction_number_key UNIQUE (transaction_number);


--
-- Name: sessions sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT sessions_pkey PRIMARY KEY (id);


--
-- Name: sessions sessions_refresh_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT sessions_refresh_hash_key UNIQUE (refresh_hash);


--
-- Name: sessions sessions_token_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT sessions_token_hash_key UNIQUE (token_hash);


--
-- Name: stock_adjustments stock_adjustments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_adjustments
    ADD CONSTRAINT stock_adjustments_pkey PRIMARY KEY (id);


--
-- Name: stock_movements stock_movements_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_movements
    ADD CONSTRAINT stock_movements_pkey PRIMARY KEY (id);


--
-- Name: stock_opname_items stock_opname_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_opname_items
    ADD CONSTRAINT stock_opname_items_pkey PRIMARY KEY (id);


--
-- Name: stock_opnames stock_opnames_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_opnames
    ADD CONSTRAINT stock_opnames_pkey PRIMARY KEY (id);


--
-- Name: suppliers suppliers_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.suppliers
    ADD CONSTRAINT suppliers_code_key UNIQUE (code);


--
-- Name: suppliers suppliers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.suppliers
    ADD CONSTRAINT suppliers_pkey PRIMARY KEY (id);


--
-- Name: sync_conflicts sync_conflicts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sync_conflicts
    ADD CONSTRAINT sync_conflicts_pkey PRIMARY KEY (id);


--
-- Name: sync_devices sync_devices_device_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sync_devices
    ADD CONSTRAINT sync_devices_device_key_key UNIQUE (device_key);


--
-- Name: sync_devices sync_devices_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sync_devices
    ADD CONSTRAINT sync_devices_pkey PRIMARY KEY (id);


--
-- Name: sync_outbox sync_outbox_idempotency_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sync_outbox
    ADD CONSTRAINT sync_outbox_idempotency_key_key UNIQUE (idempotency_key);


--
-- Name: sync_outbox sync_outbox_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sync_outbox
    ADD CONSTRAINT sync_outbox_pkey PRIMARY KEY (id);


--
-- Name: system_settings system_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.system_settings
    ADD CONSTRAINT system_settings_pkey PRIMARY KEY (key);


--
-- Name: transaction_corrections transaction_corrections_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transaction_corrections
    ADD CONSTRAINT transaction_corrections_pkey PRIMARY KEY (id);


--
-- Name: user_roles user_roles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_pkey PRIMARY KEY (id);


--
-- Name: user_roles user_roles_user_id_role_id_branch_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_user_id_role_id_branch_id_key UNIQUE (user_id, role_id, branch_id);


--
-- Name: users users_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_email_key UNIQUE (email);


--
-- Name: users users_phone_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_phone_key UNIQUE (phone);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: users users_username_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_username_key UNIQUE (username);


--
-- Name: visits visits_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.visits
    ADD CONSTRAINT visits_pkey PRIMARY KEY (id);


--
-- Name: files_sha256_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX files_sha256_idx ON public.files USING btree (sha256) WHERE (sha256 IS NOT NULL);


--
-- Name: idx_announcements_scope; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_announcements_scope ON public.announcements USING btree (branch_id, published_at DESC);


--
-- Name: idx_audit_logs_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_audit_logs_created ON public.audit_logs USING btree (created_at DESC);


--
-- Name: idx_customers_branch; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_customers_branch ON public.customers USING btree (branch_id);


--
-- Name: idx_device_push_tokens_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_device_push_tokens_user ON public.device_push_tokens USING btree (user_id, platform);


--
-- Name: idx_employee_branch_history_employee; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_employee_branch_history_employee ON public.employee_branch_history USING btree (employee_id, moved_at DESC);


--
-- Name: idx_fee_correction_adjustment_period; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_fee_correction_adjustment_period ON public.fee_correction_adjustments USING btree (branch_id, fee_date, scope, employee_id);


--
-- Name: idx_fee_payout_employee_period; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_fee_payout_employee_period ON public.fee_payouts USING btree (employee_id, fee_date, scope);


--
-- Name: idx_route_templates_branch; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_route_templates_branch ON public.sales_route_templates USING btree (branch_id, is_active);


--
-- Name: idx_sales_transactions_manifest; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_sales_transactions_manifest ON public.sales_transactions USING btree (sales_manifest_id) WHERE (sales_manifest_id IS NOT NULL);


--
-- Name: idx_stock_movements_branch; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_stock_movements_branch ON public.stock_movements USING btree (branch_id, created_at DESC);


--
-- Name: uq_daily_fee_branch_scope; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_daily_fee_branch_scope ON public.daily_fee_results USING btree (branch_id, fee_date, scope) WHERE (employee_id IS NULL);


--
-- Name: uq_daily_fee_employee_scope; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_daily_fee_employee_scope ON public.daily_fee_results USING btree (branch_id, employee_id, fee_date, scope) WHERE (employee_id IS NOT NULL);


--
-- Name: uq_fee_correction_adjustment_scope; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_fee_correction_adjustment_scope ON public.fee_correction_adjustments USING btree (correction_id, scope, COALESCE(employee_id, '00000000-0000-0000-0000-000000000000'::uuid));


--
-- Name: uq_fee_policy_active_scope_branch; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_fee_policy_active_scope_branch ON public.fee_policies USING btree (scope, COALESCE(branch_id, '00000000-0000-0000-0000-000000000000'::uuid)) WHERE is_active;


--
-- Name: uq_financial_account_opening_balance; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_financial_account_opening_balance ON public.financial_movements USING btree (account_id) WHERE (movement_type = 'opening_balance'::text);


--
-- Name: uq_sales_manifest_item_product; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_sales_manifest_item_product ON public.sales_manifest_items USING btree (manifest_id, product_id);


--
-- Name: uq_sales_routes_template_date; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_sales_routes_template_date ON public.sales_routes USING btree (source_template_id, route_date) WHERE (source_template_id IS NOT NULL);


--
-- Name: uq_sync_conflict_outbox; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_sync_conflict_outbox ON public.sync_conflicts USING btree (sync_outbox_id) WHERE (sync_outbox_id IS NOT NULL);


--
-- Name: sync_outbox sync_outbox_touch_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER sync_outbox_touch_updated_at BEFORE UPDATE ON public.sync_outbox FOR EACH ROW EXECUTE FUNCTION public.touch_sync_outbox_updated_at();


--
-- Name: transaction_corrections transaction_corrections_append_only; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER transaction_corrections_append_only BEFORE DELETE OR UPDATE ON public.transaction_corrections FOR EACH ROW EXECUTE FUNCTION public.reject_transaction_correction_mutation();


--
-- Name: announcements announcements_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.announcements
    ADD CONSTRAINT announcements_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id);


--
-- Name: announcements announcements_published_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.announcements
    ADD CONSTRAINT announcements_published_by_fkey FOREIGN KEY (published_by) REFERENCES public.users(id);


--
-- Name: audit_logs audit_logs_actor_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_actor_user_id_fkey FOREIGN KEY (actor_user_id) REFERENCES public.users(id);


--
-- Name: audit_logs audit_logs_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id);


--
-- Name: biop_expenses biop_expenses_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.biop_expenses
    ADD CONSTRAINT biop_expenses_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id);


--
-- Name: biop_expenses biop_expenses_category_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.biop_expenses
    ADD CONSTRAINT biop_expenses_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.expense_categories(id);


--
-- Name: biop_expenses biop_expenses_recorded_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.biop_expenses
    ADD CONSTRAINT biop_expenses_recorded_by_fkey FOREIGN KEY (recorded_by) REFERENCES public.users(id);


--
-- Name: biop_expenses biop_expenses_verified_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.biop_expenses
    ADD CONSTRAINT biop_expenses_verified_by_fkey FOREIGN KEY (verified_by) REFERENCES public.users(id);


--
-- Name: biop_reimbursements biop_reimbursements_expense_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.biop_reimbursements
    ADD CONSTRAINT biop_reimbursements_expense_id_fkey FOREIGN KEY (expense_id) REFERENCES public.biop_expenses(id);


--
-- Name: biop_reimbursements biop_reimbursements_financial_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.biop_reimbursements
    ADD CONSTRAINT biop_reimbursements_financial_account_id_fkey FOREIGN KEY (financial_account_id) REFERENCES public.financial_accounts(id);


--
-- Name: biop_reimbursements biop_reimbursements_reimbursed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.biop_reimbursements
    ADD CONSTRAINT biop_reimbursements_reimbursed_by_fkey FOREIGN KEY (reimbursed_by) REFERENCES public.users(id);


--
-- Name: biop_sales_liabilities biop_sales_liabilities_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.biop_sales_liabilities
    ADD CONSTRAINT biop_sales_liabilities_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id);


--
-- Name: biop_sales_liabilities biop_sales_liabilities_expense_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.biop_sales_liabilities
    ADD CONSTRAINT biop_sales_liabilities_expense_id_fkey FOREIGN KEY (expense_id) REFERENCES public.biop_expenses(id);


--
-- Name: biop_sales_liabilities biop_sales_liabilities_recorded_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.biop_sales_liabilities
    ADD CONSTRAINT biop_sales_liabilities_recorded_by_fkey FOREIGN KEY (recorded_by) REFERENCES public.users(id);


--
-- Name: biop_sales_liabilities biop_sales_liabilities_sales_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.biop_sales_liabilities
    ADD CONSTRAINT biop_sales_liabilities_sales_employee_id_fkey FOREIGN KEY (sales_employee_id) REFERENCES public.employees(id);


--
-- Name: branch_bank_accounts branch_bank_accounts_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branch_bank_accounts
    ADD CONSTRAINT branch_bank_accounts_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id);


--
-- Name: branch_fee_payouts branch_fee_payouts_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branch_fee_payouts
    ADD CONSTRAINT branch_fee_payouts_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id);


--
-- Name: branch_fee_payouts branch_fee_payouts_financial_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branch_fee_payouts
    ADD CONSTRAINT branch_fee_payouts_financial_account_id_fkey FOREIGN KEY (financial_account_id) REFERENCES public.financial_accounts(id);


--
-- Name: branch_fee_payouts branch_fee_payouts_paid_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branch_fee_payouts
    ADD CONSTRAINT branch_fee_payouts_paid_by_fkey FOREIGN KEY (paid_by) REFERENCES public.users(id);


--
-- Name: branch_goods_receipts branch_goods_receipts_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branch_goods_receipts
    ADD CONSTRAINT branch_goods_receipts_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id);


--
-- Name: branch_goods_receipts branch_goods_receipts_received_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branch_goods_receipts
    ADD CONSTRAINT branch_goods_receipts_received_by_fkey FOREIGN KEY (received_by) REFERENCES public.users(id);


--
-- Name: branch_goods_receipts branch_goods_receipts_shipment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branch_goods_receipts
    ADD CONSTRAINT branch_goods_receipts_shipment_id_fkey FOREIGN KEY (shipment_id) REFERENCES public.distribution_shipments(id);


--
-- Name: branch_profiles branch_profiles_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branch_profiles
    ADD CONSTRAINT branch_profiles_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id) ON DELETE CASCADE;


--
-- Name: branch_remittances branch_remittances_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branch_remittances
    ADD CONSTRAINT branch_remittances_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id);


--
-- Name: branch_remittances branch_remittances_financial_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branch_remittances
    ADD CONSTRAINT branch_remittances_financial_account_id_fkey FOREIGN KEY (financial_account_id) REFERENCES public.financial_accounts(id);


--
-- Name: branch_remittances branch_remittances_verified_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branch_remittances
    ADD CONSTRAINT branch_remittances_verified_by_fkey FOREIGN KEY (verified_by) REFERENCES public.users(id);


--
-- Name: branches branches_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branches
    ADD CONSTRAINT branches_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id);


--
-- Name: categories categories_parent_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categories
    ADD CONSTRAINT categories_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES public.categories(id);


--
-- Name: customer_branch_history customer_branch_history_customer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customer_branch_history
    ADD CONSTRAINT customer_branch_history_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(id);


--
-- Name: customer_branch_history customer_branch_history_from_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customer_branch_history
    ADD CONSTRAINT customer_branch_history_from_branch_id_fkey FOREIGN KEY (from_branch_id) REFERENCES public.branches(id);


--
-- Name: customer_branch_history customer_branch_history_moved_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customer_branch_history
    ADD CONSTRAINT customer_branch_history_moved_by_fkey FOREIGN KEY (moved_by) REFERENCES public.users(id);


--
-- Name: customer_branch_history customer_branch_history_to_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customer_branch_history
    ADD CONSTRAINT customer_branch_history_to_branch_id_fkey FOREIGN KEY (to_branch_id) REFERENCES public.branches(id);


--
-- Name: customers customers_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customers
    ADD CONSTRAINT customers_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id);


--
-- Name: daily_closings daily_closings_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.daily_closings
    ADD CONSTRAINT daily_closings_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id);


--
-- Name: daily_closings daily_closings_finalized_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.daily_closings
    ADD CONSTRAINT daily_closings_finalized_by_fkey FOREIGN KEY (finalized_by) REFERENCES public.users(id);


--
-- Name: daily_fee_results daily_fee_results_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.daily_fee_results
    ADD CONSTRAINT daily_fee_results_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id);


--
-- Name: daily_fee_results daily_fee_results_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.daily_fee_results
    ADD CONSTRAINT daily_fee_results_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id);


--
-- Name: device_push_tokens device_push_tokens_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.device_push_tokens
    ADD CONSTRAINT device_push_tokens_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: distribution_request_items distribution_request_items_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.distribution_request_items
    ADD CONSTRAINT distribution_request_items_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id);


--
-- Name: distribution_request_items distribution_request_items_request_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.distribution_request_items
    ADD CONSTRAINT distribution_request_items_request_id_fkey FOREIGN KEY (request_id) REFERENCES public.distribution_requests(id) ON DELETE CASCADE;


--
-- Name: distribution_requests distribution_requests_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.distribution_requests
    ADD CONSTRAINT distribution_requests_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id);


--
-- Name: distribution_requests distribution_requests_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.distribution_requests
    ADD CONSTRAINT distribution_requests_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id);


--
-- Name: distribution_shipment_items distribution_shipment_items_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.distribution_shipment_items
    ADD CONSTRAINT distribution_shipment_items_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id);


--
-- Name: distribution_shipment_items distribution_shipment_items_shipment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.distribution_shipment_items
    ADD CONSTRAINT distribution_shipment_items_shipment_id_fkey FOREIGN KEY (shipment_id) REFERENCES public.distribution_shipments(id) ON DELETE CASCADE;


--
-- Name: distribution_shipments distribution_shipments_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.distribution_shipments
    ADD CONSTRAINT distribution_shipments_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id);


--
-- Name: distribution_shipments distribution_shipments_request_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.distribution_shipments
    ADD CONSTRAINT distribution_shipments_request_id_fkey FOREIGN KEY (request_id) REFERENCES public.distribution_requests(id);


--
-- Name: employee_branch_history employee_branch_history_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_branch_history
    ADD CONSTRAINT employee_branch_history_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id);


--
-- Name: employee_branch_history employee_branch_history_from_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_branch_history
    ADD CONSTRAINT employee_branch_history_from_branch_id_fkey FOREIGN KEY (from_branch_id) REFERENCES public.branches(id);


--
-- Name: employee_branch_history employee_branch_history_moved_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_branch_history
    ADD CONSTRAINT employee_branch_history_moved_by_fkey FOREIGN KEY (moved_by) REFERENCES public.users(id);


--
-- Name: employee_branch_history employee_branch_history_to_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employee_branch_history
    ADD CONSTRAINT employee_branch_history_to_branch_id_fkey FOREIGN KEY (to_branch_id) REFERENCES public.branches(id);


--
-- Name: employees employees_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employees
    ADD CONSTRAINT employees_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id);


--
-- Name: employees employees_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.employees
    ADD CONSTRAINT employees_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: fee_correction_adjustments fee_correction_adjustments_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fee_correction_adjustments
    ADD CONSTRAINT fee_correction_adjustments_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id);


--
-- Name: fee_correction_adjustments fee_correction_adjustments_correction_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fee_correction_adjustments
    ADD CONSTRAINT fee_correction_adjustments_correction_id_fkey FOREIGN KEY (correction_id) REFERENCES public.transaction_corrections(id);


--
-- Name: fee_correction_adjustments fee_correction_adjustments_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fee_correction_adjustments
    ADD CONSTRAINT fee_correction_adjustments_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id);


--
-- Name: fee_correction_adjustments fee_correction_adjustments_policy_version_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fee_correction_adjustments
    ADD CONSTRAINT fee_correction_adjustments_policy_version_id_fkey FOREIGN KEY (policy_version_id) REFERENCES public.fee_policy_versions(id);


--
-- Name: fee_payouts fee_payouts_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fee_payouts
    ADD CONSTRAINT fee_payouts_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id);


--
-- Name: fee_payouts fee_payouts_financial_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fee_payouts
    ADD CONSTRAINT fee_payouts_financial_account_id_fkey FOREIGN KEY (financial_account_id) REFERENCES public.financial_accounts(id);


--
-- Name: fee_payouts fee_payouts_paid_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fee_payouts
    ADD CONSTRAINT fee_payouts_paid_by_fkey FOREIGN KEY (paid_by) REFERENCES public.users(id);


--
-- Name: fee_policies fee_policies_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fee_policies
    ADD CONSTRAINT fee_policies_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id);


--
-- Name: fee_policy_versions fee_policy_versions_policy_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fee_policy_versions
    ADD CONSTRAINT fee_policy_versions_policy_id_fkey FOREIGN KEY (policy_id) REFERENCES public.fee_policies(id);


--
-- Name: fee_tiers fee_tiers_version_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fee_tiers
    ADD CONSTRAINT fee_tiers_version_id_fkey FOREIGN KEY (version_id) REFERENCES public.fee_policy_versions(id) ON DELETE CASCADE;


--
-- Name: files files_uploaded_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.files
    ADD CONSTRAINT files_uploaded_by_fkey FOREIGN KEY (uploaded_by) REFERENCES public.users(id);


--
-- Name: financial_accounts financial_accounts_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.financial_accounts
    ADD CONSTRAINT financial_accounts_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id);


--
-- Name: financial_movements financial_movements_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.financial_movements
    ADD CONSTRAINT financial_movements_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.financial_accounts(id);


--
-- Name: financial_movements financial_movements_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.financial_movements
    ADD CONSTRAINT financial_movements_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id);


--
-- Name: goods_receipt_items goods_receipt_items_goods_receipt_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.goods_receipt_items
    ADD CONSTRAINT goods_receipt_items_goods_receipt_id_fkey FOREIGN KEY (goods_receipt_id) REFERENCES public.goods_receipts(id) ON DELETE CASCADE;


--
-- Name: goods_receipt_items goods_receipt_items_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.goods_receipt_items
    ADD CONSTRAINT goods_receipt_items_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id);


--
-- Name: goods_receipts goods_receipts_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.goods_receipts
    ADD CONSTRAINT goods_receipts_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id);


--
-- Name: goods_receipts goods_receipts_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.goods_receipts
    ADD CONSTRAINT goods_receipts_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id);


--
-- Name: goods_receipts goods_receipts_supplier_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.goods_receipts
    ADD CONSTRAINT goods_receipts_supplier_id_fkey FOREIGN KEY (supplier_id) REFERENCES public.suppliers(id);


--
-- Name: inventory_balances inventory_balances_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_balances
    ADD CONSTRAINT inventory_balances_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id);


--
-- Name: inventory_balances inventory_balances_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_balances
    ADD CONSTRAINT inventory_balances_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id);


--
-- Name: notifications notifications_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: partner_accounts partner_accounts_customer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.partner_accounts
    ADD CONSTRAINT partner_accounts_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(id);


--
-- Name: partner_accounts partner_accounts_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.partner_accounts
    ADD CONSTRAINT partner_accounts_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: partner_order_items partner_order_items_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.partner_order_items
    ADD CONSTRAINT partner_order_items_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.partner_orders(id) ON DELETE CASCADE;


--
-- Name: partner_order_items partner_order_items_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.partner_order_items
    ADD CONSTRAINT partner_order_items_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id);


--
-- Name: partner_orders partner_orders_assigned_to_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.partner_orders
    ADD CONSTRAINT partner_orders_assigned_to_fkey FOREIGN KEY (assigned_to) REFERENCES public.employees(id);


--
-- Name: partner_orders partner_orders_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.partner_orders
    ADD CONSTRAINT partner_orders_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id);


--
-- Name: partner_orders partner_orders_claimed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.partner_orders
    ADD CONSTRAINT partner_orders_claimed_by_fkey FOREIGN KEY (claimed_by) REFERENCES public.employees(id);


--
-- Name: partner_orders partner_orders_customer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.partner_orders
    ADD CONSTRAINT partner_orders_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(id);


--
-- Name: partner_orders partner_orders_realized_transaction_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.partner_orders
    ADD CONSTRAINT partner_orders_realized_transaction_id_fkey FOREIGN KEY (realized_transaction_id) REFERENCES public.sales_transactions(id);


--
-- Name: price_versions price_versions_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.price_versions
    ADD CONSTRAINT price_versions_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id);


--
-- Name: product_photos product_photos_file_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_photos
    ADD CONSTRAINT product_photos_file_id_fkey FOREIGN KEY (file_id) REFERENCES public.files(id) ON DELETE CASCADE;


--
-- Name: product_photos product_photos_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_photos
    ADD CONSTRAINT product_photos_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;


--
-- Name: product_prices product_prices_price_version_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_prices
    ADD CONSTRAINT product_prices_price_version_id_fkey FOREIGN KEY (price_version_id) REFERENCES public.price_versions(id);


--
-- Name: product_prices product_prices_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_prices
    ADD CONSTRAINT product_prices_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id);


--
-- Name: products products_brand_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_brand_id_fkey FOREIGN KEY (brand_id) REFERENCES public.brands(id);


--
-- Name: products products_category_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.categories(id);


--
-- Name: return_request_items return_request_items_exchange_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.return_request_items
    ADD CONSTRAINT return_request_items_exchange_product_id_fkey FOREIGN KEY (exchange_product_id) REFERENCES public.products(id);


--
-- Name: return_request_items return_request_items_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.return_request_items
    ADD CONSTRAINT return_request_items_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id);


--
-- Name: return_request_items return_request_items_return_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.return_request_items
    ADD CONSTRAINT return_request_items_return_id_fkey FOREIGN KEY (return_id) REFERENCES public.return_requests(id) ON DELETE CASCADE;


--
-- Name: return_requests return_requests_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.return_requests
    ADD CONSTRAINT return_requests_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id);


--
-- Name: return_requests return_requests_customer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.return_requests
    ADD CONSTRAINT return_requests_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(id);


--
-- Name: return_requests return_requests_verified_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.return_requests
    ADD CONSTRAINT return_requests_verified_by_fkey FOREIGN KEY (verified_by) REFERENCES public.users(id);


--
-- Name: role_permissions role_permissions_permission_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.role_permissions
    ADD CONSTRAINT role_permissions_permission_id_fkey FOREIGN KEY (permission_id) REFERENCES public.permissions(id) ON DELETE CASCADE;


--
-- Name: role_permissions role_permissions_role_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.role_permissions
    ADD CONSTRAINT role_permissions_role_id_fkey FOREIGN KEY (role_id) REFERENCES public.roles(id) ON DELETE CASCADE;


--
-- Name: sales_manifest_items sales_manifest_items_manifest_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_manifest_items
    ADD CONSTRAINT sales_manifest_items_manifest_id_fkey FOREIGN KEY (manifest_id) REFERENCES public.sales_manifests(id) ON DELETE CASCADE;


--
-- Name: sales_manifest_items sales_manifest_items_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_manifest_items
    ADD CONSTRAINT sales_manifest_items_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id);


--
-- Name: sales_manifest_items sales_manifest_items_return_confirmed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_manifest_items
    ADD CONSTRAINT sales_manifest_items_return_confirmed_by_fkey FOREIGN KEY (return_confirmed_by) REFERENCES public.users(id);


--
-- Name: sales_manifests sales_manifests_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_manifests
    ADD CONSTRAINT sales_manifests_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id);


--
-- Name: sales_manifests sales_manifests_closed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_manifests
    ADD CONSTRAINT sales_manifests_closed_by_fkey FOREIGN KEY (closed_by) REFERENCES public.users(id);


--
-- Name: sales_manifests sales_manifests_sales_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_manifests
    ADD CONSTRAINT sales_manifests_sales_employee_id_fkey FOREIGN KEY (sales_employee_id) REFERENCES public.employees(id);


--
-- Name: sales_manifests sales_manifests_verified_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_manifests
    ADD CONSTRAINT sales_manifests_verified_by_fkey FOREIGN KEY (verified_by) REFERENCES public.users(id);


--
-- Name: sales_remittances sales_remittances_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_remittances
    ADD CONSTRAINT sales_remittances_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id);


--
-- Name: sales_remittances sales_remittances_financial_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_remittances
    ADD CONSTRAINT sales_remittances_financial_account_id_fkey FOREIGN KEY (financial_account_id) REFERENCES public.financial_accounts(id);


--
-- Name: sales_remittances sales_remittances_sales_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_remittances
    ADD CONSTRAINT sales_remittances_sales_employee_id_fkey FOREIGN KEY (sales_employee_id) REFERENCES public.employees(id);


--
-- Name: sales_remittances sales_remittances_verified_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_remittances
    ADD CONSTRAINT sales_remittances_verified_by_fkey FOREIGN KEY (verified_by) REFERENCES public.users(id);


--
-- Name: sales_route_stops sales_route_stops_customer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_route_stops
    ADD CONSTRAINT sales_route_stops_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(id);


--
-- Name: sales_route_stops sales_route_stops_route_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_route_stops
    ADD CONSTRAINT sales_route_stops_route_id_fkey FOREIGN KEY (route_id) REFERENCES public.sales_routes(id) ON DELETE CASCADE;


--
-- Name: sales_route_template_days sales_route_template_days_template_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_route_template_days
    ADD CONSTRAINT sales_route_template_days_template_id_fkey FOREIGN KEY (template_id) REFERENCES public.sales_route_templates(id) ON DELETE CASCADE;


--
-- Name: sales_route_template_stops sales_route_template_stops_customer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_route_template_stops
    ADD CONSTRAINT sales_route_template_stops_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(id);


--
-- Name: sales_route_template_stops sales_route_template_stops_template_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_route_template_stops
    ADD CONSTRAINT sales_route_template_stops_template_id_fkey FOREIGN KEY (template_id) REFERENCES public.sales_route_templates(id) ON DELETE CASCADE;


--
-- Name: sales_route_templates sales_route_templates_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_route_templates
    ADD CONSTRAINT sales_route_templates_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id);


--
-- Name: sales_route_templates sales_route_templates_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_route_templates
    ADD CONSTRAINT sales_route_templates_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id);


--
-- Name: sales_route_templates sales_route_templates_sales_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_route_templates
    ADD CONSTRAINT sales_route_templates_sales_employee_id_fkey FOREIGN KEY (sales_employee_id) REFERENCES public.employees(id);


--
-- Name: sales_routes sales_routes_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_routes
    ADD CONSTRAINT sales_routes_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id);


--
-- Name: sales_routes sales_routes_sales_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_routes
    ADD CONSTRAINT sales_routes_sales_employee_id_fkey FOREIGN KEY (sales_employee_id) REFERENCES public.employees(id);


--
-- Name: sales_routes sales_routes_source_template_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_routes
    ADD CONSTRAINT sales_routes_source_template_id_fkey FOREIGN KEY (source_template_id) REFERENCES public.sales_route_templates(id) ON DELETE SET NULL;


--
-- Name: sales_transaction_items sales_transaction_items_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_transaction_items
    ADD CONSTRAINT sales_transaction_items_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id);


--
-- Name: sales_transaction_items sales_transaction_items_transaction_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_transaction_items
    ADD CONSTRAINT sales_transaction_items_transaction_id_fkey FOREIGN KEY (transaction_id) REFERENCES public.sales_transactions(id) ON DELETE CASCADE;


--
-- Name: sales_transaction_payments sales_transaction_payments_transaction_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_transaction_payments
    ADD CONSTRAINT sales_transaction_payments_transaction_id_fkey FOREIGN KEY (transaction_id) REFERENCES public.sales_transactions(id) ON DELETE CASCADE;


--
-- Name: sales_transactions sales_transactions_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_transactions
    ADD CONSTRAINT sales_transactions_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id);


--
-- Name: sales_transactions sales_transactions_customer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_transactions
    ADD CONSTRAINT sales_transactions_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(id);


--
-- Name: sales_transactions sales_transactions_price_version_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_transactions
    ADD CONSTRAINT sales_transactions_price_version_id_fkey FOREIGN KEY (price_version_id) REFERENCES public.price_versions(id);


--
-- Name: sales_transactions sales_transactions_sales_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_transactions
    ADD CONSTRAINT sales_transactions_sales_employee_id_fkey FOREIGN KEY (sales_employee_id) REFERENCES public.employees(id);


--
-- Name: sales_transactions sales_transactions_sales_manifest_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_transactions
    ADD CONSTRAINT sales_transactions_sales_manifest_id_fkey FOREIGN KEY (sales_manifest_id) REFERENCES public.sales_manifests(id) ON DELETE SET NULL;


--
-- Name: sales_transactions sales_transactions_verified_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales_transactions
    ADD CONSTRAINT sales_transactions_verified_by_fkey FOREIGN KEY (verified_by) REFERENCES public.users(id);


--
-- Name: sessions sessions_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT sessions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: stock_adjustments stock_adjustments_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_adjustments
    ADD CONSTRAINT stock_adjustments_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id);


--
-- Name: stock_adjustments stock_adjustments_confirmed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_adjustments
    ADD CONSTRAINT stock_adjustments_confirmed_by_fkey FOREIGN KEY (confirmed_by) REFERENCES public.users(id);


--
-- Name: stock_adjustments stock_adjustments_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_adjustments
    ADD CONSTRAINT stock_adjustments_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id);


--
-- Name: stock_movements stock_movements_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_movements
    ADD CONSTRAINT stock_movements_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id);


--
-- Name: stock_movements stock_movements_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_movements
    ADD CONSTRAINT stock_movements_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id);


--
-- Name: stock_movements stock_movements_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_movements
    ADD CONSTRAINT stock_movements_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id);


--
-- Name: stock_opname_items stock_opname_items_opname_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_opname_items
    ADD CONSTRAINT stock_opname_items_opname_id_fkey FOREIGN KEY (opname_id) REFERENCES public.stock_opnames(id) ON DELETE CASCADE;


--
-- Name: stock_opname_items stock_opname_items_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_opname_items
    ADD CONSTRAINT stock_opname_items_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id);


--
-- Name: stock_opnames stock_opnames_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_opnames
    ADD CONSTRAINT stock_opnames_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id);


--
-- Name: stock_opnames stock_opnames_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_opnames
    ADD CONSTRAINT stock_opnames_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id);


--
-- Name: sync_conflicts sync_conflicts_device_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sync_conflicts
    ADD CONSTRAINT sync_conflicts_device_id_fkey FOREIGN KEY (device_id) REFERENCES public.sync_devices(id);


--
-- Name: sync_conflicts sync_conflicts_resolved_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sync_conflicts
    ADD CONSTRAINT sync_conflicts_resolved_by_fkey FOREIGN KEY (resolved_by) REFERENCES public.users(id);


--
-- Name: sync_conflicts sync_conflicts_sync_outbox_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sync_conflicts
    ADD CONSTRAINT sync_conflicts_sync_outbox_id_fkey FOREIGN KEY (sync_outbox_id) REFERENCES public.sync_outbox(id);


--
-- Name: sync_devices sync_devices_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sync_devices
    ADD CONSTRAINT sync_devices_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: sync_outbox sync_outbox_device_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sync_outbox
    ADD CONSTRAINT sync_outbox_device_id_fkey FOREIGN KEY (device_id) REFERENCES public.sync_devices(id);


--
-- Name: transaction_corrections transaction_corrections_corrected_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transaction_corrections
    ADD CONSTRAINT transaction_corrections_corrected_by_fkey FOREIGN KEY (corrected_by) REFERENCES public.users(id);


--
-- Name: transaction_corrections transaction_corrections_transaction_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transaction_corrections
    ADD CONSTRAINT transaction_corrections_transaction_id_fkey FOREIGN KEY (transaction_id) REFERENCES public.sales_transactions(id);


--
-- Name: user_roles user_roles_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id);


--
-- Name: user_roles user_roles_role_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_role_id_fkey FOREIGN KEY (role_id) REFERENCES public.roles(id);


--
-- Name: user_roles user_roles_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: visits visits_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.visits
    ADD CONSTRAINT visits_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id);


--
-- Name: visits visits_customer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.visits
    ADD CONSTRAINT visits_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(id);


--
-- Name: visits visits_sales_employee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.visits
    ADD CONSTRAINT visits_sales_employee_id_fkey FOREIGN KEY (sales_employee_id) REFERENCES public.employees(id);


--
-- PostgreSQL database dump complete
--

