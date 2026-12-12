package server

import (
	"encoding/json"
	"fmt"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/kmsitcomputer/nka-dms/apps/api/internal/httpx"
	"github.com/kmsitcomputer/nka-dms/apps/api/internal/inventory"
)

func (s *Server) verifyReturn(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if uc.RoleCode != "CENTRAL" {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "verifikasi retur dilakukan oleh Pusat", nil)
		return
	}
	rid := chi.URLParam(r, "id")
	var branchID uuid.UUID
	if err := s.pool.QueryRow(r.Context(), `SELECT branch_id FROM return_requests WHERE id=$1`, rid).Scan(&branchID); err != nil {
		httpx.Fail(w, http.StatusNotFound, "NOT_FOUND", "retur tidak ditemukan", nil)
		return
	}
	tag, err := s.pool.Exec(r.Context(), `
		UPDATE return_requests SET status='verified', verified_at=now(), verified_by=$2 WHERE id=$1 AND branch_id=$3 AND status='requested'
	`, rid, uc.UserID, branchID)
	if err != nil {
		httpx.Fail(w, http.StatusBadRequest, "VERIFY_FAILED", err.Error(), nil)
		return
	}
	if tag.RowsAffected() == 0 {
		httpx.Fail(w, http.StatusConflict, "RETURN_STATE", "retur tidak lagi menunggu verifikasi", nil)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]string{"status": "verified"}, nil)
}

func (s *Server) exchangeReturn(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if uc.RoleCode != "CENTRAL" {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "penukaran retur dilakukan melalui Pusat", nil)
		return
	}
	rid := chi.URLParam(r, "id")
	err := inventory.WithTx(r.Context(), s.pool, func(tx pgx.Tx) error {
		var branchID uuid.UUID
		var status string
		if err := tx.QueryRow(r.Context(), `SELECT branch_id, status FROM return_requests WHERE id=$1 FOR UPDATE`, rid).Scan(&branchID, &status); err != nil {
			return err
		}
		if status != "verified" {
			return fmt.Errorf("retur harus terverifikasi")
		}
		rows, err := tx.Query(r.Context(), `
			SELECT product_id, qty_pcs, exchange_product_id, exchange_qty_pcs FROM return_request_items WHERE return_id=$1
		`, rid)
		if err != nil {
			return err
		}
		type returnItem struct {
			productID uuid.UUID
			qty       int
			exchange  *uuid.UUID
			exchangeQ *int
		}
		items := make([]returnItem, 0)
		for rows.Next() {
			var item returnItem
			if err := rows.Scan(&item.productID, &item.qty, &item.exchange, &item.exchangeQ); err != nil {
				rows.Close()
				return err
			}
			items = append(items, item)
		}
		if err := rows.Err(); err != nil {
			rows.Close()
			return err
		}
		rows.Close()
		if len(items) == 0 {
			return fmt.Errorf("retur tidak memiliki item")
		}
		ridUUID, _ := uuid.Parse(rid)
		for _, item := range items {
			if item.exchange == nil || item.exchangeQ == nil || *item.exchangeQ <= 0 {
				return fmt.Errorf("setiap item retur harus memiliki barang pengganti dan qty positif")
			}
			if err := inventory.ApplyMovement(r.Context(), tx, branchID, item.productID, item.qty, "return_in", "return_exchange", &ridUUID, &uc.UserID); err != nil {
				return err
			}
			if err := inventory.ApplyMovement(r.Context(), tx, branchID, *item.exchange, -*item.exchangeQ, "exchange_out", "return_exchange", &ridUUID, &uc.UserID); err != nil {
				return err
			}
		}
		_, err = tx.Exec(r.Context(), `UPDATE return_requests SET status='exchanged' WHERE id=$1`, rid)
		return err
	})
	if err != nil {
		httpx.Fail(w, http.StatusBadRequest, "EXCHANGE_FAILED", err.Error(), nil)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]string{"status": "exchanged"}, nil)
}

