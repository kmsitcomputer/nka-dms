-- +goose Up
ALTER TABLE visits
    ADD COLUMN no_order_reason TEXT;

ALTER TABLE visits
    ADD CONSTRAINT visits_no_order_reason_check
    CHECK (no_order_reason IS NULL OR length(btrim(no_order_reason)) > 0);

-- +goose Down
ALTER TABLE visits DROP CONSTRAINT IF EXISTS visits_no_order_reason_check;
ALTER TABLE visits DROP COLUMN IF EXISTS no_order_reason;
