-- +goose Up
SET LOCAL lock_timeout = '3s';

ALTER TABLE fee_tiers
    ADD CONSTRAINT fee_tiers_min_nonnegative CHECK (min_carton_equivalent >= 0),
    ADD CONSTRAINT fee_tiers_max_above_min CHECK (max_carton_equivalent IS NULL OR max_carton_equivalent > min_carton_equivalent),
    ADD CONSTRAINT fee_tiers_rate_nonnegative CHECK (rate_idr >= 0);

ALTER TABLE daily_fee_results
    ADD CONSTRAINT daily_fee_results_amount_nonnegative CHECK (amount_idr >= 0);

ALTER TABLE fee_payouts
    ADD CONSTRAINT fee_payouts_amount_positive CHECK (amount_idr > 0);

ALTER TABLE biop_expenses
    ADD CONSTRAINT biop_expenses_amount_positive CHECK (amount_idr > 0);

ALTER TABLE biop_reimbursements
    ADD CONSTRAINT biop_reimbursements_amount_positive CHECK (amount_idr > 0);

ALTER TABLE financial_movements
    ADD CONSTRAINT financial_movements_amount_nonnegative CHECK (amount_idr >= 0);

ALTER TABLE sales_remittances
    ADD CONSTRAINT sales_remittances_amount_positive CHECK (amount_idr > 0);

ALTER TABLE branch_remittances
    ADD CONSTRAINT branch_remittances_amount_positive CHECK (amount_idr > 0);

-- +goose Down
ALTER TABLE branch_remittances DROP CONSTRAINT IF EXISTS branch_remittances_amount_positive;
ALTER TABLE sales_remittances DROP CONSTRAINT IF EXISTS sales_remittances_amount_positive;
ALTER TABLE financial_movements DROP CONSTRAINT IF EXISTS financial_movements_amount_nonnegative;
ALTER TABLE biop_reimbursements DROP CONSTRAINT IF EXISTS biop_reimbursements_amount_positive;
ALTER TABLE biop_expenses DROP CONSTRAINT IF EXISTS biop_expenses_amount_positive;
ALTER TABLE fee_payouts DROP CONSTRAINT IF EXISTS fee_payouts_amount_positive;
ALTER TABLE daily_fee_results DROP CONSTRAINT IF EXISTS daily_fee_results_amount_nonnegative;
ALTER TABLE fee_tiers DROP CONSTRAINT IF EXISTS fee_tiers_rate_nonnegative;
ALTER TABLE fee_tiers DROP CONSTRAINT IF EXISTS fee_tiers_max_above_min;
ALTER TABLE fee_tiers DROP CONSTRAINT IF EXISTS fee_tiers_min_nonnegative;