func (s *Server) reimburseBiop(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	eid := chi.URLParam(r, "id")
	idem := r.Header.Get("Idempotency-Key")
	var body struct {
		AccountID uuid.UUID `json:"accountId"`
	}
	if idem == "" || json.NewDecoder(r.Body).Decode(&body) != nil || body.AccountID == uuid.Nil {
		httpx.Fail(w, 400, "IDEMPOTENCY_REQUIRED", "accountId and Idempotency-Key required", nil)
		return
	}
	tx, err := s.pool.Begin(r.Context())
	if err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	var amount int64
	var status string
	var branch uuid.UUID
	var expenseDate time.Time
	if err = tx.QueryRow(r.Context(), `SELECT amount_idr,status,branch_id,expense_date FROM biop_expenses WHERE id=$1 FOR UPDATE`, eid).Scan(&amount, &status, &branch, &expenseDate); err != nil || status != "verified" {
		httpx.Fail(w, 409, "BIOP_STATE", "BIOP harus terverifikasi", nil)
		return
	}
	jakarta, err := time.LoadLocation("Asia/Jakarta")
	if err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", "timezone Asia/Jakarta unavailable", nil)
		return
	}
	if expenseDate.Format("2006-01-02") != time.Now().In(jakarta).Format("2006-01-02") {
		httpx.Fail(w, 409, "BIOP_REIMBURSEMENT_WINDOW", "penggantian Admin harus dicatat pada hari BIOP; gunakan pencatatan kewajiban Sales untuk tanggal sebelumnya", nil)
		return
	}
	var liabilityExists bool
	if err = tx.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM biop_sales_liabilities WHERE expense_id=$1)`, eid).Scan(&liabilityExists); err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	if liabilityExists {
		httpx.Fail(w, 409, "BIOP_ALREADY_SETTLED", "BIOP sudah dicatat sebagai kewajiban kepada Sales", nil)
		return
	}
	if uc.RoleCode != "CENTRAL" && uc.RoleCode != "BRANCH_ADMIN" && uc.RoleCode != "BRANCH_OWNER" {
		httpx.Fail(w, 403, "FORBIDDEN", "Admin diperlukan untuk reimburse BIOP", nil)
		return
	}
	if uc.RoleCode != "CENTRAL" && (uc.BranchID == nil || *uc.BranchID != branch) {
		httpx.Fail(w, 403, "FORBIDDEN", "BIOP di luar cabang", nil)
		return
	}
	var accountBranch *uuid.UUID
	if err = tx.QueryRow(r.Context(), `SELECT branch_id FROM financial_accounts WHERE id=$1 AND is_active FOR UPDATE`, body.AccountID).Scan(&accountBranch); err != nil || accountBranch == nil || *accountBranch != branch {
		httpx.Fail(w, 409, "ACCOUNT_SCOPE", "BIOP reimbursement masuk ke rekening aktif cabang yang sama", nil)
		return
	}
	var rid uuid.UUID
	err = tx.QueryRow(r.Context(), `INSERT INTO biop_reimbursements(expense_id,amount_idr,reimbursed_by,idempotency_key,financial_account_id) VALUES($1,$2,$3,$4,$5) RETURNING id`, eid, amount, uc.UserID, idem, body.AccountID).Scan(&rid)
	if err != nil {
		httpx.Fail(w, 409, "REIMBURSE_FAILED", "reimbursement sudah ada atau gagal", nil)
		return
	}
	if _, err = tx.Exec(r.Context(), `INSERT INTO financial_movements(account_id,amount_idr,movement_type,reference_type,reference_id,created_by,idempotency_key) VALUES($1,$2,'biop_reimbursement','biop_reimbursement',$3,$4,$5)`, body.AccountID, amount, rid, uc.UserID, "movement:biop:"+idem); err != nil {
		httpx.Fail(w, 500, "REIMBURSE_FAILED", err.Error(), nil)
		return
	}
	if err = tx.Commit(r.Context()); err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	httpx.JSON(w, 201, map[string]any{"id": rid, "amountIdr": amount}, nil)
}

func (s *Server) recordBiopSalesLiability(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if uc.RoleCode != "BRANCH_ADMIN" || uc.BranchID == nil {
		httpx.Fail(w, 403, "FORBIDDEN", "Branch Admin diperlukan untuk mencatat kewajiban BIOP kepada Sales", nil)
		return
	}
	idem := r.Header.Get("Idempotency-Key")
	if idem == "" {
		httpx.Fail(w, 400, "IDEMPOTENCY_REQUIRED", "Idempotency-Key wajib", nil)
		return
	}
	id := chi.URLParam(r, "id")
	tx, err := s.pool.Begin(r.Context())
	if err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	var amount int64
	var branchID uuid.UUID
	var status string
	var recordedBy *uuid.UUID
	if err = tx.QueryRow(r.Context(), `SELECT amount_idr,branch_id,status,recorded_by FROM biop_expenses WHERE id=$1 FOR UPDATE`, id).Scan(&amount, &branchID, &status, &recordedBy); err != nil {
		httpx.Fail(w, 404, "NOT_FOUND", "BIOP tidak ditemukan", nil)
		return
	}
	if branchID != *uc.BranchID {
		httpx.Fail(w, 403, "FORBIDDEN", "BIOP di luar cabang", nil)
		return
	}
	if status != "verified" || recordedBy == nil {
		httpx.Fail(w, 409, "BIOP_STATE", "BIOP harus terverifikasi dan memiliki Sales pencatat", nil)
		return
	}
	var salesEmployeeID uuid.UUID
	if err = tx.QueryRow(r.Context(), `SELECT e.id FROM employees e JOIN user_roles ur ON ur.user_id=e.user_id JOIN roles ro ON ro.id=ur.role_id WHERE e.user_id=$1 AND e.branch_id=$2 AND e.is_active AND ro.code='SALES' LIMIT 1`, *recordedBy, branchID).Scan(&salesEmployeeID); err != nil {
		httpx.Fail(w, 409, "SALES_NOT_FOUND", "Sales pencatat BIOP aktif pada cabang tidak ditemukan", nil)
		return
	}
	var reimbursed bool
	if err = tx.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM biop_reimbursements WHERE expense_id=$1)`, id).Scan(&reimbursed); err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	if reimbursed {
		httpx.Fail(w, 409, "BIOP_ALREADY_SETTLED", "BIOP sudah direimburse", nil)
		return
	}
	var liabilityID uuid.UUID
	if err = tx.QueryRow(r.Context(), `INSERT INTO biop_sales_liabilities(expense_id,sales_employee_id,branch_id,amount_idr,recorded_by,idempotency_key) VALUES($1,$2,$3,$4,$5,$6) RETURNING id`, id, salesEmployeeID, branchID, amount, uc.UserID, idem).Scan(&liabilityID); err != nil {
		httpx.Fail(w, 409, "BIOP_LIABILITY_FAILED", "kewajiban BIOP sudah dicatat atau idempotency key digunakan", nil)
		return
	}
	if err = tx.Commit(r.Context()); err != nil {
		httpx.Fail(w, 500, "BIOP_LIABILITY_FAILED", err.Error(), nil)
		return
	}
	s.audit(r.Context(), uc, "biop.sales_liability_recorded", "biop_sales_liability", liabilityID, map[string]any{"expenseId": id, "salesEmployeeId": salesEmployeeID, "amountIdr": amount})
	httpx.JSON(w, 201, map[string]any{"id": liabilityID, "expenseId": id, "salesEmployeeId": salesEmployeeID, "amountIdr": amount}, nil)
}

