-- +goose Up
ALTER TABLE partner_order_items
    ADD COLUMN qty_cartons INT NOT NULL DEFAULT 0 CHECK (qty_cartons >= 0),
    ADD COLUMN price_pcs BIGINT NOT NULL DEFAULT 0 CHECK (price_pcs >= 0),
    ADD COLUMN price_carton BIGINT NOT NULL DEFAULT 0 CHECK (price_carton >= 0),
    ADD COLUMN line_total BIGINT NOT NULL DEFAULT 0 CHECK (line_total >= 0);

UPDATE partner_order_items i
SET price_pcs = COALESCE((SELECT pp.price_pcs FROM product_prices pp JOIN price_versions pv ON pv.id=pp.price_version_id WHERE pp.product_id=i.product_id AND pv.effective_at<=now() ORDER BY pv.effective_at DESC LIMIT 1),0),
    price_carton = COALESCE((SELECT pp.price_carton FROM product_prices pp JOIN price_versions pv ON pv.id=pp.price_version_id WHERE pp.product_id=i.product_id AND pv.effective_at<=now() ORDER BY pv.effective_at DESC LIMIT 1),0),
    line_total = i.qty_pcs::bigint * COALESCE((SELECT pp.price_pcs FROM product_prices pp JOIN price_versions pv ON pv.id=pp.price_version_id WHERE pp.product_id=i.product_id AND pv.effective_at<=now() ORDER BY pv.effective_at DESC LIMIT 1),0);
