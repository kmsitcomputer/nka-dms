-- +goose Up
ALTER TABLE sync_outbox
    ADD COLUMN updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp();

-- +goose StatementBegin
CREATE FUNCTION touch_sync_outbox_updated_at() RETURNS trigger AS $$
BEGIN
    NEW.updated_at = clock_timestamp();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
-- +goose StatementEnd

CREATE TRIGGER sync_outbox_touch_updated_at
    BEFORE UPDATE ON sync_outbox
    FOR EACH ROW EXECUTE FUNCTION touch_sync_outbox_updated_at();

-- +goose Down
DROP TRIGGER IF EXISTS sync_outbox_touch_updated_at ON sync_outbox;
DROP FUNCTION IF EXISTS touch_sync_outbox_updated_at();
ALTER TABLE sync_outbox DROP COLUMN IF EXISTS updated_at;
