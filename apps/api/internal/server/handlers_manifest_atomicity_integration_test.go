package server

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/kmsitcomputer/nka-dms/apps/api/internal/auth"
	"github.com/kmsitcomputer/nka-dms/apps/api/internal/config"
	"github.com/kmsitcomputer/nka-dms/apps/api/internal/inventory"
)

// TestCreateManifestRollsBackAllItemsOnInvalidLaterItem verifies that the
// manifest row and an earlier valid line do not survive a later invalid line.
// It only runs against a disposable database whose name contains "_test_".
func TestCreateManifestRollsBackAllItemsOnInvalidLaterItem(t *testing.T) {
	dsn := os.Getenv("NKA_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set NKA_TEST_DATABASE_URL to a disposable migrated database")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	var databaseName string
	if err := pool.QueryRow(ctx, `SELECT current_database()`).Scan(&databaseName); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(databaseName, "_test_") {
		t.Fatalf("refusing integration fixtures on database %q; name must include _test_", databaseName)
	}

	prefix := "CP148-MANIFEST-" + strings.ReplaceAll(uuid.NewString(), "-", "")
	var companyID, branchID, userID, employeeID, validProductID, inactiveProductID uuid.UUID
	mustID := func(query string, args ...any) uuid.UUID {
		t.Helper()
		var id uuid.UUID
		if err := pool.QueryRow(ctx, query, args...).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	companyID = mustID(`INSERT INTO companies(legal_name) VALUES($1) RETURNING id`, prefix)
	branchID = mustID(`INSERT INTO branches(company_id,code,name) VALUES($1,$2,$3) RETURNING id`, companyID, prefix, prefix)
	userID = mustID(`INSERT INTO users(username,password_hash,full_name) VALUES($1,'integration-test',$1) RETURNING id`, prefix)
	employeeID = mustID(`INSERT INTO employees(user_id,employee_code,branch_id) VALUES($1,$2,$3) RETURNING id`, userID, prefix, branchID)
	validProductID = mustID(`INSERT INTO products(sku,name,pcs_per_carton) VALUES($1,$2,12) RETURNING id`, prefix+"-A", prefix+" valid")
	inactiveProductID = mustID(`INSERT INTO products(sku,name,pcs_per_carton,is_active) VALUES($1,$2,12,false) RETURNING id`, prefix+"-B", prefix+" inactive")
	t.Cleanup(func() {
		cleanupCtx, cleanupCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cleanupCancel()
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM sales_manifests WHERE branch_id=$1`, branchID); err != nil {
			t.Errorf("delete fixture manifests: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM products WHERE id IN ($1,$2)`, validProductID, inactiveProductID); err != nil {
			t.Errorf("delete fixture products: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM employees WHERE id=$1`, employeeID); err != nil {
			t.Errorf("delete fixture employee: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM users WHERE id=$1`, userID); err != nil {
			t.Errorf("delete fixture user: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM branches WHERE id=$1`, branchID); err != nil {
			t.Errorf("delete fixture branch: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM companies WHERE id=$1`, companyID); err != nil {
			t.Errorf("delete fixture company: %v", err)
		}
	})

	uc := &auth.UserContext{UserID: userID, RoleCode: "CENTRAL"}
	srv := New(config.Config{}, pool)
	body, err := json.Marshal(map[string]any{
		"branchId":        branchID,
		"salesEmployeeId": employeeID,
		"items": []map[string]any{
			{"productId": validProductID, "carryQtyPcs": 3, "carryQtyCartons": 1},
			{"productId": inactiveProductID, "carryQtyPcs": 1, "carryQtyCartons": 0},
		},
	})
	if err != nil {
		t.Fatal(err)
	}
	req := httptest.NewRequest("POST", "/api/v1/manifests", bytes.NewReader(body))
	req = req.WithContext(context.WithValue(req.Context(), userCtxKey{}, uc))
	res := httptest.NewRecorder()
	srv.createManifest(res, req)
	if res.Code != 400 {
		t.Fatalf("createManifest status = %d, want 400; body=%s", res.Code, res.Body.String())
	}

	var manifests, items int
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM sales_manifests WHERE branch_id=$1 AND sales_employee_id=$2`, branchID, employeeID).Scan(&manifests); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM sales_manifest_items i JOIN sales_manifests m ON m.id=i.manifest_id WHERE m.branch_id=$1 AND m.sales_employee_id=$2`, branchID, employeeID).Scan(&items); err != nil {
		t.Fatal(err)
	}
	if manifests != 0 || items != 0 {
		t.Fatalf("invalid later item left partial manifest state: manifests=%d items=%d; want both zero", manifests, items)
	}
}

// TestDispatchShipmentRollsBackHeaderLinesAndEarlierStockWhenLaterLineCannotBeIssued
// verifies the shipment header, line rows, request state, and prior stock movements
// are atomic when a later requested item has insufficient Central stock.
func TestDispatchShipmentRollsBackHeaderLinesAndEarlierStockWhenLaterLineCannotBeIssued(t *testing.T) {
	dsn := os.Getenv("NKA_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set NKA_TEST_DATABASE_URL to a disposable migrated database")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	var databaseName string
	if err := pool.QueryRow(ctx, `SELECT current_database()`).Scan(&databaseName); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(databaseName, "_test_") {
		t.Fatalf("refusing integration fixtures on database %q; name must include _test_", databaseName)
	}

	prefix := "CP148-DISPATCH-" + strings.ReplaceAll(uuid.NewString(), "-", "")
	mustID := func(query string, args ...any) uuid.UUID {
		t.Helper()
		var id uuid.UUID
		if err := pool.QueryRow(ctx, query, args...).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	companyID := mustID(`INSERT INTO companies(legal_name) VALUES($1) RETURNING id`, prefix)
	branchID := mustID(`INSERT INTO branches(company_id,code,name) VALUES($1,'PST',$2) RETURNING id`, companyID, prefix)
	userID := mustID(`INSERT INTO users(username,password_hash,full_name) VALUES($1,'integration-test',$1) RETURNING id`, prefix)
	productA := mustID(`INSERT INTO products(sku,name,pcs_per_carton) VALUES($1,$1,12) RETURNING id`, prefix+"-A")
	productB := mustID(`INSERT INTO products(sku,name,pcs_per_carton) VALUES($1,$1,12) RETURNING id`, prefix+"-B")
	requestID := mustID(`INSERT INTO distribution_requests(request_number,branch_id,created_by) VALUES($1,$2,$3) RETURNING id`, prefix, branchID, userID)
	if _, err := pool.Exec(ctx, `INSERT INTO distribution_request_items(request_id,product_id,qty_pcs) VALUES($1,$2,3),($1,$3,1)`, requestID, productA, productB); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO inventory_balances(branch_id,product_id,qty_pcs) VALUES($1,$2,10),($1,$3,0)`, branchID, productA, productB); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		cleanupCtx, cleanupCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cleanupCancel()
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM distribution_requests WHERE id=$1`, requestID); err != nil {
			t.Errorf("delete fixture request: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM stock_movements WHERE branch_id=$1 AND product_id IN ($2,$3)`, branchID, productA, productB); err != nil {
			t.Errorf("delete fixture movements: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM inventory_balances WHERE branch_id=$1 AND product_id IN ($2,$3)`, branchID, productA, productB); err != nil {
			t.Errorf("delete fixture balances: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM products WHERE id IN ($1,$2)`, productA, productB); err != nil {
			t.Errorf("delete fixture products: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM branches WHERE id=$1`, branchID); err != nil {
			t.Errorf("delete fixture branch: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM users WHERE id=$1`, userID); err != nil {
			t.Errorf("delete fixture user: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM companies WHERE id=$1`, companyID); err != nil {
			t.Errorf("delete fixture company: %v", err)
		}
	})

	requestBody, err := json.Marshal(map[string]any{
		"requestId": requestID,
		"items": []map[string]any{
			{"productId": productA, "qtyPcs": 3},
			{"productId": productB, "qtyPcs": 1},
		},
	})
	if err != nil {
		t.Fatal(err)
	}
	req := httptest.NewRequest("POST", "/api/v1/distribution/shipments", bytes.NewReader(requestBody))
	req = req.WithContext(context.WithValue(req.Context(), userCtxKey{}, &auth.UserContext{UserID: userID, RoleCode: "CENTRAL"}))
	res := httptest.NewRecorder()
	New(config.Config{}, pool).dispatchShipment(res, req)
	if res.Code != 400 {
		t.Fatalf("dispatchShipment status = %d, want 400; body=%s", res.Code, res.Body.String())
	}

	var shipments, lines, movements int
	var status string
	var balanceA, balanceB int
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM distribution_shipments WHERE request_id=$1`, requestID).Scan(&shipments); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM distribution_shipment_items i JOIN distribution_shipments s ON s.id=i.shipment_id WHERE s.request_id=$1`, requestID).Scan(&lines); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, `SELECT status FROM distribution_requests WHERE id=$1`, requestID).Scan(&status); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, `SELECT qty_pcs FROM inventory_balances WHERE branch_id=$1 AND product_id=$2`, branchID, productA).Scan(&balanceA); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, `SELECT qty_pcs FROM inventory_balances WHERE branch_id=$1 AND product_id=$2`, branchID, productB).Scan(&balanceB); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM stock_movements WHERE branch_id=$1 AND product_id IN ($2,$3)`, branchID, productA, productB).Scan(&movements); err != nil {
		t.Fatal(err)
	}
	if shipments != 0 || lines != 0 || status != "pending" || balanceA != 10 || balanceB != 0 || movements != 0 {
		t.Fatalf("partial dispatch state: shipments=%d lines=%d request=%s balances=(%d,%d) movements=%d", shipments, lines, status, balanceA, balanceB, movements)
	}
}

// TestConcurrentInventoryIssuesDoNotOversell verifies row locking in the
// canonical stock movement transaction when simultaneous issues exceed stock.
func TestConcurrentInventoryIssuesDoNotOversell(t *testing.T) {
	dsn := os.Getenv("NKA_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set NKA_TEST_DATABASE_URL to a disposable migrated database")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	var databaseName string
	if err := pool.QueryRow(ctx, `SELECT current_database()`).Scan(&databaseName); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(databaseName, "_test_") {
		t.Fatalf("refusing integration fixtures on database %q; name must include _test_", databaseName)
	}

	prefix := "CP148-STOCK-RACE-" + strings.ReplaceAll(uuid.NewString(), "-", "")
	mustID := func(query string, args ...any) uuid.UUID {
		t.Helper()
		var id uuid.UUID
		if err := pool.QueryRow(ctx, query, args...).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	companyID := mustID(`INSERT INTO companies(legal_name) VALUES($1) RETURNING id`, prefix)
	branchID := mustID(`INSERT INTO branches(company_id,code,name) VALUES($1,$2,$3) RETURNING id`, companyID, prefix, prefix)
	productID := mustID(`INSERT INTO products(sku,name,pcs_per_carton) VALUES($1,$1,12) RETURNING id`, prefix)
	if _, err := pool.Exec(ctx, `INSERT INTO inventory_balances(branch_id,product_id,qty_pcs) VALUES($1,$2,10)`, branchID, productID); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		cleanupCtx, cleanupCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cleanupCancel()
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM stock_movements WHERE branch_id=$1 AND product_id=$2`, branchID, productID); err != nil {
			t.Errorf("delete fixture movements: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM inventory_balances WHERE branch_id=$1 AND product_id=$2`, branchID, productID); err != nil {
			t.Errorf("delete fixture balance: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM products WHERE id=$1`, productID); err != nil {
			t.Errorf("delete fixture product: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM branches WHERE id=$1`, branchID); err != nil {
			t.Errorf("delete fixture branch: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM companies WHERE id=$1`, companyID); err != nil {
			t.Errorf("delete fixture company: %v", err)
		}
	})

	start := make(chan struct{})
	results := make(chan error, 2)
	for range 2 {
		go func() {
			<-start
			results <- inventory.WithTx(ctx, pool, func(tx pgx.Tx) error {
				return inventory.ApplyMovement(ctx, tx, branchID, productID, -7, "concurrent_test_issue", "test", nil, nil)
			})
		}()
	}
	close(start)
	successes, insufficient := 0, 0
	for range 2 {
		result := <-results
		switch {
		case result == nil:
			successes++
		case errors.Is(result, inventory.ErrInsufficientStock):
			insufficient++
		default:
			t.Fatalf("unexpected inventory transaction result: %v", result)
		}
	}
	var balance, movements int
	if err := pool.QueryRow(ctx, `SELECT qty_pcs FROM inventory_balances WHERE branch_id=$1 AND product_id=$2`, branchID, productID).Scan(&balance); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM stock_movements WHERE branch_id=$1 AND product_id=$2`, branchID, productID).Scan(&movements); err != nil {
		t.Fatal(err)
	}
	if successes != 1 || insufficient != 1 || balance != 3 || movements != 1 {
		t.Fatalf("oversell invariant failed: successes=%d insufficient=%d balance=%d movements=%d", successes, insufficient, balance, movements)
	}
}

// TestConcurrentSalesFeePayoutsPayOutstandingOnce verifies concurrent requests
// cannot pay the same finalized daily Sales fee twice or duplicate its ledger row.
func TestConcurrentSalesFeePayoutsPayOutstandingOnce(t *testing.T) {
	dsn := os.Getenv("NKA_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set NKA_TEST_DATABASE_URL to a disposable migrated database")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	var databaseName string
	if err := pool.QueryRow(ctx, `SELECT current_database()`).Scan(&databaseName); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(databaseName, "_test_") {
		t.Fatalf("refusing integration fixtures on database %q; name must include _test_", databaseName)
	}

	prefix := "CP148-FEE-RACE-" + strings.ReplaceAll(uuid.NewString(), "-", "")
	mustID := func(query string, args ...any) uuid.UUID {
		t.Helper()
		var id uuid.UUID
		if err := pool.QueryRow(ctx, query, args...).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	companyID := mustID(`INSERT INTO companies(legal_name) VALUES($1) RETURNING id`, prefix)
	branchID := mustID(`INSERT INTO branches(company_id,code,name) VALUES($1,$2,$3) RETURNING id`, companyID, prefix, prefix)
	userID := mustID(`INSERT INTO users(username,password_hash,full_name) VALUES($1,'integration-test',$1) RETURNING id`, prefix)
	employeeID := mustID(`INSERT INTO employees(user_id,employee_code,branch_id) VALUES($1,$2,$3) RETURNING id`, userID, prefix, branchID)
	customerID := mustID(`INSERT INTO customers(branch_id,name,address,phone) VALUES($1,$2,'test address','0000000000') RETURNING id`, branchID, prefix)
	productID := mustID(`INSERT INTO products(sku,name,pcs_per_carton) VALUES($1,$1,12) RETURNING id`, prefix)
	accountID := mustID(`INSERT INTO financial_accounts(branch_id,account_type,name) VALUES($1,'cash',$2) RETURNING id`, branchID, prefix)
	policyID := mustID(`INSERT INTO fee_policies(scope,branch_id,name) VALUES('SALES',$1,$2) RETURNING id`, branchID, prefix)
	versionID := mustID(`INSERT INTO fee_policy_versions(policy_id,effective_at) VALUES($1,now()-interval '1 day') RETURNING id`, policyID)
	if _, err := pool.Exec(ctx, `INSERT INTO fee_tiers(version_id,min_carton_equivalent,max_carton_equivalent,rate_idr) VALUES($1,0,NULL,100)`, versionID); err != nil {
		t.Fatal(err)
	}
	jakarta, err := time.LoadLocation("Asia/Jakarta")
	if err != nil {
		t.Fatal(err)
	}
	feeDate := time.Now().In(jakarta).Format("2006-01-02")
	saleID := mustID(`INSERT INTO sales_transactions(transaction_number,branch_id,customer_id,sales_employee_id,transaction_type,status,transaction_at,subtotal) VALUES($1,$2,$3,$4,'taking_order','finalized',now(),12000) RETURNING id`, prefix, branchID, customerID, employeeID)
	if _, err := pool.Exec(ctx, `INSERT INTO sales_transaction_items(transaction_id,product_id,qty_pcs,unit_price_pcs,line_total) VALUES($1,$2,12,1000,12000)`, saleID, productID); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO daily_fee_results(branch_id,employee_id,fee_date,scope,amount_idr,finalized) VALUES($1,$2,$3::date,'SALES',100,true)`, branchID, employeeID, feeDate); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		cleanupCtx, cleanupCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cleanupCancel()
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM financial_movements WHERE account_id=$1`, accountID); err != nil {
			t.Errorf("delete fixture financial movements: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM fee_payouts WHERE employee_id=$1`, employeeID); err != nil {
			t.Errorf("delete fixture fee payouts: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM daily_fee_results WHERE branch_id=$1 AND employee_id=$2`, branchID, employeeID); err != nil {
			t.Errorf("delete fixture daily fee: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM sales_transactions WHERE id=$1`, saleID); err != nil {
			t.Errorf("delete fixture sale: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM fee_tiers WHERE version_id=$1`, versionID); err != nil {
			t.Errorf("delete fixture fee tiers: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM fee_policy_versions WHERE id=$1`, versionID); err != nil {
			t.Errorf("delete fixture fee version: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM fee_policies WHERE id=$1`, policyID); err != nil {
			t.Errorf("delete fixture fee policy: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM financial_accounts WHERE id=$1`, accountID); err != nil {
			t.Errorf("delete fixture account: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM customers WHERE id=$1`, customerID); err != nil {
			t.Errorf("delete fixture customer: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM employees WHERE id=$1`, employeeID); err != nil {
			t.Errorf("delete fixture employee: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM products WHERE id=$1`, productID); err != nil {
			t.Errorf("delete fixture product: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM users WHERE id=$1`, userID); err != nil {
			t.Errorf("delete fixture user: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM branches WHERE id=$1`, branchID); err != nil {
			t.Errorf("delete fixture branch: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM companies WHERE id=$1`, companyID); err != nil {
			t.Errorf("delete fixture company: %v", err)
		}
	})

	srv := New(config.Config{}, pool)
	start := make(chan struct{})
	type payoutResponse struct {
		status int
		body   string
	}
	statuses := make(chan payoutResponse, 2)
	for i := range 2 {
		go func(i int) {
			<-start
			body, err := json.Marshal(map[string]any{"employeeId": employeeID, "amountIdr": 100, "feeDate": feeDate, "accountId": accountID})
			if err != nil {
				statuses <- payoutResponse{status: 599, body: err.Error()}
				return
			}
			req := httptest.NewRequest("POST", "/api/v1/fees/payouts", bytes.NewReader(body))
			req.Header.Set("Idempotency-Key", fmt.Sprintf("%s-%d", prefix, i))
			req = req.WithContext(context.WithValue(req.Context(), userCtxKey{}, &auth.UserContext{UserID: userID, RoleCode: "CENTRAL"}))
			res := httptest.NewRecorder()
			srv.createFeePayout(res, req)
			statuses <- payoutResponse{status: res.Code, body: res.Body.String()}
		}(i)
	}
	close(start)
	responseA, responseB := <-statuses, <-statuses
	created, conflicts := 0, 0
	for _, response := range []payoutResponse{responseA, responseB} {
		switch response.status {
		case 201:
			created++
		case 409:
			conflicts++
		default:
			t.Fatalf("unexpected fee payout responses: %d %s ; %d %s", responseA.status, responseA.body, responseB.status, responseB.body)
		}
	}
	var payouts, movements int
	var paidTotal int64
	if err := pool.QueryRow(ctx, `SELECT count(*),COALESCE(sum(amount_idr),0) FROM fee_payouts WHERE employee_id=$1 AND fee_date=$2::date AND scope='SALES'`, employeeID, feeDate).Scan(&payouts, &paidTotal); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM financial_movements WHERE account_id=$1 AND movement_type='fee_sales_payout'`, accountID).Scan(&movements); err != nil {
		t.Fatal(err)
	}
	if created != 1 || conflicts != 1 || payouts != 1 || paidTotal != 100 || movements != 1 {
		t.Fatalf("fee payout duplicate invariant failed: created=%d conflicts=%d payouts=%d paid=%d movements=%d", created, conflicts, payouts, paidTotal, movements)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO financial_movements(account_id,amount_idr,movement_type,reference_type,created_by,idempotency_key) VALUES($1,100,'fee_sales_payout','fee_payout',$2,$3)`, accountID, userID, prefix+"-wrong-direction"); err == nil {
		t.Fatal("positive fee payout movement unexpectedly passed the direction constraint")
	}
}

// TestConcurrentBiopReimbursementsSettleOnce verifies the BIOP row lock and
// unique expense settlement prevent duplicate reimbursements and ledger rows.
func TestConcurrentBiopReimbursementsSettleOnce(t *testing.T) {
	dsn := os.Getenv("NKA_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set NKA_TEST_DATABASE_URL to a disposable migrated database")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	var databaseName string
	if err := pool.QueryRow(ctx, `SELECT current_database()`).Scan(&databaseName); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(databaseName, "_test_") {
		t.Fatalf("refusing integration fixtures on database %q; name must include _test_", databaseName)
	}

	prefix := "CP148-BIOP-RACE-" + strings.ReplaceAll(uuid.NewString(), "-", "")
	mustID := func(query string, args ...any) uuid.UUID {
		t.Helper()
		var id uuid.UUID
		if err := pool.QueryRow(ctx, query, args...).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	companyID := mustID(`INSERT INTO companies(legal_name) VALUES($1) RETURNING id`, prefix)
	branchID := mustID(`INSERT INTO branches(company_id,code,name) VALUES($1,$2,$3) RETURNING id`, companyID, prefix, prefix)
	userID := mustID(`INSERT INTO users(username,password_hash,full_name) VALUES($1,'integration-test',$1) RETURNING id`, prefix)
	categoryID := mustID(`INSERT INTO expense_categories(code,name) VALUES($1,$1) RETURNING id`, prefix)
	accountID := mustID(`INSERT INTO financial_accounts(branch_id,account_type,name) VALUES($1,'cash',$2) RETURNING id`, branchID, prefix)
	jakarta, err := time.LoadLocation("Asia/Jakarta")
	if err != nil {
		t.Fatal(err)
	}
	expenseDate := time.Now().In(jakarta).Format("2006-01-02")
	expenseID := mustID(`INSERT INTO biop_expenses(branch_id,category_id,amount_idr,description,expense_date,recorded_by,status,verified_by,verified_at) VALUES($1,$2,100,$3,$4::date,$5,'verified',$5,now()) RETURNING id`, branchID, categoryID, prefix, expenseDate, userID)
	t.Cleanup(func() {
		cleanupCtx, cleanupCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cleanupCancel()
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM financial_movements WHERE account_id=$1`, accountID); err != nil {
			t.Errorf("delete fixture financial movements: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM biop_reimbursements WHERE expense_id=$1`, expenseID); err != nil {
			t.Errorf("delete fixture reimbursement: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM biop_expenses WHERE id=$1`, expenseID); err != nil {
			t.Errorf("delete fixture expense: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM expense_categories WHERE id=$1`, categoryID); err != nil {
			t.Errorf("delete fixture category: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM financial_accounts WHERE id=$1`, accountID); err != nil {
			t.Errorf("delete fixture account: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM users WHERE id=$1`, userID); err != nil {
			t.Errorf("delete fixture user: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM branches WHERE id=$1`, branchID); err != nil {
			t.Errorf("delete fixture branch: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM companies WHERE id=$1`, companyID); err != nil {
			t.Errorf("delete fixture company: %v", err)
		}
	})

	srv := New(config.Config{}, pool)
	start := make(chan struct{})
	type reimbursementResponse struct {
		status int
		body   string
	}
	responses := make(chan reimbursementResponse, 2)
	for i := range 2 {
		go func(i int) {
			<-start
			body, err := json.Marshal(map[string]any{"accountId": accountID})
			if err != nil {
				responses <- reimbursementResponse{status: 599, body: err.Error()}
				return
			}
			req := httptest.NewRequest("POST", "/api/v1/biop/expenses/"+expenseID.String()+"/reimburse", bytes.NewReader(body))
			req.Header.Set("Idempotency-Key", fmt.Sprintf("%s-%d", prefix, i))
			routeCtx := chi.NewRouteContext()
			routeCtx.URLParams.Add("id", expenseID.String())
			req = req.WithContext(context.WithValue(context.WithValue(req.Context(), chi.RouteCtxKey, routeCtx), userCtxKey{}, &auth.UserContext{UserID: userID, RoleCode: "CENTRAL"}))
			res := httptest.NewRecorder()
			srv.reimburseBiop(res, req)
			responses <- reimbursementResponse{status: res.Code, body: res.Body.String()}
		}(i)
	}
	close(start)
	responseA, responseB := <-responses, <-responses
	created, conflicts := 0, 0
	for _, response := range []reimbursementResponse{responseA, responseB} {
		switch response.status {
		case 201:
			created++
		case 409:
			conflicts++
		default:
			t.Fatalf("unexpected BIOP reimbursement responses: %d %s ; %d %s", responseA.status, responseA.body, responseB.status, responseB.body)
		}
	}
	var reimbursements, movements int
	var total int64
	if err := pool.QueryRow(ctx, `SELECT count(*),COALESCE(sum(amount_idr),0) FROM biop_reimbursements WHERE expense_id=$1`, expenseID).Scan(&reimbursements, &total); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM financial_movements WHERE account_id=$1 AND movement_type='biop_reimbursement'`, accountID).Scan(&movements); err != nil {
		t.Fatal(err)
	}
	if created != 1 || conflicts != 1 || reimbursements != 1 || total != 100 || movements != 1 {
		t.Fatalf("BIOP settlement duplicate invariant failed: created=%d conflicts=%d reimbursements=%d total=%d movements=%d", created, conflicts, reimbursements, total, movements)
	}
}

// TestConcurrentBranchRemittanceVerificationPostsOneLedgerMovement verifies
// duplicate concurrent verification cannot post the same deposit twice.
func TestConcurrentBranchRemittanceVerificationPostsOneLedgerMovement(t *testing.T) {
	dsn := os.Getenv("NKA_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set NKA_TEST_DATABASE_URL to a disposable migrated database")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	var databaseName string
	if err := pool.QueryRow(ctx, `SELECT current_database()`).Scan(&databaseName); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(databaseName, "_test_") {
		t.Fatalf("refusing integration fixtures on database %q; name must include _test_", databaseName)
	}

	prefix := "CP148-REMIT-RACE-" + strings.ReplaceAll(uuid.NewString(), "-", "")
	mustID := func(query string, args ...any) uuid.UUID {
		t.Helper()
		var id uuid.UUID
		if err := pool.QueryRow(ctx, query, args...).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	companyID := mustID(`INSERT INTO companies(legal_name) VALUES($1) RETURNING id`, prefix)
	branchID := mustID(`INSERT INTO branches(company_id,code,name) VALUES($1,$2,$3) RETURNING id`, companyID, prefix, prefix)
	userID := mustID(`INSERT INTO users(username,password_hash,full_name) VALUES($1,'integration-test',$1) RETURNING id`, prefix)
	accountID := mustID(`INSERT INTO financial_accounts(branch_id,account_type,name) VALUES(NULL,'bank',$1) RETURNING id`, prefix)
	remittanceID := mustID(`INSERT INTO branch_remittances(branch_id,amount_idr,idempotency_key) VALUES($1,2500,$2) RETURNING id`, branchID, prefix)
	t.Cleanup(func() {
		cleanupCtx, cleanupCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cleanupCancel()
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM financial_movements WHERE account_id=$1`, accountID); err != nil {
			t.Errorf("delete fixture financial movements: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM branch_remittances WHERE id=$1`, remittanceID); err != nil {
			t.Errorf("delete fixture remittance: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM financial_accounts WHERE id=$1`, accountID); err != nil {
			t.Errorf("delete fixture account: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM audit_logs WHERE actor_user_id=$1 AND entity_type='branch_remittance' AND entity_id=$2`, userID, remittanceID); err != nil {
			t.Errorf("delete fixture audit log: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM users WHERE id=$1`, userID); err != nil {
			t.Errorf("delete fixture user: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM branches WHERE id=$1`, branchID); err != nil {
			t.Errorf("delete fixture branch: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM companies WHERE id=$1`, companyID); err != nil {
			t.Errorf("delete fixture company: %v", err)
		}
	})

	srv := New(config.Config{}, pool)
	start := make(chan struct{})
	type verifyResponse struct {
		status int
		body   string
	}
	responses := make(chan verifyResponse, 2)
	for range 2 {
		go func() {
			<-start
			body, err := json.Marshal(map[string]any{"accountId": accountID})
			if err != nil {
				responses <- verifyResponse{status: 599, body: err.Error()}
				return
			}
			req := httptest.NewRequest("POST", "/api/v1/branch-remittances/"+remittanceID.String()+"/verify", bytes.NewReader(body))
			routeCtx := chi.NewRouteContext()
			routeCtx.URLParams.Add("id", remittanceID.String())
			req = req.WithContext(context.WithValue(context.WithValue(req.Context(), chi.RouteCtxKey, routeCtx), userCtxKey{}, &auth.UserContext{UserID: userID, RoleCode: "CENTRAL"}))
			res := httptest.NewRecorder()
			srv.verifyBranchRemittance(res, req)
			responses <- verifyResponse{status: res.Code, body: res.Body.String()}
		}()
	}
	close(start)
	responseA, responseB := <-responses, <-responses
	verified, conflicts := 0, 0
	for _, response := range []verifyResponse{responseA, responseB} {
		switch response.status {
		case 200:
			verified++
		case 409:
			conflicts++
		default:
			t.Fatalf("unexpected branch remittance verification responses: %d %s ; %d %s", responseA.status, responseA.body, responseB.status, responseB.body)
		}
	}
	var status string
	var movements int
	var total int64
	if err := pool.QueryRow(ctx, `SELECT status FROM branch_remittances WHERE id=$1`, remittanceID).Scan(&status); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, `SELECT count(*),COALESCE(sum(amount_idr),0) FROM financial_movements WHERE account_id=$1 AND movement_type='branch_remittance' AND reference_id=$2`, accountID, remittanceID).Scan(&movements, &total); err != nil {
		t.Fatal(err)
	}
	if verified != 1 || conflicts != 1 || status != "verified" || movements != 1 || total != 2500 {
		t.Fatalf("duplicate branch remittance verification invariant failed: verified=%d conflicts=%d status=%s movements=%d total=%d", verified, conflicts, status, movements, total)
	}
}

// TestConcurrentSalesRemittanceVerificationPostsOneLedgerMovement verifies a
// single Sales deposit cannot be verified or posted twice under concurrent calls.
func TestConcurrentSalesRemittanceVerificationPostsOneLedgerMovement(t *testing.T) {
	dsn := os.Getenv("NKA_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set NKA_TEST_DATABASE_URL to a disposable migrated database")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	var databaseName string
	if err := pool.QueryRow(ctx, `SELECT current_database()`).Scan(&databaseName); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(databaseName, "_test_") {
		t.Fatalf("refusing integration fixtures on database %q; name must include '_test_'", databaseName)
	}

	prefix := "CP148-SALES-REMIT-RACE-" + strings.ReplaceAll(uuid.NewString(), "-", "")
	mustID := func(query string, args ...any) uuid.UUID {
		t.Helper()
		var id uuid.UUID
		if err := pool.QueryRow(ctx, query, args...).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	companyID := mustID(`INSERT INTO companies(legal_name) VALUES($1) RETURNING id`, prefix)
	branchID := mustID(`INSERT INTO branches(company_id,code,name) VALUES($1,$2,$3) RETURNING id`, companyID, prefix, prefix)
	userID := mustID(`INSERT INTO users(username,password_hash,full_name) VALUES($1,'integration-test',$1) RETURNING id`, prefix)
	employeeID := mustID(`INSERT INTO employees(user_id,employee_code,branch_id) VALUES($1,$2,$3) RETURNING id`, userID, prefix, branchID)
	accountID := mustID(`INSERT INTO financial_accounts(branch_id,account_type,name) VALUES($1,'bank',$2) RETURNING id`, branchID, prefix)
	jakarta, err := time.LoadLocation("Asia/Jakarta")
	if err != nil {
		t.Fatal(err)
	}
	remittanceDate := time.Now().In(jakarta).Format("2006-01-02")
	remittanceID := mustID(`INSERT INTO sales_remittances(branch_id,sales_employee_id,remittance_date,amount_idr,idempotency_key) VALUES($1,$2,$3::date,1000,$4) RETURNING id`, branchID, employeeID, remittanceDate, prefix)
	t.Cleanup(func() {
		cleanupCtx, cleanupCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cleanupCancel()
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM financial_movements WHERE account_id=$1`, accountID); err != nil {
			t.Errorf("delete fixture financial movements: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM sales_remittances WHERE id=$1`, remittanceID); err != nil {
			t.Errorf("delete fixture Sales remittance: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM financial_accounts WHERE id=$1`, accountID); err != nil {
			t.Errorf("delete fixture account: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM audit_logs WHERE actor_user_id=$1 AND entity_type='sales_remittance' AND entity_id=$2`, userID, remittanceID); err != nil {
			t.Errorf("delete fixture audit log: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM employees WHERE id=$1`, employeeID); err != nil {
			t.Errorf("delete fixture employee: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM users WHERE id=$1`, userID); err != nil {
			t.Errorf("delete fixture user: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM branches WHERE id=$1`, branchID); err != nil {
			t.Errorf("delete fixture branch: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM companies WHERE id=$1`, companyID); err != nil {
			t.Errorf("delete fixture company: %v", err)
		}
	})

	srv := New(config.Config{}, pool)
	start := make(chan struct{})
	type verifyResponse struct {
		status int
		body   string
	}
	responses := make(chan verifyResponse, 2)
	for range 2 {
		go func() {
			<-start
			body, err := json.Marshal(map[string]any{"accountId": accountID})
			if err != nil {
				responses <- verifyResponse{status: 599, body: err.Error()}
				return
			}
			req := httptest.NewRequest("POST", "/api/v1/sales-remittances/"+remittanceID.String()+"/verify", bytes.NewReader(body))
			routeCtx := chi.NewRouteContext()
			routeCtx.URLParams.Add("id", remittanceID.String())
			req = req.WithContext(context.WithValue(context.WithValue(req.Context(), chi.RouteCtxKey, routeCtx), userCtxKey{}, &auth.UserContext{UserID: userID, RoleCode: "CENTRAL"}))
			res := httptest.NewRecorder()
			srv.verifySalesRemittance(res, req)
			responses <- verifyResponse{status: res.Code, body: res.Body.String()}
		}()
	}
	close(start)
	responseA, responseB := <-responses, <-responses
	verified, conflicts := 0, 0
	for _, response := range []verifyResponse{responseA, responseB} {
		switch response.status {
		case 200:
			verified++
		case 409:
			conflicts++
		default:
			t.Fatalf("unexpected Sales remittance verification responses: %d %s ; %d %s", responseA.status, responseA.body, responseB.status, responseB.body)
		}
	}
	var status string
	var movements int
	var total int64
	if err := pool.QueryRow(ctx, `SELECT status FROM sales_remittances WHERE id=$1`, remittanceID).Scan(&status); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, `SELECT count(*),COALESCE(sum(amount_idr),0) FROM financial_movements WHERE account_id=$1 AND movement_type='sales_remittance' AND reference_id=$2`, accountID, remittanceID).Scan(&movements, &total); err != nil {
		t.Fatal(err)
	}
	if verified != 1 || conflicts != 1 || status != "verified" || movements != 1 || total != 1000 {
		t.Fatalf("duplicate Sales remittance verification invariant failed: verified=%d conflicts=%d status=%s movements=%d total=%d", verified, conflicts, status, movements, total)
	}
}

// TestSyncPhotoIdempotencyIsOwnerScopedAndCreatesOneAppliedOutbox verifies a
// retry is idempotent for its owner and another user cannot reuse its key.
func TestSyncPhotoIdempotencyIsOwnerScopedAndCreatesOneAppliedOutbox(t *testing.T) {
	dsn := os.Getenv("NKA_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set NKA_TEST_DATABASE_URL to a disposable migrated database")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	var databaseName string
	if err := pool.QueryRow(ctx, `SELECT current_database()`).Scan(&databaseName); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(databaseName, "_test_") {
		t.Fatalf("refusing integration fixtures on database %q; name must include '_test_'", databaseName)
	}

	prefix := "CP148-SYNC-IDEM-" + strings.ReplaceAll(uuid.NewString(), "-", "")
	mustID := func(query string, args ...any) uuid.UUID {
		t.Helper()
		var id uuid.UUID
		if err := pool.QueryRow(ctx, query, args...).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	userID := mustID(`INSERT INTO users(username,password_hash,full_name) VALUES($1,'integration-test',$1) RETURNING id`, prefix+"-owner")
	otherUserID := mustID(`INSERT INTO users(username,password_hash,full_name) VALUES($1,'integration-test',$1) RETURNING id`, prefix+"-other")
	deviceID := mustID(`INSERT INTO sync_devices(user_id,device_key) VALUES($1,$2) RETURNING id`, userID, prefix+"-device")
	otherDeviceID := mustID(`INSERT INTO sync_devices(user_id,device_key) VALUES($1,$2) RETURNING id`, otherUserID, prefix+"-other-device")
	fileID := mustID(`INSERT INTO files(storage_path,mime_type,size_bytes,uploaded_by) VALUES($1,'image/jpeg',8,$2) RETURNING id`, prefix+"/photo.jpg", userID)
	t.Cleanup(func() {
		cleanupCtx, cleanupCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cleanupCancel()
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM sync_conflicts WHERE device_id IN ($1,$2)`, deviceID, otherDeviceID); err != nil {
			t.Errorf("delete fixture sync conflicts: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM sync_outbox WHERE device_id IN ($1,$2)`, deviceID, otherDeviceID); err != nil {
			t.Errorf("delete fixture outbox: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM audit_logs WHERE actor_user_id IN ($1,$2) AND entity_type='file' AND entity_id=$3`, userID, otherUserID, fileID); err != nil {
			t.Errorf("delete fixture audit logs: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM sync_devices WHERE id IN ($1,$2)`, deviceID, otherDeviceID); err != nil {
			t.Errorf("delete fixture devices: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM files WHERE id=$1`, fileID); err != nil {
			t.Errorf("delete fixture file: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM users WHERE id IN ($1,$2)`, userID, otherUserID); err != nil {
			t.Errorf("delete fixture users: %v", err)
		}
	})

	srv := New(config.Config{}, pool)
	push := func(deviceID, ownerID uuid.UUID) *httptest.ResponseRecorder {
		t.Helper()
		body, err := json.Marshal(map[string]any{
			"deviceId": deviceID, "entityType": "photo", "payload": map[string]any{"photoFileId": fileID}, "idempotencyKey": prefix + "-shared-key",
		})
		if err != nil {
			t.Fatal(err)
		}
		req := httptest.NewRequest("POST", "/api/v1/sync/push", bytes.NewReader(body))
		req = req.WithContext(context.WithValue(req.Context(), userCtxKey{}, &auth.UserContext{UserID: ownerID, RoleCode: "SALES"}))
		res := httptest.NewRecorder()
		srv.syncPush(res, req)
		return res
	}
	first := push(deviceID, userID)
	if first.Code != 202 {
		t.Fatalf("first sync push status=%d body=%s, want 202", first.Code, first.Body.String())
	}
	var firstBody struct {
		Data struct {
			Status string `json:"status"`
		} `json:"data"`
	}
	if err := json.Unmarshal(first.Body.Bytes(), &firstBody); err != nil || firstBody.Data.Status != "applied" {
		t.Fatalf("first sync push result=%s err=%v, want applied", first.Body.String(), err)
	}
	retry := push(deviceID, userID)
	if retry.Code != 202 || !strings.Contains(retry.Body.String(), "already_queued") {
		t.Fatalf("owner retry status=%d body=%s, want 202 already_queued", retry.Code, retry.Body.String())
	}
	crossUser := push(otherDeviceID, otherUserID)
	if crossUser.Code != 409 {
		t.Fatalf("cross-user key reuse status=%d body=%s, want 409", crossUser.Code, crossUser.Body.String())
	}
	var outboxRows, appliedRows, conflicts int
	if err := pool.QueryRow(ctx, `SELECT count(*),count(*) FILTER (WHERE status='applied') FROM sync_outbox WHERE idempotency_key=$1`, prefix+"-shared-key").Scan(&outboxRows, &appliedRows); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM sync_conflicts WHERE device_id IN ($1,$2)`, deviceID, otherDeviceID).Scan(&conflicts); err != nil {
		t.Fatal(err)
	}
	if outboxRows != 1 || appliedRows != 1 || conflicts != 0 {
		t.Fatalf("sync idempotency invariant failed: outbox=%d applied=%d conflicts=%d", outboxRows, appliedRows, conflicts)
	}
}

// TestConcurrentPriceVersionCodeCreatesOneCompleteVersion verifies the unique
// version-code invariant through the canonical API handler under concurrent writes.
func TestConcurrentPriceVersionCodeCreatesOneCompleteVersion(t *testing.T) {
	dsn := os.Getenv("NKA_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set NKA_TEST_DATABASE_URL to a disposable migrated database")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	var databaseName string
	if err := pool.QueryRow(ctx, `SELECT current_database()`).Scan(&databaseName); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(databaseName, "_test_") {
		t.Fatalf("refusing integration fixtures on database %q; name must include '_test_'", databaseName)
	}

	prefix := "CP148-PRICE-RACE-" + strings.ReplaceAll(uuid.NewString(), "-", "")
	var userID, productID uuid.UUID
	if err := pool.QueryRow(ctx, `INSERT INTO users(username,password_hash,full_name) VALUES($1,'integration-test',$1) RETURNING id`, prefix).Scan(&userID); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, `INSERT INTO products(sku,name,pcs_per_carton) VALUES($1,$1,12) RETURNING id`, prefix).Scan(&productID); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		cleanupCtx, cleanupCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cleanupCancel()
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM product_prices WHERE price_version_id IN (SELECT id FROM price_versions WHERE version_code=$1)`, prefix); err != nil {
			t.Errorf("delete fixture prices: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM price_versions WHERE version_code=$1`, prefix); err != nil {
			t.Errorf("delete fixture version: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM products WHERE id=$1`, productID); err != nil {
			t.Errorf("delete fixture product: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM users WHERE id=$1`, userID); err != nil {
			t.Errorf("delete fixture user: %v", err)
		}
	})

	srv := New(config.Config{}, pool)
	start := make(chan struct{})
	type response struct {
		status int
		body   string
	}
	responses := make(chan response, 2)
	for range 2 {
		go func() {
			<-start
			body, err := json.Marshal(map[string]any{
				"versionCode": prefix,
				"effectiveAt": time.Now().Add(time.Hour).UTC(),
				"items":       []map[string]any{{"productId": productID, "pricePcs": 1000, "priceCarton": 12000}},
			})
			if err != nil {
				responses <- response{status: 599, body: err.Error()}
				return
			}
			req := httptest.NewRequest("POST", "/api/v1/pricing/versions", bytes.NewReader(body))
			req = req.WithContext(context.WithValue(req.Context(), userCtxKey{}, &auth.UserContext{UserID: userID, RoleCode: "CENTRAL"}))
			res := httptest.NewRecorder()
			srv.createPriceVersion(res, req)
			responses <- response{status: res.Code, body: res.Body.String()}
		}()
	}
	close(start)
	a, b := <-responses, <-responses
	created, rejected := 0, 0
	for _, got := range []response{a, b} {
		switch got.status {
		case http.StatusCreated:
			created++
		case http.StatusConflict:
			rejected++
		default:
			t.Fatalf("unexpected price version responses: %d %s ; %d %s", a.status, a.body, b.status, b.body)
		}
	}
	var versions, priceRows int
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM price_versions WHERE version_code=$1`, prefix).Scan(&versions); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM product_prices pp JOIN price_versions pv ON pv.id=pp.price_version_id WHERE pv.version_code=$1 AND pp.product_id=$2`, prefix, productID).Scan(&priceRows); err != nil {
		t.Fatal(err)
	}
	if created != 1 || rejected != 1 || versions != 1 || priceRows != 1 {
		t.Fatalf("price version race invariant failed: created=%d rejected=%d versions=%d priceRows=%d", created, rejected, versions, priceRows)
	}
}

// TestCreatePriceVersionRollsBackHeaderAndEarlierItemsOnInvalidLaterItem
// verifies price-version header and price rows commit atomically.
func TestCreatePriceVersionRollsBackHeaderAndEarlierItemsOnInvalidLaterItem(t *testing.T) {
	dsn := os.Getenv("NKA_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set NKA_TEST_DATABASE_URL to a disposable migrated database")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	var databaseName string
	if err := pool.QueryRow(ctx, `SELECT current_database()`).Scan(&databaseName); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(databaseName, "_test_") {
		t.Fatalf("refusing integration fixtures on database %q; name must include '_test_'", databaseName)
	}

	prefix := "CP148-PRICE-ROLLBACK-" + strings.ReplaceAll(uuid.NewString(), "-", "")
	var userID, firstProductID, secondProductID uuid.UUID
	if err := pool.QueryRow(ctx, `INSERT INTO users(username,password_hash,full_name) VALUES($1,'integration-test',$1) RETURNING id`, prefix).Scan(&userID); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, `INSERT INTO products(sku,name,pcs_per_carton) VALUES($1,$1,12) RETURNING id`, prefix+"-1").Scan(&firstProductID); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, `INSERT INTO products(sku,name,pcs_per_carton) VALUES($1,$1,12) RETURNING id`, prefix+"-2").Scan(&secondProductID); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		cleanupCtx, cleanupCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cleanupCancel()
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM product_prices WHERE price_version_id IN (SELECT id FROM price_versions WHERE version_code=$1)`, prefix); err != nil {
			t.Errorf("delete fixture prices: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM price_versions WHERE version_code=$1`, prefix); err != nil {
			t.Errorf("delete fixture version: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM products WHERE id IN ($1,$2)`, firstProductID, secondProductID); err != nil {
			t.Errorf("delete fixture products: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM users WHERE id=$1`, userID); err != nil {
			t.Errorf("delete fixture user: %v", err)
		}
	})

	body, err := json.Marshal(map[string]any{
		"versionCode": prefix,
		"effectiveAt": time.Now().Add(time.Hour).UTC(),
		"items": []map[string]any{
			{"productId": firstProductID, "pricePcs": 1000, "priceCarton": 12000},
			{"productId": secondProductID, "pricePcs": 999, "priceCarton": 12000},
		},
	})
	if err != nil {
		t.Fatal(err)
	}
	req := httptest.NewRequest("POST", "/api/v1/pricing/versions", bytes.NewReader(body))
	req = req.WithContext(context.WithValue(req.Context(), userCtxKey{}, &auth.UserContext{UserID: userID, RoleCode: "CENTRAL"}))
	res := httptest.NewRecorder()
	New(config.Config{}, pool).createPriceVersion(res, req)
	if res.Code != http.StatusBadRequest {
		t.Fatalf("invalid later item status=%d body=%s, want 400", res.Code, res.Body.String())
	}
	var versions, prices int
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM price_versions WHERE version_code=$1`, prefix).Scan(&versions); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM product_prices pp JOIN price_versions pv ON pv.id=pp.price_version_id WHERE pv.version_code=$1`, prefix).Scan(&prices); err != nil {
		t.Fatal(err)
	}
	if versions != 0 || prices != 0 {
		t.Fatalf("invalid later item left partial price version: headers=%d price_rows=%d", versions, prices)
	}
}

// TestConcurrentUnsupportedSyncConflictResolutionPreservesConflict verifies the
// handler fails closed for a conflict kind with no canonical resolution policy.
func TestConcurrentUnsupportedSyncConflictResolutionPreservesConflict(t *testing.T) {
	dsn := os.Getenv("NKA_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set NKA_TEST_DATABASE_URL to a disposable migrated database")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	var databaseName string
	if err := pool.QueryRow(ctx, `SELECT current_database()`).Scan(&databaseName); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(databaseName, "_test_") {
		t.Fatalf("refusing integration fixtures on database %q; name must include '_test_'", databaseName)
	}

	prefix := "CP148-SYNC-CONFLICT-RACE-" + strings.ReplaceAll(uuid.NewString(), "-", "")
	var userID, deviceID, outboxID, conflictID uuid.UUID
	if err := pool.QueryRow(ctx, `INSERT INTO users(username,password_hash,full_name) VALUES($1,'integration-test',$1) RETURNING id`, prefix).Scan(&userID); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, `INSERT INTO sync_devices(user_id,device_key) VALUES($1,$2) RETURNING id`, userID, prefix+"-device").Scan(&deviceID); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, `INSERT INTO sync_outbox(device_id,entity_type,payload,idempotency_key,status) VALUES($1,'customer','{}'::jsonb,$2,'conflict') RETURNING id`, deviceID, prefix+"-key").Scan(&outboxID); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, `INSERT INTO sync_conflicts(device_id,sync_outbox_id,entity_type,client_payload,server_payload) VALUES($1,$2,'customer','{}'::jsonb,'{"reason":"unsupported_entity"}'::jsonb) RETURNING id`, deviceID, outboxID).Scan(&conflictID); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		cleanupCtx, cleanupCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cleanupCancel()
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM sync_conflicts WHERE id=$1`, conflictID); err != nil {
			t.Errorf("delete fixture conflict: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM sync_outbox WHERE id=$1`, outboxID); err != nil {
			t.Errorf("delete fixture outbox: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM sync_devices WHERE id=$1`, deviceID); err != nil {
			t.Errorf("delete fixture device: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM users WHERE id=$1`, userID); err != nil {
			t.Errorf("delete fixture user: %v", err)
		}
	})

	srv := New(config.Config{}, pool)
	start := make(chan struct{})
	type response struct {
		status int
		body   string
	}
	responses := make(chan response, 2)
	for range 2 {
		go func() {
			<-start
			body := []byte(`{"resolution":"accept_server"}`)
			req := httptest.NewRequest("POST", "/api/v1/sync/conflicts/"+conflictID.String()+"/resolve", bytes.NewReader(body))
			routeCtx := chi.NewRouteContext()
			routeCtx.URLParams.Add("id", conflictID.String())
			req = req.WithContext(context.WithValue(context.WithValue(req.Context(), chi.RouteCtxKey, routeCtx), userCtxKey{}, &auth.UserContext{UserID: userID, RoleCode: "CENTRAL"}))
			res := httptest.NewRecorder()
			srv.syncResolveConflict(res, req)
			responses <- response{status: res.Code, body: res.Body.String()}
		}()
	}
	close(start)
	a, b := <-responses, <-responses
	for _, got := range []response{a, b} {
		if got.status != http.StatusConflict || !strings.Contains(got.body, "CONFLICT_REQUIRES_REVIEW") {
			t.Fatalf("unsupported conflict must remain unresolved: %d %s ; %d %s", a.status, a.body, b.status, b.body)
		}
	}
	var conflictStatus, outboxStatus string
	if err := pool.QueryRow(ctx, `SELECT status FROM sync_conflicts WHERE id=$1`, conflictID).Scan(&conflictStatus); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, `SELECT status FROM sync_outbox WHERE id=$1`, outboxID).Scan(&outboxStatus); err != nil {
		t.Fatal(err)
	}
	if conflictStatus != "open" || outboxStatus != "conflict" {
		t.Fatalf("conflict payload was changed: conflict=%s outbox=%s", conflictStatus, outboxStatus)
	}
}

// TestConcurrentShipmentReceiptsApplyBranchStockOnce verifies duplicate receive
// attempts cannot post the same dispatched quantity twice.
func TestConcurrentShipmentReceiptsApplyBranchStockOnce(t *testing.T) {
	dsn := os.Getenv("NKA_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set NKA_TEST_DATABASE_URL to a disposable migrated database")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	var databaseName string
	if err := pool.QueryRow(ctx, `SELECT current_database()`).Scan(&databaseName); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(databaseName, "_test_") {
		t.Fatalf("refusing integration fixtures on database %q; name must include '_test_'", databaseName)
	}

	prefix := "CP148-SHIP-RECEIVE-RACE-" + strings.ReplaceAll(uuid.NewString(), "-", "")
	mustID := func(query string, args ...any) uuid.UUID {
		t.Helper()
		var id uuid.UUID
		if err := pool.QueryRow(ctx, query, args...).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	companyID := mustID(`INSERT INTO companies(legal_name) VALUES($1) RETURNING id`, prefix)
	branchID := mustID(`INSERT INTO branches(company_id,code,name) VALUES($1,$2,$2) RETURNING id`, companyID, prefix)
	userID := mustID(`INSERT INTO users(username,password_hash,full_name) VALUES($1,'integration-test',$1) RETURNING id`, prefix)
	productID := mustID(`INSERT INTO products(sku,name,pcs_per_carton) VALUES($1,$1,12) RETURNING id`, prefix)
	requestID := mustID(`INSERT INTO distribution_requests(request_number,branch_id,created_by) VALUES($1,$2,$3) RETURNING id`, prefix, branchID, userID)
	if _, err := pool.Exec(ctx, `INSERT INTO distribution_request_items(request_id,product_id,qty_pcs) VALUES($1,$2,5)`, requestID, productID); err != nil {
		t.Fatal(err)
	}
	shipmentID := mustID(`INSERT INTO distribution_shipments(shipment_number,request_id,status,dispatched_at,created_by) VALUES($1,$2,'dispatched',now(),$3) RETURNING id`, prefix, requestID, userID)
	if _, err := pool.Exec(ctx, `INSERT INTO distribution_shipment_items(shipment_id,product_id,qty_pcs) VALUES($1,$2,5)`, shipmentID, productID); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		cleanupCtx, cleanupCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cleanupCancel()
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM branch_goods_receipts WHERE shipment_id=$1`, shipmentID); err != nil {
			t.Errorf("delete fixture receipt: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM stock_movements WHERE branch_id=$1 AND product_id=$2`, branchID, productID); err != nil {
			t.Errorf("delete fixture movements: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM inventory_balances WHERE branch_id=$1 AND product_id=$2`, branchID, productID); err != nil {
			t.Errorf("delete fixture balance: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM distribution_shipment_items WHERE shipment_id=$1`, shipmentID); err != nil {
			t.Errorf("delete fixture shipment items: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM distribution_shipments WHERE id=$1`, shipmentID); err != nil {
			t.Errorf("delete fixture shipment: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM distribution_request_items WHERE request_id=$1`, requestID); err != nil {
			t.Errorf("delete fixture request items: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM distribution_requests WHERE id=$1`, requestID); err != nil {
			t.Errorf("delete fixture request: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM products WHERE id=$1`, productID); err != nil {
			t.Errorf("delete fixture product: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM users WHERE id=$1`, userID); err != nil {
			t.Errorf("delete fixture user: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM branches WHERE id=$1`, branchID); err != nil {
			t.Errorf("delete fixture branch: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM companies WHERE id=$1`, companyID); err != nil {
			t.Errorf("delete fixture company: %v", err)
		}
	})

	srv := New(config.Config{}, pool)
	start := make(chan struct{})
	type response struct {
		status int
		body   string
	}
	responses := make(chan response, 2)
	for range 2 {
		go func() {
			<-start
			req := httptest.NewRequest("POST", "/api/v1/distribution/shipments/"+shipmentID.String()+"/receive", nil)
			routeCtx := chi.NewRouteContext()
			routeCtx.URLParams.Add("id", shipmentID.String())
			req = req.WithContext(context.WithValue(context.WithValue(req.Context(), chi.RouteCtxKey, routeCtx), userCtxKey{}, &auth.UserContext{UserID: userID, RoleCode: "BRANCH_ADMIN", BranchID: &branchID}))
			res := httptest.NewRecorder()
			srv.receiveShipment(res, req)
			responses <- response{status: res.Code, body: res.Body.String()}
		}()
	}
	close(start)
	a, b := <-responses, <-responses
	success, rejected := 0, 0
	for _, got := range []response{a, b} {
		switch got.status {
		case http.StatusOK:
			success++
		case http.StatusBadRequest:
			rejected++
		default:
			t.Fatalf("unexpected shipment receive responses: %d %s ; %d %s", a.status, a.body, b.status, b.body)
		}
	}
	var status string
	if err := pool.QueryRow(ctx, `SELECT status FROM distribution_shipments WHERE id=$1`, shipmentID).Scan(&status); err != nil {
		t.Fatal(err)
	}
	var receipts, movements, balance int
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM branch_goods_receipts WHERE shipment_id=$1`, shipmentID).Scan(&receipts); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM stock_movements WHERE reference_type='shipment' AND reference_id=$1 AND movement_type='branch_receipt'`, shipmentID).Scan(&movements); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, `SELECT qty_pcs FROM inventory_balances WHERE branch_id=$1 AND product_id=$2`, branchID, productID).Scan(&balance); err != nil {
		t.Fatal(err)
	}
	if success != 1 || rejected != 1 || status != "received" || receipts != 1 || movements != 1 || balance != 5 {
		t.Fatalf("shipment receive race invariant failed: success=%d rejected=%d status=%s receipts=%d movements=%d stock=%d", success, rejected, status, receipts, movements, balance)
	}
}

// TestConcurrentAcceptedSaleConflictAppliesOnce verifies parallel Admin actions
// cannot apply an accepted offline sale more than once.
func TestConcurrentAcceptedSaleConflictAppliesOnce(t *testing.T) {
	dsn := os.Getenv("NKA_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set NKA_TEST_DATABASE_URL to a disposable migrated database")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	var databaseName string
	if err := pool.QueryRow(ctx, `SELECT current_database()`).Scan(&databaseName); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(databaseName, "_test_") {
		t.Fatalf("refusing integration fixtures on database %q; name must include '_test_'", databaseName)
	}

	prefix := "CP148-ACCEPT-SALE-RACE-" + strings.ReplaceAll(uuid.NewString(), "-", "")
	mustID := func(query string, args ...any) uuid.UUID {
		t.Helper()
		var id uuid.UUID
		if err := pool.QueryRow(ctx, query, args...).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	companyID := mustID(`INSERT INTO companies(legal_name) VALUES($1) RETURNING id`, prefix)
	branchID := mustID(`INSERT INTO branches(company_id,code,name) VALUES($1,$2,$2) RETURNING id`, companyID, prefix)
	centralUserID := mustID(`INSERT INTO users(username,password_hash,full_name) VALUES($1,'integration-test',$1) RETURNING id`, prefix+"-central")
	salesUserID := mustID(`INSERT INTO users(username,password_hash,full_name) VALUES($1,'integration-test',$1) RETURNING id`, prefix+"-sales")
	employeeID := mustID(`INSERT INTO employees(user_id,employee_code,branch_id) VALUES($1,$2,$3) RETURNING id`, salesUserID, prefix, branchID)
	var salesRoleID uuid.UUID
	if err := pool.QueryRow(ctx, `SELECT id FROM roles WHERE code='SALES'`).Scan(&salesRoleID); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO user_roles(user_id,role_id,branch_id,is_primary) VALUES($1,$2,$3,true)`, salesUserID, salesRoleID, branchID); err != nil {
		t.Fatal(err)
	}
	customerID := mustID(`INSERT INTO customers(branch_id,name,address,phone) VALUES($1,$2,'test address','000') RETURNING id`, branchID, prefix)
	productID := mustID(`INSERT INTO products(sku,name,pcs_per_carton) VALUES($1,$2,12) RETURNING id`, prefix, prefix)
	priceVersionID := mustID(`INSERT INTO price_versions(version_code,effective_at,created_by) VALUES($1,now()-interval '1 hour',$2) RETURNING id`, prefix, centralUserID)
	if _, err := pool.Exec(ctx, `INSERT INTO product_prices(product_id,price_version_id,price_pcs,price_carton) VALUES($1,$2,1000,12000)`, productID, priceVersionID); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO inventory_balances(branch_id,product_id,qty_pcs) VALUES($1,$2,10)`, branchID, productID); err != nil {
		t.Fatal(err)
	}
	deviceID := mustID(`INSERT INTO sync_devices(user_id,device_key) VALUES($1,$2) RETURNING id`, salesUserID, prefix+"-device")
	idempotencyKey := prefix + "-sale-key"
	outboxID := mustID(`INSERT INTO sync_outbox(device_id,entity_type,payload,idempotency_key,status) VALUES($1,'sale','{}'::jsonb,$2,'conflict') RETURNING id`, deviceID, idempotencyKey)
	sale := salePayload{CustomerID: customerID, TransactionType: "canvassing", Items: []saleItem{{ProductID: productID, QtyPCS: 1}}, Payments: []salePayment{{Method: "cash", Amount: 1000}}}
	clientPayload, err := json.Marshal(sale)
	if err != nil {
		t.Fatal(err)
	}
	conflictID := mustID(`INSERT INTO sync_conflicts(device_id,sync_outbox_id,entity_type,client_payload,server_payload) VALUES($1,$2,'sale',$3,'{"reason":"insufficient_stock"}'::jsonb) RETURNING id`, deviceID, outboxID, clientPayload)
	t.Cleanup(func() {
		cleanupCtx, cleanupCancel := context.WithTimeout(context.Background(), 15*time.Second)
		defer cleanupCancel()
		var saleID uuid.UUID
		_ = pool.QueryRow(cleanupCtx, `SELECT id FROM sales_transactions WHERE idempotency_key=$1`, idempotencyKey).Scan(&saleID)
		if saleID != uuid.Nil {
			if _, err := pool.Exec(cleanupCtx, `DELETE FROM sales_transaction_payments WHERE transaction_id=$1`, saleID); err != nil {
				t.Errorf("delete fixture sale payments: %v", err)
			}
			if _, err := pool.Exec(cleanupCtx, `DELETE FROM sales_transaction_items WHERE transaction_id=$1`, saleID); err != nil {
				t.Errorf("delete fixture sale items: %v", err)
			}
			if _, err := pool.Exec(cleanupCtx, `DELETE FROM sales_transactions WHERE id=$1`, saleID); err != nil {
				t.Errorf("delete fixture sale: %v", err)
			}
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM audit_logs WHERE actor_user_id=$1 AND entity_type='sync_conflict' AND entity_id=$2`, centralUserID, conflictID.String()); err != nil {
			t.Errorf("delete fixture audit: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM sync_conflicts WHERE id=$1`, conflictID); err != nil {
			t.Errorf("delete fixture conflict: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM sync_outbox WHERE id=$1`, outboxID); err != nil {
			t.Errorf("delete fixture outbox: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM sync_devices WHERE id=$1`, deviceID); err != nil {
			t.Errorf("delete fixture device: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM stock_movements WHERE branch_id=$1 AND product_id=$2`, branchID, productID); err != nil {
			t.Errorf("delete fixture movements: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM inventory_balances WHERE branch_id=$1 AND product_id=$2`, branchID, productID); err != nil {
			t.Errorf("delete fixture balance: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM product_prices WHERE product_id=$1`, productID); err != nil {
			t.Errorf("delete fixture prices: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM price_versions WHERE id=$1`, priceVersionID); err != nil {
			t.Errorf("delete fixture price version: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM customers WHERE id=$1`, customerID); err != nil {
			t.Errorf("delete fixture customer: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM products WHERE id=$1`, productID); err != nil {
			t.Errorf("delete fixture product: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM employees WHERE id=$1`, employeeID); err != nil {
			t.Errorf("delete fixture employee: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM user_roles WHERE user_id=$1`, salesUserID); err != nil {
			t.Errorf("delete fixture user role: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM users WHERE id IN ($1,$2)`, centralUserID, salesUserID); err != nil {
			t.Errorf("delete fixture users: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM branches WHERE id=$1`, branchID); err != nil {
			t.Errorf("delete fixture branch: %v", err)
		}
		if _, err := pool.Exec(cleanupCtx, `DELETE FROM companies WHERE id=$1`, companyID); err != nil {
			t.Errorf("delete fixture company: %v", err)
		}
	})

	srv := New(config.Config{}, pool)
	start := make(chan struct{})
	type response struct {
		status int
		body   string
	}
	responses := make(chan response, 2)
	for range 2 {
		go func() {
			<-start
			body := []byte(`{"resolution":"accept_client"}`)
			req := httptest.NewRequest("POST", "/api/v1/sync/conflicts/"+conflictID.String()+"/resolve", bytes.NewReader(body))
			routeCtx := chi.NewRouteContext()
			routeCtx.URLParams.Add("id", conflictID.String())
			req = req.WithContext(context.WithValue(context.WithValue(req.Context(), chi.RouteCtxKey, routeCtx), userCtxKey{}, &auth.UserContext{UserID: centralUserID, RoleCode: "CENTRAL"}))
			res := httptest.NewRecorder()
			srv.syncResolveConflict(res, req)
			responses <- response{status: res.Code, body: res.Body.String()}
		}()
	}
	close(start)
	a, b := <-responses, <-responses
	accepted, rejected := 0, 0
	for _, got := range []response{a, b} {
		switch got.status {
		case http.StatusOK:
			accepted++
		case http.StatusConflict:
			rejected++
		default:
			t.Fatalf("unexpected accepted-sale conflict responses: %d %s ; %d %s", a.status, a.body, b.status, b.body)
		}
	}
	var conflictStatus, outboxStatus string
	if err := pool.QueryRow(ctx, `SELECT status FROM sync_conflicts WHERE id=$1`, conflictID).Scan(&conflictStatus); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, `SELECT status FROM sync_outbox WHERE id=$1`, outboxID).Scan(&outboxStatus); err != nil {
		t.Fatal(err)
	}
	var sales, movements, balance int
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM sales_transactions WHERE idempotency_key=$1`, idempotencyKey).Scan(&sales); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM stock_movements WHERE movement_type='sale' AND reference_type='sales_transaction' AND product_id=$1`, productID).Scan(&movements); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, `SELECT qty_pcs FROM inventory_balances WHERE branch_id=$1 AND product_id=$2`, branchID, productID).Scan(&balance); err != nil {
		t.Fatal(err)
	}
	if accepted != 1 || rejected != 1 || conflictStatus != "resolved_accept_client" || outboxStatus != "applied" || sales != 1 || movements != 1 || balance != 9 {
		t.Fatalf("accepted-sale resolution race invariant failed: accepted=%d rejected=%d conflict=%s outbox=%s sales=%d movements=%d stock=%d", accepted, rejected, conflictStatus, outboxStatus, sales, movements, balance)
	}
}
