-- +goose Up
ALTER TABLE fee_payouts
    ADD COLUMN fee_date DATE,
    ADD COLUMN scope TEXT NOT NULL DEFAULT 'SALES' CHECK (scope='SALES');

CREATE INDEX idx_fee_payout_employee_period
    ON fee_payouts(employee_id,fee_date,scope);

-- +goose Down
DROP INDEX IF EXISTS idx_fee_payout_employee_period;
ALTER TABLE fee_payouts DROP COLUMN IF EXISTS scope, DROP COLUMN IF EXISTS fee_date;
