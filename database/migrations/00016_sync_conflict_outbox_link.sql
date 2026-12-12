-- +goose Up
ALTER TABLE sync_conflicts
    ADD COLUMN sync_outbox_id UUID REFERENCES sync_outbox(id);

CREATE UNIQUE INDEX uq_sync_conflict_outbox
    ON sync_conflicts(sync_outbox_id)
    WHERE sync_outbox_id IS NOT NULL;

-- +goose Down
DROP INDEX IF EXISTS uq_sync_conflict_outbox;
ALTER TABLE sync_conflicts DROP COLUMN IF EXISTS sync_outbox_id;