func (s *Server) branchRemittancePreview(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	branchID := uc.BranchID
	if uc.RoleCode == "CENTRAL" {
		if requested := r.URL.Query().Get("branchId"); requested != "" {
			parsed, err := uuid.Parse(requested)
			if err != nil {
				httpx.Fail(w, 400, "BAD_REQUEST", "branchId invalid", nil)
				return
			}
			branchID = &parsed
		}
	}
	if branchID == nil {
		httpx.Fail(w, 400, "BRANCH_REQUIRED", "cabang wajib", nil)
		return
	}
	var omzet, biop, fee, remitted, pending int64
	queries := []struct {
		sql  string
		dest *int64
	}{{`SELECT COALESCE(SUM(subtotal),0) FROM sales_transactions WHERE branch_id=$1 AND status='finalized'`, &omzet}, {`SELECT COALESCE(SUM(amount_idr),0) FROM biop_expenses WHERE branch_id=$1 AND status='verified'`, &biop}, {`SELECT COALESCE(SUM(fp.amount_idr),0) FROM fee_payouts fp JOIN employees e ON e.id=fp.employee_id WHERE e.branch_id=$1`, &fee}, {`SELECT COALESCE(SUM(amount_idr),0) FROM branch_remittances WHERE branch_id=$1 AND status='verified'`, &remitted}, {`SELECT COALESCE(SUM(amount_idr),0) FROM branch_remittances WHERE branch_id=$1 AND status='pending'`, &pending}}
	for _, q := range queries {
		if err := s.pool.QueryRow(r.Context(), q.sql, *branchID).Scan(q.dest); err != nil {
			httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
			return
		}
	}
	obligation := omzet - biop - fee
	httpx.JSON(w, 200, map[string]any{"omzetIdr": omzet, "biopVerifiedIdr": biop, "feeSalesPaidIdr": fee, "branchRemittanceObligationIdr": obligation, "branchRemittanceVerifiedIdr": remitted, "branchRemittancePendingIdr": pending, "branchRemittanceOutstandingIdr": obligation - remitted}, nil)
}

