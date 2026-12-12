-- Rollback: restore the duplicate role grants removed on 2026-12-11 (DEV only).
BEGIN;
INSERT INTO user_roles (id, user_id, role_id, branch_id, is_primary) VALUES
  ('6c98eca0-f4c7-4657-9f08-8c5049904461', (SELECT id FROM users WHERE username='sales@niagakitaabadi.com'), 'a0000001-0001-4000-8000-000000000004', '10b14382-e3b8-4c2a-8bb9-c032af1a33de', true);
INSERT INTO user_roles (id, user_id, role_id, branch_id, is_primary) VALUES
  ('086236e0-2ef1-4f4a-a2c1-5e3631d369f4', (SELECT id FROM users WHERE username='adm1@niagakitaabadi.com'), 'a0000001-0001-4000-8000-000000000005', '10b14382-e3b8-4c2a-8bb9-c032af1a33de', false);
UPDATE user_roles SET is_primary=false WHERE id='8683cd5e-c41d-4c60-b299-3519d6d2f584';
COMMIT;
