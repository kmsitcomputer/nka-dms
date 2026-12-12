-- +goose Up
INSERT INTO role_permissions(role_id,permission_id)
SELECT r.id,p.id FROM roles r CROSS JOIN permissions p
WHERE r.code='BRANCH_OWNER' AND p.code='branch.write'
ON CONFLICT DO NOTHING;

-- +goose Down
DELETE FROM role_permissions
WHERE role_id=(SELECT id FROM roles WHERE code='BRANCH_OWNER')
  AND permission_id=(SELECT id FROM permissions WHERE code='branch.write');
