-- +goose Up
CREATE TABLE biop_sales_liabilities (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    expense_id UUID NOT NULL UNIQUE REFERENCES biop_expenses(id),
    sales_employee_id UUID NOT NULL REFERENCES employees(id),
    branch_id UUID NOT NULL REFERENCES branches(id),
    amount_idr BIGINT NOT NULL CHECK (amount_idr > 0),
    recorded_by UUID NOT NULL REFERENCES users(id),
    idempotency_key TEXT NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- +goose Down
DROP TABLE IF EXISTS biop_sales_liabilities;
