-- +goose Up
-- Owner final decision (6 December 2026): Teh Kotak is 300 ml, not 200 ml, for all six
-- variants. The SKU identifier still carries the legacy TK-200 segment, so it is corrected
-- to TK-300 here.
--
-- The primary key is a UUID and every dependent row (stock movements, inventory balances,
-- sales and partner-order items, price rows, audit rows) references products.id, not the
-- SKU string. Renaming the string therefore preserves stock, transaction history, price
-- history and the audit trail, and creates no replacement product.
--
-- Only two columns in the whole database carry the old string: products.sku and the
-- price_versions.version_code derived from it. Historical transaction snapshots were
-- verified to contain no SKU text and are not touched.

-- +goose StatementBegin
DO $$
DECLARE
    old_count INT;
    target_count INT;
BEGIN
    SELECT count(*) INTO old_count FROM products WHERE sku LIKE 'UJ-TK-200-%';
    SELECT count(*) INTO target_count FROM products WHERE sku LIKE 'UJ-TK-300-%';
    -- A clean production database has no catalog yet. The approved catalog import
    -- runs after migrations and already uses the final 300 ml SKU identifiers.
    IF old_count = 0 AND target_count IN (0, 6) THEN
        RETURN;
    END IF;
    IF old_count <> 6 THEN
        RAISE EXCEPTION 'Teh Kotak SKU correction aborted: expected 6 UJ-TK-200-* products, found %', old_count;
    END IF;
    IF target_count <> 0 THEN
        RAISE EXCEPTION 'Teh Kotak SKU correction aborted: % UJ-TK-300-* products already exist, renaming would collide', target_count;
    END IF;
END $$;
-- +goose StatementEnd

-- Record the correction per product before mutating it, so the audit row carries both sides.
INSERT INTO audit_logs (actor_user_id, branch_id, action, entity_type, entity_id, metadata)
SELECT NULL, NULL, 'master_data.sku_corrected', 'product', p.id,
       jsonb_build_object(
           'oldSku', p.sku,
           'newSku', replace(p.sku, 'UJ-TK-200-', 'UJ-TK-300-'),
           'reason', 'Owner final decision: Teh Kotak is 300 ml, not 200 ml',
           'migration', '00020_teh_kotak_300ml_sku',
           'productNameUnchanged', p.name,
           'pcsPerCarton', p.pcs_per_carton)
FROM products p
WHERE p.sku LIKE 'UJ-TK-200-%';

UPDATE price_versions
SET version_code = replace(version_code, 'UJ-TK-200-', 'UJ-TK-300-')
WHERE version_code LIKE '%UJ-TK-200-%';

UPDATE products
SET sku = replace(sku, 'UJ-TK-200-', 'UJ-TK-300-'),
    updated_at = now()
WHERE sku LIKE 'UJ-TK-200-%';

-- +goose Down
-- +goose StatementBegin
DO $$
DECLARE
    new_count INT;
    legacy_count INT;
BEGIN
    SELECT count(*) INTO new_count FROM products WHERE sku LIKE 'UJ-TK-300-%';
    SELECT count(*) INTO legacy_count FROM products WHERE sku LIKE 'UJ-TK-200-%';
    IF new_count = 0 AND legacy_count = 0 THEN
        RETURN;
    END IF;
    IF legacy_count <> 0 THEN
        RAISE EXCEPTION 'rollback aborted: both UJ-TK-200-* and UJ-TK-300-* rows exist, refusing to create duplicates';
    END IF;
    IF new_count <> 6 THEN
        RAISE EXCEPTION 'rollback aborted: expected 6 UJ-TK-300-* products, found %', new_count;
    END IF;
END $$;
-- +goose StatementEnd

UPDATE products
SET sku = replace(sku, 'UJ-TK-300-', 'UJ-TK-200-'),
    updated_at = now()
WHERE sku LIKE 'UJ-TK-300-%';

UPDATE price_versions
SET version_code = replace(version_code, 'UJ-TK-300-', 'UJ-TK-200-')
WHERE version_code LIKE '%UJ-TK-300-%';

DELETE FROM audit_logs WHERE action = 'master_data.sku_corrected'
  AND metadata->>'migration' = '00020_teh_kotak_300ml_sku';
