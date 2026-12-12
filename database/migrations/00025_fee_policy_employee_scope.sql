-- +goose Up
ALTER TABLE fee_policies ADD COLUMN employee_id UUID REFERENCES employees(id);
DROP INDEX IF EXISTS uq_fee_policy_active_scope_branch;
CREATE UNIQUE INDEX uq_fee_policy_active_scope_branch_employee
    ON fee_policies(scope, COALESCE(branch_id, '00000000-0000-0000-0000-000000000000'::uuid), COALESCE(employee_id, '00000000-0000-0000-0000-000000000000'::uuid))
    WHERE is_active;
CREATE INDEX idx_fee_policy_employee_scope ON fee_policies(employee_id, scope) WHERE is_active;

-- +goose Down
DROP INDEX IF EXISTS idx_fee_policy_employee_scope;
DROP INDEX IF EXISTS uq_fee_policy_active_scope_branch_employee;
CREATE UNIQUE INDEX uq_fee_policy_active_scope_branch
    ON fee_policies(scope, COALESCE(branch_id, '00000000-0000-0000-0000-000000000000'::uuid))
    WHERE is_active;
ALTER TABLE fee_policies DROP COLUMN employee_id;
