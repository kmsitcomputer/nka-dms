-- +goose Up
ALTER TABLE sales_remittances
    ADD COLUMN financial_account_id UUID REFERENCES financial_accounts(id);
ALTER TABLE branch_remittances
    ADD COLUMN financial_account_id UUID REFERENCES financial_accounts(id);
ALTER TABLE fee_payouts
    ADD COLUMN financial_account_id UUID REFERENCES financial_accounts(id);
ALTER TABLE branch_fee_payouts
    ADD COLUMN financial_account_id UUID REFERENCES financial_accounts(id);
ALTER TABLE biop_reimbursements
    ADD COLUMN financial_account_id UUID REFERENCES financial_accounts(id);

-- +goose Down
ALTER TABLE biop_reimbursements DROP COLUMN IF EXISTS financial_account_id;
ALTER TABLE branch_fee_payouts DROP COLUMN IF EXISTS financial_account_id;
ALTER TABLE fee_payouts DROP COLUMN IF EXISTS financial_account_id;
ALTER TABLE branch_remittances DROP COLUMN IF EXISTS financial_account_id;
ALTER TABLE sales_remittances DROP COLUMN IF EXISTS financial_account_id;
