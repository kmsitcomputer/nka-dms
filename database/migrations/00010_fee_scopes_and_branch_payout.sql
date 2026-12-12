-- +goose Up
CREATE UNIQUE INDEX uq_fee_policy_active_scope_branch
    ON fee_policies(scope, COALESCE(branch_id, '00000000-0000-0000-0000-000000000000'::uuid))
    WHERE is_active;

CREATE UNIQUE INDEX uq_daily_fee_employee_scope
    ON daily_fee_results(branch_id, employee_id, fee_date, scope)
    WHERE employee_id IS NOT NULL;
CREATE UNIQUE INDEX uq_daily_fee_branch_scope
    ON daily_fee_results(branch_id, fee_date, scope)
    WHERE employee_id IS NULL;

CREATE TABLE branch_fee_payouts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    branch_id UUID NOT NULL REFERENCES branches(id),
    fee_date DATE NOT NULL,
    amount_idr BIGINT NOT NULL CHECK (amount_idr > 0),
    paid_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    paid_by UUID REFERENCES users(id),
    idempotency_key TEXT NOT NULL UNIQUE
);

-- +goose Down
DROP TABLE IF EXISTS branch_fee_payouts;
DROP INDEX IF EXISTS uq_daily_fee_branch_scope;
DROP INDEX IF EXISTS uq_daily_fee_employee_scope;
DROP INDEX IF EXISTS uq_fee_policy_active_scope_branch;
