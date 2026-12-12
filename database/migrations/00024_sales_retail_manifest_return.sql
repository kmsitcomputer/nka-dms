-- Sales Retail is a distinct branch-affiliated sales role. Existing SALES
-- accounts and transactions remain Sales Toko by default.
-- +goose Up
INSERT INTO roles (id, code, name) VALUES
    ('a0000001-0001-4000-8000-000000000007', 'SALES_RETAIL', 'Sales Retail')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p
  ON p.code IN ('sales.read','sales.write','sales.own','product.read','report.read')
WHERE r.code='SALES_RETAIL'
ON CONFLICT DO NOTHING;

ALTER TABLE sales_transactions ALTER COLUMN customer_id DROP NOT NULL;
ALTER TABLE sales_transactions ADD COLUMN sales_source TEXT NOT NULL DEFAULT 'store'
  CHECK (sales_source IN ('store','retail'));

ALTER TABLE sales_manifest_items
  ADD COLUMN returned_qty_pcs INT CHECK (returned_qty_pcs IS NULL OR returned_qty_pcs >= 0),
  ADD COLUMN return_confirmed_at TIMESTAMPTZ,
  ADD COLUMN return_confirmed_by UUID REFERENCES users(id);

-- +goose Down
-- Keep safety-first rollback behavior: refuse to remove the role while assigned
-- and restore customer NOT NULL only if no retail rows exist.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM sales_transactions WHERE sales_source='retail' OR customer_id IS NULL) THEN
    RAISE EXCEPTION 'cannot rollback Sales Retail transactions';
  END IF;
  IF EXISTS (SELECT 1 FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE r.code='SALES_RETAIL') THEN
    RAISE EXCEPTION 'cannot rollback assigned Sales Retail role';
  END IF;
END $$;
ALTER TABLE sales_manifest_items DROP COLUMN return_confirmed_by, DROP COLUMN return_confirmed_at, DROP COLUMN returned_qty_pcs;
ALTER TABLE sales_transactions DROP COLUMN sales_source;
ALTER TABLE sales_transactions ALTER COLUMN customer_id SET NOT NULL;
DELETE FROM role_permissions WHERE role_id=(SELECT id FROM roles WHERE code='SALES_RETAIL');
DELETE FROM roles WHERE code='SALES_RETAIL';
