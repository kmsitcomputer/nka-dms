-- +goose Up
-- +goose StatementBegin
CREATE FUNCTION reject_transaction_correction_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'transaction correction history is append-only';
END;
$$;
-- +goose StatementEnd

CREATE TRIGGER transaction_corrections_append_only
BEFORE UPDATE OR DELETE ON transaction_corrections
FOR EACH ROW EXECUTE FUNCTION reject_transaction_correction_mutation();

-- +goose Down
DROP TRIGGER IF EXISTS transaction_corrections_append_only ON transaction_corrections;
DROP FUNCTION IF EXISTS reject_transaction_correction_mutation();
