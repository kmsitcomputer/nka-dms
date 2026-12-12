-- +goose Up
INSERT INTO roles (id, code, name) VALUES
    ('a0000001-0001-4000-8000-000000000001', 'CENTRAL', 'Pusat'),
    ('a0000001-0001-4000-8000-000000000002', 'BRANCH_OWNER', 'Owner Cabang'),
    ('a0000001-0001-4000-8000-000000000003', 'BRANCH_ADMIN', 'Admin'),
    ('a0000001-0001-4000-8000-000000000004', 'WAREHOUSE', 'Gudang'),
    ('a0000001-0001-4000-8000-000000000005', 'SALES', 'Sales'),
    ('a0000001-0001-4000-8000-000000000006', 'PARTNER', 'Mitra')
ON CONFLICT (code) DO NOTHING;

INSERT INTO permissions (code, domain, action) VALUES
    ('company.read', 'company', 'read'),
    ('company.write', 'company', 'write'),
    ('branch.read', 'branch', 'read'),
    ('branch.write', 'branch', 'write'),
    ('user.read', 'user', 'read'),
    ('user.write', 'user', 'write'),
    ('product.read', 'product', 'read'),
    ('product.write', 'product', 'write'),
    ('pricing.write', 'pricing', 'write'),
    ('inventory.read', 'inventory', 'read'),
    ('inventory.write', 'inventory', 'write'),
    ('customer.read', 'customer', 'read'),
    ('customer.write', 'customer', 'write'),
    ('sales.read', 'sales', 'read'),
    ('sales.write', 'sales', 'write'),
    ('sales.own', 'sales', 'own'),
    ('mitra.order', 'mitra', 'order'),
    ('verify.transactions', 'closing', 'verify'),
    ('closing.finalize', 'closing', 'finalize'),
    ('correction.write', 'closing', 'correct'),
    ('fee.configure', 'fee', 'configure'),
    ('fee.payout', 'fee', 'payout'),
    ('biop.read', 'biop', 'read'),
    ('biop.write', 'biop', 'write'),
    ('finance.read', 'finance', 'read'),
    ('finance.write', 'finance', 'write'),
    ('report.read', 'report', 'read'),
    ('sync.resolve', 'sync', 'resolve'),
    ('system.admin', 'system', 'admin')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p WHERE r.code = 'CENTRAL'
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r
JOIN permissions p ON p.code IN (
    'branch.read','user.read','user.write','product.read','inventory.read','inventory.write',
    'customer.read','customer.write','sales.read','sales.write','mitra.order','verify.transactions',
    'closing.finalize','correction.write','fee.configure','fee.payout','biop.read','biop.write',
    'finance.read','finance.write','report.read','sync.resolve'
) WHERE r.code IN ('BRANCH_OWNER','BRANCH_ADMIN')
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r
JOIN permissions p ON p.code IN (
    'product.read','inventory.read','inventory.write','customer.read','sales.read','report.read'
) WHERE r.code = 'WAREHOUSE'
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r
JOIN permissions p ON p.code IN (
    'customer.read','customer.write','sales.read','sales.write','sales.own','mitra.order',
    'product.read','biop.read','biop.write','report.read'
) WHERE r.code = 'SALES'
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r
JOIN permissions p ON p.code IN ('customer.read','product.read','mitra.order','report.read')
WHERE r.code = 'PARTNER'
ON CONFLICT DO NOTHING;

-- +goose Down
DELETE FROM role_permissions;
DELETE FROM permissions WHERE code LIKE '%.%';