package db

import (
	"context"
	"errors"
	"fmt"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type schemaFixture struct {
	companyID uuid.UUID
	branchID  uuid.UUID
	userID    uuid.UUID
	employee  uuid.UUID
	customer  uuid.UUID
	product   uuid.UUID
	sale      uuid.UUID
	prefix    string
}

// TestSchemaConstraintsAndIdempotencyRace exercises real PostgreSQL constraints
// and unique-index concurrency against a disposable, already migrated test DB.
// It deliberately skips unless NKA_TEST_DATABASE_URL points to a database whose
// name contains "_test_"; this prevents accidental use of DEV or production data.
func TestSchemaConstraintsAndIdempotencyRace(t *testing.T) {
	dsn := os.Getenv("NKA_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set NKA_TEST_DATABASE_URL to a disposable migrated database")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	conn, err := pgx.Connect(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close(context.Background())

	var databaseName string
	if err := conn.QueryRow(ctx, `SELECT current_database()`).Scan(&databaseName); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(databaseName, "_test_") {
		t.Fatalf("refusing destructive integration fixtures on database %q; name must include _test_", databaseName)
	}

	fx := createSchemaFixture(t, ctx, conn)
	t.Cleanup(func() { cleanupSchemaFixture(t, fx) })

	t.Run("positive carton conversion constraint", func(t *testing.T) {
		_, err := conn.Exec(ctx, `INSERT INTO products(sku,name,pcs_per_carton) VALUES($1,$2,0)`, fx.prefix+"-INVALID", "invalid pack")
		if err == nil {
			t.Fatal("expected pcs_per_carton CHECK constraint to reject zero")
		}
	})

	t.Run("unique product and price version keys", func(t *testing.T) {
		if _, err := conn.Exec(ctx, `INSERT INTO products(sku,name,pcs_per_carton) VALUES($1,$2,12)`, fx.prefix, "duplicate SKU"); err == nil {
			t.Fatal("expected products.sku UNIQUE constraint to reject a duplicate")
		}
		versionCode := fx.prefix + "-PRICE"
		var versionID uuid.UUID
		if err := conn.QueryRow(ctx, `INSERT INTO price_versions(version_code,effective_at,created_by) VALUES($1,now(),$2) RETURNING id`, versionCode, fx.userID).Scan(&versionID); err != nil {
			t.Fatal(err)
		}
		if _, err := conn.Exec(ctx, `INSERT INTO product_prices(product_id,price_version_id,price_pcs,price_carton) VALUES($1,$2,100,1200)`, fx.product, versionID); err != nil {
			t.Fatal(err)
		}
		if _, err := conn.Exec(ctx, `INSERT INTO product_prices(product_id,price_version_id,price_pcs,price_carton) VALUES($1,$2,101,1212)`, fx.product, versionID); err == nil {
			t.Fatal("expected product_prices UNIQUE(product_id, price_version_id) to reject duplicate version rows")
		}
		if _, err := conn.Exec(ctx, `INSERT INTO product_prices(product_id,price_version_id,price_pcs,price_carton) VALUES($1,$2,-1,1200)`, fx.product, versionID); err == nil {
			t.Fatal("expected product_prices price CHECK constraint to reject a negative price")
		}
	})

	t.Run("nonnegative stock constraint", func(t *testing.T) {
		_, err := conn.Exec(ctx, `INSERT INTO inventory_balances(branch_id,product_id,qty_pcs) VALUES($1,$2,-1)`, fx.branchID, fx.product)
		if err == nil {
			t.Fatal("expected inventory balance CHECK constraint to reject negative stock")
		}
	})

	t.Run("positive transaction item and payment constraints", func(t *testing.T) {
		_, err := conn.Exec(ctx, `INSERT INTO sales_transaction_items(transaction_id,product_id,qty_pcs,unit_price_pcs,line_total) VALUES($1,$2,0,100,0)`, fx.sale, fx.product)
		if err == nil {
			t.Fatal("expected sales item CHECK constraint to reject zero quantity")
		}
		_, err = conn.Exec(ctx, `INSERT INTO sales_transaction_payments(transaction_id,payment_method,amount) VALUES($1,'cash',0)`, fx.sale)
		if err == nil {
			t.Fatal("expected payment CHECK constraint to reject zero amount")
		}
	})

	t.Run("foreign key and closing uniqueness constraints", func(t *testing.T) {
		if _, err := conn.Exec(ctx, `INSERT INTO inventory_balances(branch_id,product_id,qty_pcs) VALUES($1,$2,1)`, uuid.New(), fx.product); err == nil {
			t.Fatal("expected inventory branch foreign key to reject an unknown branch")
		}
		closingDate := time.Now().UTC().Format("2006-01-02")
		if _, err := conn.Exec(ctx, `INSERT INTO daily_closings(branch_id,closing_date) VALUES($1,$2)`, fx.branchID, closingDate); err != nil {
			t.Fatal(err)
		}
		if _, err := conn.Exec(ctx, `INSERT INTO daily_closings(branch_id,closing_date) VALUES($1,$2)`, fx.branchID, closingDate); err == nil {
			t.Fatal("expected daily_closings UNIQUE(branch_id, closing_date) to reject a duplicate")
		}
	})

	t.Run("positive return quantity constraint", func(t *testing.T) {
		var returnID uuid.UUID
		if err := conn.QueryRow(ctx, `INSERT INTO return_requests(branch_id,customer_id) VALUES($1,$2) RETURNING id`, fx.branchID, fx.customer).Scan(&returnID); err != nil {
			t.Fatal(err)
		}
		if _, err := conn.Exec(ctx, `INSERT INTO return_request_items(return_id,product_id,qty_pcs) VALUES($1,$2,0)`, returnID, fx.product); err == nil {
			t.Fatal("expected return item CHECK constraint to reject zero quantity")
		}
	})

	t.Run("business amount and fee range constraints", func(t *testing.T) {
		tx, err := conn.Begin(ctx)
		if err != nil {
			t.Fatal(err)
		}
		defer tx.Rollback(ctx)

		var policyID, versionID, categoryID, accountID, expenseID uuid.UUID
		if err := tx.QueryRow(ctx, `INSERT INTO fee_policies(scope,branch_id,name) VALUES('SALES',$1,$2) RETURNING id`, fx.branchID, fx.prefix+"-POLICY").Scan(&policyID); err != nil {
			t.Fatal(err)
		}
		if err := tx.QueryRow(ctx, `INSERT INTO fee_policy_versions(policy_id,effective_at) VALUES($1,now()) RETURNING id`, policyID).Scan(&versionID); err != nil {
			t.Fatal(err)
		}
		if err := tx.QueryRow(ctx, `INSERT INTO expense_categories(code,name) VALUES($1,$2) RETURNING id`, fx.prefix+"-EXP", fx.prefix+" expense category").Scan(&categoryID); err != nil {
			t.Fatal(err)
		}
		if err := tx.QueryRow(ctx, `INSERT INTO financial_accounts(branch_id,account_type,name) VALUES($1,'cash',$2) RETURNING id`, fx.branchID, fx.prefix+" account").Scan(&accountID); err != nil {
			t.Fatal(err)
		}
		if err := tx.QueryRow(ctx, `INSERT INTO biop_expenses(branch_id,category_id,amount_idr,expense_date,recorded_by) VALUES($1,$2,1,CURRENT_DATE,$3) RETURNING id`, fx.branchID, categoryID, fx.userID).Scan(&expenseID); err != nil {
			t.Fatal(err)
		}

		// Keep each expected constraint failure inside a savepoint; PostgreSQL
		// marks the current transaction failed after any rejected statement.
		assertCheckRejected := func(name, statement string, args ...any) {
			t.Helper()
			if _, err := tx.Exec(ctx, `SAVEPOINT constraint_probe`); err != nil {
				t.Fatal(err)
			}
			_, probeErr := tx.Exec(ctx, statement, args...)
			if probeErr == nil {
				_, _ = tx.Exec(ctx, `ROLLBACK TO SAVEPOINT constraint_probe`)
				t.Fatalf("expected %s to reject invalid data", name)
			}
			if !strings.Contains(probeErr.Error(), name) {
				_, _ = tx.Exec(ctx, `ROLLBACK TO SAVEPOINT constraint_probe`)
				t.Fatalf("expected %s, got %v", name, probeErr)
			}
			if _, err := tx.Exec(ctx, `ROLLBACK TO SAVEPOINT constraint_probe`); err != nil {
				t.Fatal(err)
			}
			if _, err := tx.Exec(ctx, `RELEASE SAVEPOINT constraint_probe`); err != nil {
				t.Fatal(err)
			}
		}

		assertCheckRejected("fee_tiers_min_nonnegative", `INSERT INTO fee_tiers(version_id,min_carton_equivalent,rate_idr) VALUES($1,-1,0)`, versionID)
		assertCheckRejected("fee_tiers_max_above_min", `INSERT INTO fee_tiers(version_id,min_carton_equivalent,max_carton_equivalent,rate_idr) VALUES($1,2,2,0)`, versionID)
		assertCheckRejected("fee_tiers_rate_nonnegative", `INSERT INTO fee_tiers(version_id,min_carton_equivalent,rate_idr) VALUES($1,0,-1)`, versionID)
		assertCheckRejected("daily_fee_results_amount_nonnegative", `INSERT INTO daily_fee_results(branch_id,employee_id,fee_date,scope,amount_idr) VALUES($1,$2,CURRENT_DATE,'SALES',-1)`, fx.branchID, fx.employee)
		assertCheckRejected("fee_payouts_amount_positive", `INSERT INTO fee_payouts(employee_id,amount_idr) VALUES($1,0)`, fx.employee)
		assertCheckRejected("biop_expenses_amount_positive", `INSERT INTO biop_expenses(branch_id,category_id,amount_idr,expense_date,recorded_by) VALUES($1,$2,0,CURRENT_DATE,$3)`, fx.branchID, categoryID, fx.userID)
		assertCheckRejected("biop_reimbursements_amount_positive", `INSERT INTO biop_reimbursements(expense_id,amount_idr) VALUES($1,0)`, expenseID)
		assertCheckRejected("financial_movements_amount_nonnegative", `INSERT INTO financial_movements(account_id,amount_idr,movement_type) VALUES($1,-1,'integration')`, accountID)
		assertCheckRejected("sales_remittances_amount_positive", `INSERT INTO sales_remittances(branch_id,sales_employee_id,remittance_date,amount_idr) VALUES($1,$2,CURRENT_DATE,0)`, fx.branchID, fx.employee)
		assertCheckRejected("branch_remittances_amount_positive", `INSERT INTO branch_remittances(branch_id,amount_idr) VALUES($1,0)`, fx.branchID)
	})

	t.Run("transaction correction is append only", func(t *testing.T) {
		tx, err := conn.Begin(ctx)
		if err != nil {
			t.Fatal(err)
		}
		defer tx.Rollback(ctx)
		var correctionID uuid.UUID
		err = tx.QueryRow(ctx, `INSERT INTO transaction_corrections(transaction_id,corrected_by,reason,before_snapshot,after_snapshot) VALUES($1,$2,'integration fixture','{}','{}') RETURNING id`, fx.sale, fx.userID).Scan(&correctionID)
		if err != nil {
			t.Fatal(err)
		}
		if _, err = tx.Exec(ctx, `SAVEPOINT before_update`); err != nil {
			t.Fatal(err)
		}
		if _, err = tx.Exec(ctx, `UPDATE transaction_corrections SET reason='mutated' WHERE id=$1`, correctionID); err == nil || !strings.Contains(err.Error(), "append-only") {
			t.Fatalf("expected append-only trigger to reject UPDATE, got %v", err)
		}
		if _, err = tx.Exec(ctx, `ROLLBACK TO SAVEPOINT before_update`); err != nil {
			t.Fatal(err)
		}
		if _, err = tx.Exec(ctx, `SAVEPOINT before_delete`); err != nil {
			t.Fatal(err)
		}
		if _, err = tx.Exec(ctx, `DELETE FROM transaction_corrections WHERE id=$1`, correctionID); err == nil || !strings.Contains(err.Error(), "append-only") {
			t.Fatalf("expected append-only trigger to reject DELETE, got %v", err)
		}
		if _, err = tx.Exec(ctx, `ROLLBACK TO SAVEPOINT before_delete`); err != nil {
			t.Fatal(err)
		}
	})

	t.Run("concurrent duplicate sale idempotency", func(t *testing.T) {
		const contenders = 2
		start := make(chan struct{})
		results := make(chan error, contenders)
		for i := 0; i < contenders; i++ {
			i := i
			go func() {
				other, connectErr := pgx.Connect(ctx, dsn)
				if connectErr != nil {
					results <- connectErr
					return
				}
				defer other.Close(context.Background())
				<-start
				var id uuid.UUID
				insertErr := other.QueryRow(ctx, `INSERT INTO sales_transactions(transaction_number,branch_id,customer_id,sales_employee_id,transaction_type,idempotency_key) VALUES($1,$2,$3,$4,'integration',$5) ON CONFLICT(idempotency_key) DO NOTHING RETURNING id`, fmt.Sprintf("%s-RACE-%d", fx.prefix, i), fx.branchID, fx.customer, fx.employee, fx.prefix+"-sale-race").Scan(&id)
				if errors.Is(insertErr, pgx.ErrNoRows) {
					results <- nil
					return
				}
				results <- insertErr
			}()
		}
		close(start)
		for i := 0; i < contenders; i++ {
			if err := <-results; err != nil {
				t.Fatal(err)
			}
		}
		var inserted int
		if err := conn.QueryRow(ctx, `SELECT count(*) FROM sales_transactions WHERE idempotency_key=$1`, fx.prefix+"-sale-race").Scan(&inserted); err != nil {
			t.Fatal(err)
		}
		if inserted != 1 {
			t.Fatalf("concurrent duplicate key created %d transactions; want exactly 1", inserted)
		}
	})
}

func createSchemaFixture(t *testing.T, ctx context.Context, conn *pgx.Conn) schemaFixture {
	t.Helper()
	fx := schemaFixture{prefix: "CP148-" + strings.ReplaceAll(uuid.NewString(), "-", "")}
	mustQueryID := func(query string, args ...any) uuid.UUID {
		var id uuid.UUID
		if err := conn.QueryRow(ctx, query, args...).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	fx.companyID = mustQueryID(`INSERT INTO companies(legal_name) VALUES($1) RETURNING id`, fx.prefix)
	fx.branchID = mustQueryID(`INSERT INTO branches(company_id,code,name) VALUES($1,$2,$3) RETURNING id`, fx.companyID, fx.prefix, fx.prefix)
	fx.userID = mustQueryID(`INSERT INTO users(username,password_hash,full_name) VALUES($1,'test-hash',$1) RETURNING id`, fx.prefix)
	fx.employee = mustQueryID(`INSERT INTO employees(user_id,employee_code,branch_id) VALUES($1,$2,$3) RETURNING id`, fx.userID, fx.prefix, fx.branchID)
	fx.customer = mustQueryID(`INSERT INTO customers(branch_id,name,address,phone) VALUES($1,$2,'test address','000') RETURNING id`, fx.branchID, fx.prefix)
	fx.product = mustQueryID(`INSERT INTO products(sku,name,pcs_per_carton) VALUES($1,$2,12) RETURNING id`, fx.prefix, fx.prefix)
	fx.sale = mustQueryID(`INSERT INTO sales_transactions(transaction_number,branch_id,customer_id,sales_employee_id,transaction_type,idempotency_key) VALUES($1,$2,$3,$4,'integration',$5) RETURNING id`, fx.prefix+"-SALE", fx.branchID, fx.customer, fx.employee, fx.prefix+"-sale-base")
	return fx
}

func cleanupSchemaFixture(t *testing.T, fx schemaFixture) {
	t.Helper()
	dsn := os.Getenv("NKA_TEST_DATABASE_URL")
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	conn, err := pgx.Connect(ctx, dsn)
	if err != nil {
		t.Errorf("connect for integration fixture cleanup: %v", err)
		return
	}
	defer conn.Close(context.Background())
	queries := []struct {
		sql  string
		args []any
	}{
		{`DELETE FROM transaction_corrections WHERE transaction_id IN (SELECT id FROM sales_transactions WHERE transaction_number LIKE $1 || '%')`, []any{fx.prefix}},
		{`DELETE FROM sales_transactions WHERE transaction_number LIKE $1 || '%'`, []any{fx.prefix}},
		{`DELETE FROM return_requests WHERE branch_id=$1`, []any{fx.branchID}},
		{`DELETE FROM daily_closings WHERE branch_id=$1`, []any{fx.branchID}},
		{`DELETE FROM product_prices WHERE product_id=$1`, []any{fx.product}},
		{`DELETE FROM price_versions WHERE version_code LIKE $1 || '%'`, []any{fx.prefix}},
		{`DELETE FROM inventory_balances WHERE branch_id=$1`, []any{fx.branchID}},
		{`DELETE FROM customers WHERE id=$1`, []any{fx.customer}},
		{`DELETE FROM products WHERE id=$1`, []any{fx.product}},
		{`DELETE FROM employees WHERE id=$1`, []any{fx.employee}},
		{`DELETE FROM users WHERE id=$1`, []any{fx.userID}},
		{`DELETE FROM branches WHERE id=$1`, []any{fx.branchID}},
		{`DELETE FROM companies WHERE id=$1`, []any{fx.companyID}},
	}
	for _, query := range queries {
		if _, err := conn.Exec(ctx, query.sql, query.args...); err != nil {
			t.Errorf("integration fixture cleanup failed: %v", err)
			return
		}
	}
}
