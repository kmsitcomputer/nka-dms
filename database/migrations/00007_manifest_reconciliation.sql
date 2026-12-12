-- +goose Up
ALTER TABLE sales_transactions
    ADD COLUMN sales_manifest_id UUID REFERENCES sales_manifests(id) ON DELETE SET NULL;

CREATE INDEX idx_sales_transactions_manifest ON sales_transactions(sales_manifest_id)
    WHERE sales_manifest_id IS NOT NULL;

ALTER TABLE sales_manifest_items
    ADD COLUMN sold_qty_pcs INT NOT NULL DEFAULT 0 CHECK (sold_qty_pcs >= 0),
    ADD COLUMN remaining_qty_pcs INT NOT NULL DEFAULT 0 CHECK (remaining_qty_pcs >= 0),
    ADD COLUMN difference_qty_pcs INT NOT NULL DEFAULT 0;

ALTER TABLE sales_manifests
    ADD COLUMN verified_by UUID REFERENCES users(id),
    ADD COLUMN closed_by UUID REFERENCES users(id);

CREATE UNIQUE INDEX uq_sales_manifest_item_product
    ON sales_manifest_items(manifest_id, product_id);

-- +goose Down
DROP INDEX IF EXISTS uq_sales_manifest_item_product;
ALTER TABLE sales_manifests DROP COLUMN IF EXISTS closed_by, DROP COLUMN IF EXISTS verified_by;
ALTER TABLE sales_manifest_items DROP COLUMN IF EXISTS difference_qty_pcs, DROP COLUMN IF EXISTS remaining_qty_pcs, DROP COLUMN IF EXISTS sold_qty_pcs;
DROP INDEX IF EXISTS idx_sales_transactions_manifest;
ALTER TABLE sales_transactions DROP COLUMN IF EXISTS sales_manifest_id;