func (s *Server) createRoute(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	var body struct {
		RouteDate   string      `json:"routeDate"`
		CustomerIDs []uuid.UUID `json:"customerIds"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || len(body.CustomerIDs) == 0 {
		httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "customerIds wajib", nil)
		return
	}
	if uc.BranchID == nil {
		httpx.Fail(w, http.StatusBadRequest, "BRANCH_REQUIRED", "cabang wajib", nil)
		return
	}
	var empID uuid.UUID
	if err := s.pool.QueryRow(r.Context(), `SELECT id FROM employees WHERE user_id=$1 AND branch_id=$2 AND is_active`, uc.UserID, *uc.BranchID).Scan(&empID); err != nil {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "karyawan aktif pada cabang ini tidak ditemukan", nil)
		return
	}
	dt := time.Now().Format("2006-01-02")
	if body.RouteDate != "" {
		dt = body.RouteDate
	}
	var routeID uuid.UUID
	err := inventory.WithTx(r.Context(), s.pool, func(tx pgx.Tx) error {
		seen := make(map[uuid.UUID]struct{}, len(body.CustomerIDs))
		for _, cid := range body.CustomerIDs {
			if cid == uuid.Nil {
				return fmt.Errorf("customer id tidak valid")
			}
			if _, ok := seen[cid]; ok {
				return fmt.Errorf("customer id duplikat")
			}
			seen[cid] = struct{}{}
			var active bool
			if err := tx.QueryRow(r.Context(), `SELECT is_active FROM customers WHERE id=$1 AND branch_id=$2`, cid, *uc.BranchID).Scan(&active); err != nil || !active {
				return fmt.Errorf("pelanggan tidak ditemukan pada cabang ini")
			}
		}
		if err := tx.QueryRow(r.Context(), `
			INSERT INTO sales_routes (branch_id, sales_employee_id, route_date, status)
			VALUES ($1,$2,$3::date,'planned') RETURNING id
		`, *uc.BranchID, empID, dt).Scan(&routeID); err != nil {
			return err
		}
		for i, cid := range body.CustomerIDs {
			if _, err := tx.Exec(r.Context(), `
				INSERT INTO sales_route_stops (route_id, customer_id, stop_order) VALUES ($1,$2,$3)
			`, routeID, cid, i+1); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		httpx.Fail(w, http.StatusBadRequest, "ROUTE_CREATE_FAILED", err.Error(), nil)
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]any{"id": routeID, "stops": len(body.CustomerIDs)}, nil)
}

func (s *Server) listRoutes(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	q := `SELECT id, route_date, status, started_at, completed_at FROM sales_routes WHERE 1=1`
	args := []any{}
	if uc.RoleCode != "CENTRAL" {
		if uc.BranchID == nil {
			httpx.Fail(w, http.StatusForbidden, "BRANCH_REQUIRED", "konteks cabang diperlukan", nil)
			return
		}
		q += ` AND branch_id = $1`
		args = append(args, *uc.BranchID)
		if uc.RoleCode == "SALES" {
			q += ` AND sales_employee_id=(SELECT id FROM employees WHERE user_id=$2)`
			args = append(args, uc.UserID)
		}
	}
	rows, err := s.pool.Query(r.Context(), q, args...)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer rows.Close()
	var list []map[string]any
	for rows.Next() {
		var id uuid.UUID
		var dt time.Time
		var status string
		var started, completed *time.Time
		if err := rows.Scan(&id, &dt, &status, &started, &completed); err != nil {
			httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
			return
		}
		list = append(list, map[string]any{"id": id, "routeDate": dt, "status": status, "startedAt": started, "completedAt": completed})
	}
	if err := rows.Err(); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	httpx.JSON(w, http.StatusOK, list, nil)
}

func (s *Server) getRoute(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	id := chi.URLParam(r, "id")
	query := `SELECT sr.id,sr.branch_id,sr.sales_employee_id,sr.route_date,sr.status,sr.started_at,sr.completed_at
		FROM sales_routes sr WHERE sr.id=$1`
	args := []any{id}
	if uc.RoleCode != "CENTRAL" {
		if uc.BranchID == nil {
			httpx.Fail(w, http.StatusForbidden, "BRANCH_REQUIRED", "konteks cabang diperlukan", nil)
			return
		}
		query += ` AND sr.branch_id=$2`
		args = append(args, *uc.BranchID)
		if uc.RoleCode == "SALES" {
			query += ` AND sr.sales_employee_id=(SELECT id FROM employees WHERE user_id=$3)`
			args = append(args, uc.UserID)
		}
	}
	var routeID, branchID, employeeID uuid.UUID
	var routeDate time.Time
	var status string
	var started, completed *time.Time
	if err := s.pool.QueryRow(r.Context(), query, args...).Scan(&routeID, &branchID, &employeeID, &routeDate, &status, &started, &completed); err != nil {
		httpx.Fail(w, http.StatusNotFound, "NOT_FOUND", "rute tidak ditemukan", nil)
		return
	}
	rows, err := s.pool.Query(r.Context(), `SELECT srs.customer_id,c.name,srs.stop_order,srs.planned_at FROM sales_route_stops srs JOIN customers c ON c.id=srs.customer_id WHERE srs.route_id=$1 ORDER BY srs.stop_order`, routeID)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "ROUTE_READ_FAILED", err.Error(), nil)
		return
	}
	defer rows.Close()
	stops := make([]map[string]any, 0)
	for rows.Next() {
		var customerID uuid.UUID
		var customerName string
		var order int
		var planned *time.Time
		if err := rows.Scan(&customerID, &customerName, &order, &planned); err != nil {
			httpx.Fail(w, http.StatusInternalServerError, "ROUTE_READ_FAILED", err.Error(), nil)
			return
		}
		stops = append(stops, map[string]any{"customerId": customerID, "customerName": customerName, "order": order, "plannedAt": planned})
	}
	if err := rows.Err(); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "ROUTE_READ_FAILED", err.Error(), nil)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"id": routeID, "branchId": branchID, "employeeId": employeeID, "routeDate": routeDate, "status": status, "startedAt": started, "completedAt": completed, "stops": stops}, nil)
}

func (s *Server) startRoute(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	id := chi.URLParam(r, "id")
	query := `UPDATE sales_routes SET status='in_progress', started_at=now() WHERE id=$1 AND status='planned'`
	args := []any{id}
	if uc.RoleCode != "CENTRAL" {
		if uc.BranchID == nil {
			httpx.Fail(w, http.StatusForbidden, "BRANCH_REQUIRED", "konteks cabang diperlukan", nil)
			return
		}
		query += ` AND branch_id=$2`
		args = append(args, *uc.BranchID)
		if uc.RoleCode == "SALES" {
			query += ` AND sales_employee_id=(SELECT id FROM employees WHERE user_id=$3)`
			args = append(args, uc.UserID)
		}
	}
	tag, err := s.pool.Exec(r.Context(), query, args...)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	if tag.RowsAffected() == 0 {
		httpx.Fail(w, http.StatusNotFound, "NOT_FOUND", "rute tidak ditemukan atau di luar kewenangan", nil)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]string{"status": "in_progress"}, nil)
}

func (s *Server) completeRoute(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	id := chi.URLParam(r, "id")
	query := `UPDATE sales_routes SET status='completed', completed_at=now() WHERE id=$1 AND status='in_progress'`
	args := []any{id}
	if uc.RoleCode != "CENTRAL" {
		if uc.BranchID == nil {
			httpx.Fail(w, http.StatusForbidden, "BRANCH_REQUIRED", "konteks cabang diperlukan", nil)
			return
		}
		query += ` AND branch_id=$2`
		args = append(args, *uc.BranchID)
		if uc.RoleCode == "SALES" {
			query += ` AND sales_employee_id=(SELECT id FROM employees WHERE user_id=$3)`
			args = append(args, uc.UserID)
		}
	}
	tag, err := s.pool.Exec(r.Context(), query, args...)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	if tag.RowsAffected() == 0 {
		httpx.Fail(w, http.StatusNotFound, "NOT_FOUND", "rute tidak ditemukan atau di luar kewenangan", nil)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]string{"status": "completed"}, nil)
}
