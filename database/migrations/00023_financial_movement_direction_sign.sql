-- +goose Up
-- Financial account movements are signed cash flows: fee payouts are outflows;
-- opening balances, remittances, and BIOP reimbursements are inflows.
-- Keep the sign rule aligned with canonical movement_type writers and net-balance sums.
ALTER TABLE financial_movements
    DROP CONSTRAINT IF EXISTS financial_movements_amount_nonnegative;

ALTER TABLE financial_movements
    ADD CONSTRAINT financial_movements_direction_sign CHECK (
        (movement_type IN ('fee_sales_payout', 'fee_branch_payout') AND amount_idr < 0)
        OR
        (movement_type NOT IN ('fee_sales_payout', 'fee_branch_payout') AND amount_idr >= 0)
    );

-- +goose Down
ALTER TABLE financial_movements
    DROP CONSTRAINT IF EXISTS financial_movements_direction_sign;

ALTER TABLE financial_movements
    ADD CONSTRAINT financial_movements_amount_nonnegative CHECK (amount_idr >= 0);
