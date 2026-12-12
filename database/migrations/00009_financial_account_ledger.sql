-- +goose Up
ALTER TABLE financial_movements ADD COLUMN idempotency_key TEXT UNIQUE;
CREATE UNIQUE INDEX uq_financial_account_opening_balance
    ON financial_movements(account_id) WHERE movement_type='opening_balance';

-- +goose Down
DROP INDEX IF EXISTS uq_financial_account_opening_balance;
ALTER TABLE financial_movements DROP COLUMN IF EXISTS idempotency_key;
