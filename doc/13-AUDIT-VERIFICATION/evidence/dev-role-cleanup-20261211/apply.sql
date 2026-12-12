-- DEV role cleanup 2026-12-11: single clean role per test account.
-- sales@ -> SALES only (primary); adm1@ -> BRANCH_ADMIN only (primary).
BEGIN;
DELETE FROM user_roles WHERE id='6c98eca0-f4c7-4657-9f08-8c5049904461'; -- sales WAREHOUSE grant
DELETE FROM user_roles WHERE id='086236e0-2ef1-4f4a-a2c1-5e3631d369f4'; -- adm1 extra SALES grant
UPDATE user_roles SET is_primary=true WHERE id='8683cd5e-c41d-4c60-b299-3519d6d2f584'; -- sales SALES primary
COMMIT;
