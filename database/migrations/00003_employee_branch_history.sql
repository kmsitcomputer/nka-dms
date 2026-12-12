-- +goose Up
CREATE TABLE employee_branch_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL REFERENCES employees(id),
    from_branch_id UUID REFERENCES branches(id),
    to_branch_id UUID NOT NULL REFERENCES branches(id),
    moved_by UUID NOT NULL REFERENCES users(id),
    moved_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_employee_branch_history_employee
    ON employee_branch_history(employee_id, moved_at DESC);

-- +goose Down
DROP TABLE IF EXISTS employee_branch_history;
