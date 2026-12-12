-- +goose Up
CREATE TABLE fee_correction_adjustments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    correction_id UUID NOT NULL REFERENCES transaction_corrections(id),
    branch_id UUID NOT NULL REFERENCES branches(id),
    employee_id UUID REFERENCES employees(id),
    fee_date DATE NOT NULL,
    scope TEXT NOT NULL CHECK (scope IN ('SALES', 'BRANCH')),
    policy_version_id UUID REFERENCES fee_policy_versions(id),
    before_fee_idr BIGINT NOT NULL,
    corrected_fee_idr BIGINT NOT NULL,
    delta_idr BIGINT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK ((scope = 'SALES' AND employee_id IS NOT NULL) OR (scope = 'BRANCH' AND employee_id IS NULL))
);

CREATE UNIQUE INDEX uq_fee_correction_adjustment_scope
    ON fee_correction_adjustments(correction_id, scope, COALESCE(employee_id, '00000000-0000-0000-0000-000000000000'::uuid));
CREATE INDEX idx_fee_correction_adjustment_period
    ON fee_correction_adjustments(branch_id, fee_date, scope, employee_id);

-- +goose Down
DROP TABLE IF EXISTS fee_correction_adjustments;
