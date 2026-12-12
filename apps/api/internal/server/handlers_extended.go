package server

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/xuri/excelize/v2"

	"github.com/kmsitcomputer/nka-dms/apps/api/internal/auth"
	"github.com/kmsitcomputer/nka-dms/apps/api/internal/httpx"
	"github.com/kmsitcomputer/nka-dms/apps/api/internal/inventory"
	"github.com/kmsitcomputer/nka-dms/apps/api/internal/rbac"
)

func (s *Server) inventoryImportTemplate(w http.ResponseWriter, _ *http.Request) {
	f := excelize.NewFile()
	_ = f.SetSheetRow("Sheet1", "A1", &[]interface{}{"sku", "qty_pcs"})
	_ = f.SetSheetRow("Sheet1", "A2", &[]interface{}{"SKU-EXAMPLE", 120})
	w.Header().Set("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
	w.Header().Set("Content-Disposition", `attachment; filename="nka-stock-import-template.xlsx"`)
	_ = f.Write(w)
}

func (s *Server) inventoryImportPreview(w http.ResponseWriter, r *http.Request) {
	rows, err := s.parseImportExcel(r)
	if err != nil {
		httpx.Fail(w, http.StatusBadRequest, "IMPORT_ERROR", err.Error(), nil)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"rows": rows, "count": len(rows)}, nil)
}

func (s *Server) inventoryImportConfirm(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	rows, err := s.parseImportExcel(r)
	if err != nil {
		httpx.Fail(w, http.StatusBadRequest, "IMPORT_ERROR", err.Error(), nil)
		return
	}
	if uc.BranchID == nil {
		httpx.Fail(w, http.StatusBadRequest, "BRANCH_REQUIRED", "cabang wajib", nil)
		return
	}
	applied := 0
	err = inventory.WithTx(r.Context(), s.pool, func(tx pgx.Tx) error {
		for _, row := range rows {
			var pid uuid.UUID
			if err := tx.QueryRow(r.Context(), `SELECT id FROM products WHERE sku = $1 AND is_active`, row.SKU).Scan(&pid); err != nil {
				return fmt.Errorf("sku tidak dikenal: %s", row.SKU)
			}
			if err := inventory.ApplyMovement(r.Context(), tx, *uc.BranchID, pid, row.QtyPCS, "opening_stock", "excel_import", nil, &uc.UserID); err != nil {
				return err
			}
			applied++
		}
		return nil
	})
	if err != nil {
		httpx.Fail(w, http.StatusBadRequest, "IMPORT_FAILED", err.Error(), nil)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]int{"applied": applied}, nil)
}

type importRow struct {
	SKU    string
	QtyPCS int
}

func (s *Server) parseImportExcel(r *http.Request) ([]importRow, error) {
	r.Body = http.MaxBytesReader(nil, r.Body, 10<<20)
	if err := r.ParseMultipartForm(10 << 20); err != nil {
		return nil, err
	}
	file, _, err := r.FormFile("file")
	if err != nil {
		return nil, err
	}
	defer file.Close()
	data, err := io.ReadAll(file)
	if err != nil {
		return nil, err
	}
	f, err := excelize.OpenReader(bytes.NewReader(data))
	if err != nil {
		return nil, err
	}
	defer f.Close()
	sheet := f.GetSheetName(0)
	rows, err := f.GetRows(sheet)
	if err != nil {
		return nil, err
	}
	var out []importRow
	for i, row := range rows {
		if i == 0 {
			if len(row) < 2 || strings.TrimSpace(strings.ToLower(row[0])) != "sku" || strings.TrimSpace(strings.ToLower(row[1])) != "qty_pcs" {
				return nil, fmt.Errorf("header harus sku,qty_pcs")
			}
			continue
		}
		if len(row) < 2 || strings.TrimSpace(row[0]) == "" {
			return nil, fmt.Errorf("data tidak lengkap baris %d", i+1)
		}
		qty, err := strconv.Atoi(strings.TrimSpace(row[1]))
		if err != nil || qty <= 0 {
			return nil, fmt.Errorf("qty tidak valid baris %d", i+1)
		}
		out = append(out, importRow{SKU: strings.TrimSpace(row[0]), QtyPCS: qty})
	}
	if len(out) == 0 {
		return nil, fmt.Errorf("file tidak memiliki item")
	}
	return out, nil
}

func (s *Server) listOpnames(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	q := `SELECT id, branch_id, status, opname_date FROM stock_opnames WHERE 1=1`
	args := []any{}
	if uc.RoleCode != "CENTRAL" {
		if uc.BranchID == nil {
			httpx.Fail(w, http.StatusForbidden, "BRANCH_REQUIRED", "konteks cabang tidak tersedia", nil)
			return
		}
		q += ` AND branch_id = $1`
		args = append(args, *uc.BranchID)
	}
	rows, err := s.pool.Query(r.Context(), q, args...)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer rows.Close()
	list := make([]map[string]any, 0)
	for rows.Next() {
		var id, bid uuid.UUID
		var status string
		var dt time.Time
		if err := rows.Scan(&id, &bid, &status, &dt); err != nil {
			httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
			return
		}
		list = append(list, map[string]any{"id": id, "branchId": bid, "status": status, "opnameDate": dt})
	}
	if err := rows.Err(); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	httpx.JSON(w, http.StatusOK, list, nil)
}

func (s *Server) createOpname(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	var body struct {
		OpnameDate string `json:"opnameDate"`
		Items      []struct {
			ProductID           uuid.UUID `json:"productId"`
			PhysicalQtyPCS      int       `json:"physicalQtyPcs"`
			ManifestCarryQtyPCS int       `json:"manifestCarryQtyPcs"`
		} `json:"items"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || len(body.Items) == 0 {
		httpx.Fail(w, 400, "BAD_REQUEST", "valid opname items required", nil)
		return
	}
	if uc.BranchID == nil {
		httpx.Fail(w, 400, "BRANCH_REQUIRED", "cabang wajib", nil)
		return
	}
	dt := time.Now().Format("2006-01-02")
	if body.OpnameDate != "" {
		dt = body.OpnameDate
	}
	var oid uuid.UUID
	err := inventory.WithTx(r.Context(), s.pool, func(tx pgx.Tx) error {
		if err := tx.QueryRow(r.Context(), `INSERT INTO stock_opnames(branch_id,status,opname_date,created_by) VALUES($1,'draft',$2::date,$3) RETURNING id`, *uc.BranchID, dt, uc.UserID).Scan(&oid); err != nil {
			return err
		}
		seen := map[uuid.UUID]bool{}
		for _, it := range body.Items {
			if it.ProductID == uuid.Nil || it.PhysicalQtyPCS < 0 || it.ManifestCarryQtyPCS < 0 || seen[it.ProductID] {
				return fmt.Errorf("item opname invalid atau duplikat")
			}
			seen[it.ProductID] = true
			var qty int
			if err := tx.QueryRow(r.Context(), `SELECT COALESCE(qty_pcs,0) FROM inventory_balances WHERE branch_id=$1 AND product_id=$2 FOR UPDATE`, *uc.BranchID, it.ProductID).Scan(&qty); err != nil && err != pgx.ErrNoRows {
				return err
			}
			if _, err := tx.Exec(r.Context(), `INSERT INTO stock_opname_items(opname_id,product_id,system_qty_pcs,physical_qty_pcs,manifest_carry_qty_pcs) VALUES($1,$2,$3,$4,$5)`, oid, it.ProductID, qty, it.PhysicalQtyPCS, it.ManifestCarryQtyPCS); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		httpx.Fail(w, 400, "OPNAME_FAILED", err.Error(), nil)
		return
	}
	httpx.JSON(w, 201, map[string]any{"id": oid}, nil)
}

func (s *Server) submitOpname(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	id := chi.URLParam(r, "id")
	tag, err := s.pool.Exec(r.Context(), `UPDATE stock_opnames SET status='submitted',submitted_at=now() WHERE id=$1 AND status='draft' AND branch_id=$2`, id, uc.BranchID)
	if err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	if tag.RowsAffected() == 0 {
		httpx.Fail(w, 409, "OPNAME_STATE", "draft opname tidak ditemukan pada cabang ini", nil)
		return
	}
	httpx.JSON(w, 200, map[string]string{"status": "submitted"}, nil)
}

func (s *Server) confirmOpname(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	oid := chi.URLParam(r, "id")
	err := inventory.WithTx(r.Context(), s.pool, func(tx pgx.Tx) error {
		var branchID uuid.UUID
		var status string
		if err := tx.QueryRow(r.Context(), `SELECT branch_id,status FROM stock_opnames WHERE id=$1 FOR UPDATE`, oid).Scan(&branchID, &status); err != nil {
			return err
		}
		if uc.RoleCode != "CENTRAL" && (uc.BranchID == nil || *uc.BranchID != branchID) {
			return fmt.Errorf("branch mismatch")
		}
		if status != "submitted" {
			return fmt.Errorf("status harus submitted")
		}
		rows, err := tx.Query(r.Context(), `SELECT product_id, system_qty_pcs, physical_qty_pcs, manifest_carry_qty_pcs FROM stock_opname_items WHERE opname_id=$1`, oid)
		if err != nil {
			return err
		}
		type opnameItem struct {
			productID uuid.UUID
			delta     int
		}
		items := make([]opnameItem, 0)
		for rows.Next() {
			var pid uuid.UUID
			var sys, phys, manifest int
			if err := rows.Scan(&pid, &sys, &phys, &manifest); err != nil {
				rows.Close()
				return err
			}
			delta := phys + manifest - sys
			if delta == 0 {
				continue
			}
			items = append(items, opnameItem{productID: pid, delta: delta})
		}
		if err := rows.Err(); err != nil {
			rows.Close()
			return err
		}
		rows.Close()
		oidUUID, _ := uuid.Parse(oid)
		for _, item := range items {
			if err := inventory.ApplyMovement(r.Context(), tx, branchID, item.productID, item.delta, "opname_adjustment", "stock_opname", &oidUUID, &uc.UserID); err != nil {
				return err
			}
		}
		_, err = tx.Exec(r.Context(), `UPDATE stock_opnames SET status='confirmed',confirmed_at=now() WHERE id=$1`, oid)
		return err
	})
	if err != nil {
		httpx.Fail(w, http.StatusBadRequest, "OPNAME_FAILED", err.Error(), nil)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]string{"status": "confirmed"}, nil)
}

func (s *Server) verifyTransactionByID(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if err := rbac.Require(uc, "verify.transactions"); err != nil {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "tidak diizinkan memverifikasi transaksi", nil)
		return
	}
	if uc.RoleCode != "CENTRAL" && uc.BranchID == nil {
		httpx.Fail(w, http.StatusForbidden, "BRANCH_REQUIRED", "branch context required", nil)
		return
	}
	if uc.RoleCode != "CENTRAL" && uc.BranchID == nil {
		httpx.Fail(w, http.StatusForbidden, "BRANCH_REQUIRED", "konteks cabang tidak tersedia", nil)
		return
	}
	id := chi.URLParam(r, "id")
	tag, err := s.pool.Exec(r.Context(), `UPDATE sales_transactions SET status='verified', verified_at=now(), verified_by=$2 WHERE id=$1 AND status='pending_verification' AND ($3::uuid IS NULL OR branch_id=$3)`, id, uc.UserID, uc.BranchID)
	if err != nil {
		httpx.Fail(w, 400, "VERIFY_FAILED", err.Error(), nil)
		return
	}
	if tag.RowsAffected() == 0 {
		httpx.Fail(w, 409, "VERIFY_STATE", "transaksi tidak pending atau di luar cabang", nil)
		return
	}
	httpx.JSON(w, 200, map[string]string{"status": "verified"}, nil)
}

func (s *Server) correctFinalizedTransaction(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if err := requireRole(uc, "CENTRAL", "BRANCH_ADMIN"); err != nil || rbac.Require(uc, "correction.write") != nil {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "koreksi transaksi final hanya untuk Admin", nil)
		return
	}
	tid := chi.URLParam(r, "id")
	var body struct {
		Reason string `json:"reason"`
		Items  []struct {
			ProductID uuid.UUID `json:"productId"`
			QtyPCS    int       `json:"qtyPcs"`
			UnitPrice int64     `json:"unitPricePcs"`
		} `json:"items"`
		Payments []struct {
			Method string `json:"method"`
			Amount int64  `json:"amount"`
		} `json:"payments"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || strings.TrimSpace(body.Reason) == "" || len(body.Items) == 0 || len(body.Payments) == 0 {
		httpx.Fail(w, 400, "BAD_REQUEST", "reason, items dan payments wajib", nil)
		return
	}
	tx, err := s.pool.Begin(r.Context())
	if err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	var before []byte
	var status string
	var transactionID, branchID, employeeID uuid.UUID
	var transactionAt time.Time
	var salesSource string
	if err = tx.QueryRow(r.Context(), `SELECT row_to_json(st),status,id,branch_id,sales_employee_id,transaction_at,sales_source FROM sales_transactions st WHERE id=$1 AND ($2::uuid IS NULL OR branch_id=$2) FOR UPDATE`, tid, branchScopeValue(uc)).Scan(&before, &status, &transactionID, &branchID, &employeeID, &transactionAt, &salesSource); err != nil {
		httpx.Fail(w, 404, "NOT_FOUND", "transaksi tidak ditemukan", nil)
		return
	}
	if status != "finalized" {
		httpx.Fail(w, 409, "NOT_FINALIZED", "koreksi hanya untuk transaksi final", nil)
		return
	}
	jakarta, tzErr := time.LoadLocation("Asia/Jakarta")
	if tzErr != nil {
		httpx.Fail(w, 500, "CORRECTION_FAILED", tzErr.Error(), nil)
		return
	}
	feeDate, dateErr := time.Parse("2006-01-02", transactionAt.In(jakarta).Format("2006-01-02"))
	if dateErr != nil {
		httpx.Fail(w, 500, "CORRECTION_FAILED", dateErr.Error(), nil)
		return
	}
	if err = appendCorrectionDetails(r, tx, transactionID, &before); err != nil {
		httpx.Fail(w, 500, "CORRECTION_FAILED", err.Error(), nil)
		return
	}
	feeScopes := []dailyFeeScope{{name: "BRANCH"}}
	if salesSource != "retail" {
		feeScopes = append([]dailyFeeScope{{name: "SALES", employeeID: &employeeID}}, feeScopes...)
	}
	feesBefore := make([]dailyFeeValue, len(feeScopes))
	feeAdjustments := make([]map[string]any, 0, len(feeScopes))
	for i, scope := range feeScopes {
		feesBefore[i], err = calculateHistoricalDailyFee(r.Context(), tx, branchID, feeDate, scope)
		if err != nil {
			httpx.Fail(w, 500, "CORRECTION_FAILED", err.Error(), nil)
			return
		}
	}
	var correctedTotal int64
	newQty := map[uuid.UUID]int{}
	newItems := make([]map[string]any, 0, len(body.Items))
	for _, item := range body.Items {
		if item.ProductID == uuid.Nil || item.QtyPCS <= 0 || item.UnitPrice < 0 {
			httpx.Fail(w, 400, "BAD_REQUEST", "item koreksi tidak valid", nil)
			return
		}
		line := int64(item.QtyPCS) * item.UnitPrice
		if item.UnitPrice != 0 && line/item.UnitPrice != int64(item.QtyPCS) {
			httpx.Fail(w, 400, "BAD_REQUEST", "nilai item melampaui batas", nil)
			return
		}
		correctedTotal += line
		newQty[item.ProductID] += item.QtyPCS
		newItems = append(newItems, map[string]any{"productId": item.ProductID, "qtyPcs": item.QtyPCS, "unitPricePcs": item.UnitPrice, "lineTotal": line})
	}
	var paidTotal int64
	for _, payment := range body.Payments {
		if payment.Amount <= 0 || (payment.Method != "cash" && payment.Method != "bank_transfer") {
			httpx.Fail(w, 400, "BAD_REQUEST", "pembayaran koreksi tidak valid", nil)
			return
		}
		paidTotal += payment.Amount
	}
	if correctedTotal <= 0 || paidTotal != correctedTotal {
		httpx.Fail(w, 400, "PAYMENT_MISMATCH", "total pembayaran harus sama dengan omzet terkoreksi", nil)
		return
	}
	oldRows, e := tx.Query(r.Context(), `SELECT product_id, SUM(qty_pcs)::int FROM sales_transaction_items WHERE transaction_id=$1 GROUP BY product_id`, transactionID)
	if e != nil {
		httpx.Fail(w, 500, "CORRECTION_FAILED", e.Error(), nil)
		return
	}
	oldQty := map[uuid.UUID]int{}
	for oldRows.Next() {
		var productID uuid.UUID
		var qty int
		if e = oldRows.Scan(&productID, &qty); e != nil {
			oldRows.Close()
			httpx.Fail(w, 500, "CORRECTION_FAILED", e.Error(), nil)
			return
		}
		oldQty[productID] = qty
	}
	if e = oldRows.Err(); e != nil {
		oldRows.Close()
		httpx.Fail(w, 500, "CORRECTION_FAILED", e.Error(), nil)
		return
	}
	oldRows.Close()
	after := map[string]any{"items": newItems, "payments": body.Payments, "subtotal": correctedTotal}
	afterJSON, e := json.Marshal(after)
	if e != nil {
		httpx.Fail(w, 500, "CORRECTION_FAILED", e.Error(), nil)
		return
	}
	var correctionID uuid.UUID
	if err = tx.QueryRow(r.Context(), `INSERT INTO transaction_corrections(transaction_id,corrected_by,reason,before_snapshot,after_snapshot) VALUES($1,$2,$3,$4::jsonb,$5::jsonb) RETURNING id`, tid, uc.UserID, strings.TrimSpace(body.Reason), before, afterJSON).Scan(&correctionID); err != nil {
		httpx.Fail(w, 500, "CORRECTION_FAILED", err.Error(), nil)
		return
	}
	for productID := range unionProductIDs(oldQty, newQty) {
		delta := oldQty[productID] - newQty[productID]
		if delta == 0 {
			continue
		}
		transactionUUID, _ := uuid.Parse(tid)
		if err = inventory.ApplyMovement(r.Context(), tx, branchID, productID, delta, "final_transaction_correction", "sales_transaction", &transactionUUID, &uc.UserID); err != nil {
			httpx.Fail(w, 409, "CORRECTION_STOCK_FAILED", err.Error(), nil)
			return
		}
	}
	if _, err = tx.Exec(r.Context(), `DELETE FROM sales_transaction_items WHERE transaction_id=$1`, transactionID); err != nil {
		httpx.Fail(w, 500, "CORRECTION_FAILED", err.Error(), nil)
		return
	}
	for _, item := range body.Items {
		line := int64(item.QtyPCS) * item.UnitPrice
		if _, err = tx.Exec(r.Context(), `INSERT INTO sales_transaction_items(transaction_id,product_id,qty_pcs,unit_price_pcs,line_total) VALUES($1,$2,$3,$4,$5)`, transactionID, item.ProductID, item.QtyPCS, item.UnitPrice, line); err != nil {
			httpx.Fail(w, 500, "CORRECTION_FAILED", err.Error(), nil)
			return
		}
	}
	if _, err = tx.Exec(r.Context(), `DELETE FROM sales_transaction_payments WHERE transaction_id=$1`, transactionID); err != nil {
		httpx.Fail(w, 500, "CORRECTION_FAILED", err.Error(), nil)
		return
	}
	for _, payment := range body.Payments {
		if _, err = tx.Exec(r.Context(), `INSERT INTO sales_transaction_payments(transaction_id,payment_method,amount) VALUES($1,$2,$3)`, transactionID, payment.Method, payment.Amount); err != nil {
			httpx.Fail(w, 500, "CORRECTION_FAILED", err.Error(), nil)
			return
		}
	}
	if _, err = tx.Exec(r.Context(), `UPDATE sales_transactions SET subtotal=$2,version=version+1,updated_at=now() WHERE id=$1`, transactionID, correctedTotal); err != nil {
		httpx.Fail(w, 500, "CORRECTION_FAILED", err.Error(), nil)
		return
	}
	var manifestID *uuid.UUID
	if err = tx.QueryRow(r.Context(), `SELECT sales_manifest_id FROM sales_transactions WHERE id=$1`, transactionID).Scan(&manifestID); err != nil {
		httpx.Fail(w, 500, "CORRECTION_FAILED", err.Error(), nil)
		return
	}
	if manifestID != nil {
		if err = reconcileManifestTx(r.Context(), tx, *manifestID); err != nil {
			httpx.Fail(w, 500, "CORRECTION_FAILED", err.Error(), nil)
			return
		}
	}
	for i, scope := range feeScopes {
		feeAfter, calcErr := calculateHistoricalDailyFee(r.Context(), tx, branchID, feeDate, scope)
		if calcErr != nil {
			httpx.Fail(w, 500, "CORRECTION_FAILED", calcErr.Error(), nil)
			return
		}
		var employee any
		if scope.employeeID != nil {
			employee = *scope.employeeID
		}
		if _, err = tx.Exec(r.Context(), `INSERT INTO fee_correction_adjustments(correction_id,branch_id,employee_id,fee_date,scope,policy_version_id,before_fee_idr,corrected_fee_idr,delta_idr) VALUES($1,$2,$3,$4::date,$5,$6,$7,$8,$9)`, correctionID, branchID, employee, feeDate, scope.name, feeAfter.policyID, feesBefore[i].amount, feeAfter.amount, feeAfter.amount-feesBefore[i].amount); err != nil {
			httpx.Fail(w, 500, "CORRECTION_FAILED", err.Error(), nil)
			return
		}
		feeAdjustments = append(feeAdjustments, map[string]any{"scope": scope.name, "employeeId": employee, "beforeIdr": feesBefore[i].amount, "correctedIdr": feeAfter.amount, "deltaIdr": feeAfter.amount - feesBefore[i].amount, "policyVersionId": feeAfter.policyID})
		// Keep an unpaid calculated balance immediately usable for payout. A paid
		// result remains immutable; its signed historical delta stays in the ledger.
		if _, err = tx.Exec(r.Context(), `UPDATE daily_fee_results d SET amount_idr=$1 WHERE d.branch_id=$2 AND d.employee_id IS NOT DISTINCT FROM $3::uuid AND d.fee_date=$4::date AND d.scope=$5 AND d.payout_id IS NULL AND (d.scope<>'BRANCH' OR NOT EXISTS (SELECT 1 FROM branch_fee_payouts bp WHERE bp.branch_id=d.branch_id AND bp.fee_date=d.fee_date))`, feeAfter.amount, branchID, employee, feeDate, scope.name); err != nil {
			httpx.Fail(w, 500, "CORRECTION_FAILED", err.Error(), nil)
			return
		}
	}
	auditMetadata, marshalErr := json.Marshal(map[string]any{
		"reason":            body.Reason,
		"correctedSubtotal": correctedTotal,
		"originalDate":      feeDate.Format("2006-01-02"),
		"salesEmployeeId":   employeeID,
	})
	if marshalErr != nil {
		httpx.Fail(w, 500, "CORRECTION_FAILED", marshalErr.Error(), nil)
		return
	}
	if _, err = tx.Exec(r.Context(), `INSERT INTO audit_logs (actor_user_id,branch_id,action,entity_type,entity_id,metadata) VALUES($1,$2,'transaction.corrected','sales_transaction',$3,$4::jsonb)`, uc.UserID, branchScopeValue(uc), transactionID, auditMetadata); err != nil {
		httpx.Fail(w, 500, "CORRECTION_FAILED", err.Error(), nil)
		return
	}
	if err = tx.Commit(r.Context()); err != nil {
		httpx.Fail(w, 500, "CORRECTION_FAILED", err.Error(), nil)
		return
	}
	httpx.JSON(w, 200, map[string]any{"status": "corrected", "subtotal": correctedTotal, "originalTransactionDate": feeDate.Format("2006-01-02"), "feeAdjustments": feeAdjustments}, nil)
}

func appendCorrectionDetails(r *http.Request, tx pgx.Tx, transactionID uuid.UUID, parent *[]byte) error {
	var items, payments []byte
	if err := tx.QueryRow(r.Context(), `SELECT COALESCE(jsonb_agg(to_jsonb(i)), '[]'::jsonb) FROM sales_transaction_items i WHERE transaction_id=$1`, transactionID).Scan(&items); err != nil {
		return err
	}
	if err := tx.QueryRow(r.Context(), `SELECT COALESCE(jsonb_agg(to_jsonb(p)), '[]'::jsonb) FROM sales_transaction_payments p WHERE transaction_id=$1`, transactionID).Scan(&payments); err != nil {
		return err
	}
	var snapshot map[string]json.RawMessage
	if err := json.Unmarshal(*parent, &snapshot); err != nil {
		return err
	}
	snapshot["items"], snapshot["payments"] = items, payments
	encoded, err := json.Marshal(snapshot)
	if err == nil {
		*parent = encoded
	}
	return err
}

func unionProductIDs(a, b map[uuid.UUID]int) map[uuid.UUID]struct{} {
	ids := make(map[uuid.UUID]struct{}, len(a)+len(b))
	for id := range a {
		ids[id] = struct{}{}
	}
	for id := range b {
		ids[id] = struct{}{}
	}
	return ids
}

func (s *Server) exportSalesExcel(w http.ResponseWriter, r *http.Request) {
	recorder := httptest.NewRecorder()
	s.reportSalesSummary(recorder, r)
	if recorder.Code != http.StatusOK {
		for key, values := range recorder.Header() {
			for _, value := range values {
				w.Header().Add(key, value)
			}
		}
		w.WriteHeader(recorder.Code)
		_, _ = w.Write(recorder.Body.Bytes())
		return
	}
	var envelope struct {
		Data struct {
			Period           string `json:"period"`
			FromDate         string `json:"fromDate"`
			ToDate           string `json:"toDate"`
			TransactionCount int    `json:"transactionCount"`
			SubtotalIDR      int64  `json:"subtotalIdr"`
			Products         []struct {
				SKU         string `json:"sku"`
				ProductName string `json:"productName"`
				QtyPCS      int    `json:"qtyPcs"`
				Cartons     int    `json:"cartons"`
				LeftoverPCS int    `json:"leftoverPcs"`
				SubtotalIDR int64  `json:"subtotalIdr"`
			} `json:"products"`
		} `json:"data"`
	}
	if err := json.Unmarshal(recorder.Body.Bytes(), &envelope); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "REPORT_FAILED", "gagal membaca hasil laporan", nil)
		return
	}
	f := excelize.NewFile()
	_ = f.SetSheetName("Sheet1", "Ringkasan")
	_ = f.SetSheetRow("Ringkasan", "A1", &[]interface{}{"periode", "dari", "sampai", "transaksi_final", "omzet_rupiah"})
	_ = f.SetSheetRow("Ringkasan", "A2", &[]interface{}{envelope.Data.Period, envelope.Data.FromDate, envelope.Data.ToDate, envelope.Data.TransactionCount, envelope.Data.SubtotalIDR})
	_, _ = f.NewSheet("Produk")
	_ = f.SetSheetRow("Produk", "A1", &[]interface{}{"sku", "produk", "qty_pcs", "karton_utuh", "sisa_pcs", "omzet_rupiah"})
	for i, product := range envelope.Data.Products {
		_ = f.SetSheetRow("Produk", fmt.Sprintf("A%d", i+2), &[]interface{}{product.SKU, product.ProductName, product.QtyPCS, product.Cartons, product.LeftoverPCS, product.SubtotalIDR})
	}
	w.Header().Set("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
	w.Header().Set("Content-Disposition", `attachment; filename="nka-sales-report.xlsx"`)
	_ = f.Write(w)
}

func (s *Server) syncBootstrap(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	var gpsValidationRadius map[string]any
	var radiusMeters float64
	err := s.pool.QueryRow(r.Context(), `SELECT (value->>'radiusMeters')::float8 FROM system_settings WHERE key='gps_validation_radius'`).Scan(&radiusMeters)
	if err == nil && radiusMeters > 0 {
		gpsValidationRadius = map[string]any{"radiusMeters": radiusMeters}
	} else if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		httpx.Fail(w, 500, "SYNC_BOOTSTRAP_FAILED", err.Error(), nil)
		return
	}
	catalog, err := s.pool.Query(r.Context(), `
		SELECT p.id, p.sku, p.name, p.pcs_per_carton, price.price_pcs, price.price_carton
		FROM products p
		JOIN LATERAL (
			SELECT pp.price_pcs, pp.price_carton
			FROM product_prices pp
			JOIN price_versions pv ON pv.id = pp.price_version_id
			WHERE pp.product_id = p.id AND pv.effective_at <= now()
			ORDER BY pv.effective_at DESC, pv.created_at DESC, pv.id DESC
			LIMIT 1
		) price ON true
		WHERE p.is_active`)
	if err != nil {
		httpx.Fail(w, 500, "SYNC_BOOTSTRAP_FAILED", err.Error(), nil)
		return
	}
	defer catalog.Close()
	products := make([]map[string]any, 0)
	for catalog.Next() {
		var id uuid.UUID
		var sku, name string
		var ppc int
		var pp, pc int64
		if err := catalog.Scan(&id, &sku, &name, &ppc, &pp, &pc); err != nil {
			httpx.Fail(w, 500, "SYNC_BOOTSTRAP_FAILED", err.Error(), nil)
			return
		}
		products = append(products, map[string]any{"id": id, "sku": sku, "name": name, "pcsPerCarton": ppc, "pricePcs": pp, "priceCarton": pc})
	}
	if err := catalog.Err(); err != nil {
		httpx.Fail(w, 500, "SYNC_BOOTSTRAP_FAILED", err.Error(), nil)
		return
	}
	customers := make([]map[string]any, 0)
	if uc.RoleCode == "PARTNER" {
		// A Mitra may work offline with its own store record for returns, but
		// must not receive the branch-wide customer directory.
		crows, err := s.pool.Query(r.Context(), `SELECT id, name, phone, address, ST_Y(location::geometry), ST_X(location::geometry) FROM customers WHERE id=(SELECT customer_id FROM partner_accounts WHERE user_id=$1) AND is_active`, uc.UserID)
		if err != nil {
			httpx.Fail(w, 500, "SYNC_BOOTSTRAP_FAILED", err.Error(), nil)
			return
		}
		defer crows.Close()
		for crows.Next() {
			var id uuid.UUID
			var name, phone, address string
			var latitude, longitude *float64
			if err := crows.Scan(&id, &name, &phone, &address, &latitude, &longitude); err != nil {
				httpx.Fail(w, 500, "SYNC_BOOTSTRAP_FAILED", err.Error(), nil)
				return
			}
			customer := map[string]any{"id": id, "name": name, "phone": phone, "address": address}
			if latitude != nil && longitude != nil {
				customer["latitude"] = *latitude
				customer["longitude"] = *longitude
			}
			customers = append(customers, customer)
		}
		if err := crows.Err(); err != nil {
			httpx.Fail(w, 500, "SYNC_BOOTSTRAP_FAILED", err.Error(), nil)
			return
		}
	} else if uc.BranchID != nil && uc.RoleCode != "SALES_RETAIL" {
		// Keep offline field maps and visit selection usable by preserving the
		// canonical PostGIS coordinates in the bootstrap cache.
		crows, err := s.pool.Query(r.Context(), `SELECT id, name, phone, address, ST_Y(location::geometry), ST_X(location::geometry) FROM customers WHERE branch_id=$1 AND is_active`, *uc.BranchID)
		if err != nil {
			httpx.Fail(w, 500, "SYNC_BOOTSTRAP_FAILED", err.Error(), nil)
			return
		}
		defer crows.Close()
		for crows.Next() {
			var id uuid.UUID
			var name, phone, address string
			var latitude, longitude *float64
			if err := crows.Scan(&id, &name, &phone, &address, &latitude, &longitude); err != nil {
				httpx.Fail(w, 500, "SYNC_BOOTSTRAP_FAILED", err.Error(), nil)
				return
			}
			customer := map[string]any{"id": id, "name": name, "phone": phone, "address": address}
			if latitude != nil && longitude != nil {
				customer["latitude"] = *latitude
				customer["longitude"] = *longitude
			}
			customers = append(customers, customer)
		}
		if err := crows.Err(); err != nil {
			httpx.Fail(w, 500, "SYNC_BOOTSTRAP_FAILED", err.Error(), nil)
			return
		}
	}
	expenseCategories := make([]map[string]any, 0)
	if uc.BranchID != nil {
		categoryRows, err := s.pool.Query(r.Context(), `SELECT id,code,name FROM expense_categories WHERE is_active ORDER BY name`)
		if err != nil {
			httpx.Fail(w, 500, "SYNC_BOOTSTRAP_FAILED", err.Error(), nil)
			return
		}
		defer categoryRows.Close()
		for categoryRows.Next() {
			var id uuid.UUID
			var code, name string
			if err := categoryRows.Scan(&id, &code, &name); err != nil {
				httpx.Fail(w, 500, "SYNC_BOOTSTRAP_FAILED", err.Error(), nil)
				return
			}
			expenseCategories = append(expenseCategories, map[string]any{"id": id, "code": code, "name": name})
		}
		if err := categoryRows.Err(); err != nil {
			httpx.Fail(w, 500, "SYNC_BOOTSTRAP_FAILED", err.Error(), nil)
			return
		}
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"products": products, "customers": customers, "expenseCategories": expenseCategories, "gpsValidationRadius": gpsValidationRadius, "serverTime": time.Now()}, nil)
}

func (s *Server) syncChanges(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	since := r.URL.Query().Get("since")
	if since != "" {
		if _, err := time.Parse(time.RFC3339Nano, since); err != nil {
			httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "since harus RFC3339", nil)
			return
		}
	}
	tx, err := s.pool.BeginTx(r.Context(), pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SYNC_READ_FAILED", err.Error(), nil)
		return
	}
	defer tx.Rollback(r.Context())
	var snapshotTime time.Time
	if err := tx.QueryRow(r.Context(), `SELECT clock_timestamp()`).Scan(&snapshotTime); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SYNC_READ_FAILED", err.Error(), nil)
		return
	}
	rows, err := tx.Query(r.Context(), `
		SELECT id, entity_type, idempotency_key, payload, status, created_at, updated_at FROM sync_outbox
		WHERE device_id IN (SELECT id FROM sync_devices WHERE user_id=$1)
		AND GREATEST(created_at,updated_at) > COALESCE(NULLIF($2,'')::timestamptz, '1970-01-01')
		AND GREATEST(created_at,updated_at) <= $3
		ORDER BY GREATEST(created_at,updated_at),id LIMIT 200`, uc.UserID, since, snapshotTime)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SYNC_READ_FAILED", err.Error(), nil)
		return
	}
	defer rows.Close()
	list := make([]map[string]any, 0)
	var cursorTime time.Time
	for rows.Next() {
		var id uuid.UUID
		var etype, key, status string
		var payload []byte
		var at, updatedAt time.Time
		if err := rows.Scan(&id, &etype, &key, &payload, &status, &at, &updatedAt); err != nil {
			httpx.Fail(w, http.StatusInternalServerError, "SYNC_READ_FAILED", err.Error(), nil)
			return
		}
		list = append(list, map[string]any{"id": id, "entityType": etype, "idempotencyKey": key, "payload": json.RawMessage(payload), "status": status, "createdAt": at, "updatedAt": updatedAt})
		changeTime := at
		if updatedAt.After(changeTime) {
			changeTime = updatedAt
		}
		if changeTime.After(cursorTime) {
			cursorTime = changeTime
		}
	}
	if err := rows.Err(); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SYNC_READ_FAILED", err.Error(), nil)
		return
	}
	if err := tx.Commit(r.Context()); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SYNC_READ_FAILED", err.Error(), nil)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"changes": list, "serverTime": snapshotTime}, nil)
}

func (s *Server) syncConflicts(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if uc.RoleCode != "CENTRAL" && uc.RoleCode != "BRANCH_ADMIN" {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "konflik sinkronisasi ditangani Pusat atau Admin Cabang", nil)
		return
	}
	if err := rbac.Require(uc, "sync.resolve"); err != nil {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "tidak diizinkan melihat konflik sinkronisasi", nil)
		return
	}
	rows, err := s.pool.Query(r.Context(), `SELECT sc.id,sc.device_id,sc.sync_outbox_id,sc.entity_type,sc.client_payload,sc.server_payload,sc.status,sc.resolved_at,sc.resolved_by
		FROM sync_conflicts sc JOIN sync_devices d ON d.id=sc.device_id
		WHERE sc.status='open' AND ($1='CENTRAL' OR EXISTS(SELECT 1 FROM employees e WHERE e.user_id=d.user_id AND e.branch_id=$2::uuid))
		ORDER BY sc.id LIMIT 200`, uc.RoleCode, uc.BranchID)
	if err != nil {
		httpx.Fail(w, 500, "SYNC_CONFLICTS_FAILED", err.Error(), nil)
		return
	}
	defer rows.Close()
	list := make([]map[string]any, 0)
	for rows.Next() {
		var id, deviceID uuid.UUID
		var outboxID *uuid.UUID
		var entityType, status string
		var clientPayload, serverPayload []byte
		var resolvedAt *time.Time
		var resolvedBy *uuid.UUID
		if err := rows.Scan(&id, &deviceID, &outboxID, &entityType, &clientPayload, &serverPayload, &status, &resolvedAt, &resolvedBy); err != nil {
			httpx.Fail(w, 500, "SYNC_CONFLICTS_FAILED", err.Error(), nil)
			return
		}
		list = append(list, map[string]any{"id": id, "deviceId": deviceID, "outboxId": outboxID, "entityType": entityType, "clientPayload": json.RawMessage(clientPayload), "serverPayload": json.RawMessage(serverPayload), "status": status, "resolvedAt": resolvedAt, "resolvedBy": resolvedBy})
	}
	if err := rows.Err(); err != nil {
		httpx.Fail(w, 500, "SYNC_CONFLICTS_FAILED", err.Error(), nil)
		return
	}
	httpx.JSON(w, 200, list, nil)
}

func (s *Server) syncResolveConflict(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if uc.RoleCode != "CENTRAL" && uc.RoleCode != "BRANCH_ADMIN" {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "konflik sinkronisasi ditangani Pusat atau Admin Cabang", nil)
		return
	}
	if err := rbac.Require(uc, "sync.resolve"); err != nil {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "tidak diizinkan menyelesaikan konflik sinkronisasi", nil)
		return
	}
	var body struct {
		Resolution string `json:"resolution"`
		Reason     string `json:"reason"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || (body.Resolution != "accept_server" && body.Resolution != "accept_client") {
		httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "resolution tidak valid", nil)
		return
	}
	cid := chi.URLParam(r, "id")
	isOutbox := false
	if cid == "" {
		cid = chi.URLParam(r, "outboxId")
		isOutbox = true
	}
	if isOutbox {
		if _, parseErr := uuid.Parse(cid); parseErr != nil {
			httpx.Fail(w, 400, "BAD_REQUEST", "id antrean tidak valid", nil)
			return
		}
		httpx.Fail(w, http.StatusConflict, "LATE_SYNC_REQUIRES_HISTORICAL_CORRECTION", "data setelah closing tetap dipertahankan; gunakan alur koreksi historis yang tercatat setelah transaksi dapat direkonsiliasi", map[string]any{"outboxId": cid, "status": "late_after_closing"})
		return
	}
	tx, err := s.pool.Begin(r.Context())
	if err != nil {
		httpx.Fail(w, 500, "RESOLVE_FAILED", err.Error(), nil)
		return
	}
	defer tx.Rollback(r.Context())
	var outboxID *uuid.UUID
	var entityType string
	var clientPayload, serverPayload []byte
	err = tx.QueryRow(r.Context(), `SELECT sc.sync_outbox_id,sc.entity_type,sc.client_payload,sc.server_payload
		FROM sync_conflicts sc JOIN sync_devices d ON d.id=sc.device_id
		WHERE sc.id=$1 AND sc.status='open' AND (
			d.user_id=$2 OR $3='CENTRAL' OR EXISTS (
				SELECT 1 FROM employees e WHERE e.user_id=d.user_id AND e.branch_id=$4::uuid
			)
		) FOR UPDATE OF sc`, cid, uc.UserID, uc.RoleCode, uc.BranchID).Scan(&outboxID, &entityType, &clientPayload, &serverPayload)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.Fail(w, 409, "CONFLICT_STATE", "conflict tidak ditemukan atau sudah diselesaikan", nil)
		return
	}
	if err != nil {
		httpx.Fail(w, 400, "RESOLVE_FAILED", err.Error(), nil)
		return
	}
	var currentServer struct {
		Reason string `json:"reason"`
	}
	if err := json.Unmarshal(serverPayload, &currentServer); err != nil || entityType != "sale" || outboxID == nil || (currentServer.Reason != "insufficient_stock" && currentServer.Reason != "concurrent_stock_change" && currentServer.Reason != "late_after_closing") {
		httpx.Fail(w, http.StatusConflict, "CONFLICT_REQUIRES_REVIEW", "konflik ini dipertahankan untuk review Admin; jenis konflik ini belum memiliki tindakan canonical yang ditetapkan", map[string]any{"entityType": entityType, "reason": currentServer.Reason})
		return
	}
	if body.Resolution != "accept_client" {
		httpx.Fail(w, http.StatusConflict, "OFFLINE_SALE_MUST_BE_PRESERVED", "penjualan lapangan tidak dapat dibuang dengan memilih data server; pastikan stok telah ditangani lalu terapkan payload penjualan canonical", nil)
		return
	}
	var sale salePayload
	if err := json.Unmarshal(clientPayload, &sale); err != nil {
		httpx.Fail(w, http.StatusConflict, "INVALID_CONFLICT_PAYLOAD", "payload penjualan konflik tidak dapat dibaca", nil)
		return
	}
	var idempotencyKey string
	var deviceID uuid.UUID
	if err := tx.QueryRow(r.Context(), `SELECT idempotency_key,device_id FROM sync_outbox WHERE id=$1 AND status IN ('conflict','late_after_closing') FOR UPDATE`, *outboxID).Scan(&idempotencyKey, &deviceID); err != nil {
		httpx.Fail(w, http.StatusConflict, "CONFLICT_STATE", "antrean penjualan konflik tidak ditemukan atau sudah diproses", nil)
		return
	}
	var salesUser uuid.UUID
	if err := tx.QueryRow(r.Context(), `SELECT user_id FROM sync_devices WHERE id=$1`, deviceID).Scan(&salesUser); err != nil {
		httpx.Fail(w, http.StatusConflict, "CONFLICT_STATE", "pemilik perangkat konflik tidak ditemukan", nil)
		return
	}
	var salesRole string
	if err := tx.QueryRow(r.Context(), `SELECT r.code FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=$1 AND ur.is_primary`, salesUser).Scan(&salesRole); err != nil || (salesRole != "SALES" && salesRole != "SALES_RETAIL") {
		httpx.Fail(w, http.StatusConflict, "CONFLICT_STATE", "pemilik transaksi bukan Sales aktif", nil)
		return
	}
	var salesBranch uuid.UUID
	if err := tx.QueryRow(r.Context(), `SELECT branch_id FROM employees WHERE user_id=$1 AND is_active`, salesUser).Scan(&salesBranch); err != nil {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "Sales pemilik konflik tidak memiliki penempatan Cabang aktif", nil)
		return
	}
	if uc.RoleCode != "CENTRAL" && (uc.BranchID == nil || salesBranch != *uc.BranchID) {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "Sales pemilik konflik berada di luar lingkup Admin", nil)
		return
	}
	salesContext := &auth.UserContext{UserID: salesUser, RoleCode: salesRole, BranchID: &salesBranch}
	if currentServer.Reason == "late_after_closing" {
		if body.Resolution != "accept_client" {
			httpx.Fail(w, http.StatusConflict, "LATE_SALE_MUST_BE_PRESERVED", "transaksi offline terlambat tidak dapat dibuang", nil)
			return
		}
		if strings.TrimSpace(body.Reason) == "" {
			httpx.Fail(w, http.StatusBadRequest, "CORRECTION_REASON_REQUIRED", "alasan verifikasi dan koreksi historis wajib diisi", nil)
			return
		}
		result, resolveErr := s.applyLateSaleCorrection(r, tx, uc, salesContext, salesBranch, sale, idempotencyKey, *outboxID, uuid.MustParse(cid), strings.TrimSpace(body.Reason))
		if resolveErr != nil {
			httpx.Fail(w, http.StatusConflict, "LATE_SALE_NOT_APPLIED", resolveErr.Error(), map[string]any{"status": "late_after_closing", "outboxId": outboxID})
			return
		}
		if err := tx.Commit(r.Context()); err != nil {
			httpx.Fail(w, 500, "RESOLVE_FAILED", err.Error(), nil)
			return
		}
		s.audit(r.Context(), uc, "sync.late_sale_corrected", "sales_transaction", fmt.Sprint(result["id"]), map[string]any{"reason": strings.TrimSpace(body.Reason), "outboxId": outboxID, "idempotencyKey": idempotencyKey, "originalTransactionAt": sale.TransactionAt})
		httpx.JSON(w, http.StatusOK, map[string]any{"status": "corrected", "syncStatus": "applied", "result": result}, nil)
		return
	}
	result, err := s.insertSaleTx(r.Context(), tx, salesContext, *salesContext.BranchID, sale, idempotencyKey)
	if err != nil {
		httpx.Fail(w, http.StatusConflict, "SALE_CONFLICT_NOT_APPLIED", err.Error(), map[string]any{"status": "conflict", "outboxId": outboxID})
		return
	}
	if _, err := tx.Exec(r.Context(), `UPDATE sync_outbox SET status='applied' WHERE id=$1`, *outboxID); err != nil {
		httpx.Fail(w, 500, "RESOLVE_FAILED", err.Error(), nil)
		return
	}
	if _, err := tx.Exec(r.Context(), `UPDATE sync_conflicts SET status='resolved_accept_client',resolved_at=now(),resolved_by=$2 WHERE id=$1`, cid, uc.UserID); err != nil {
		httpx.Fail(w, 500, "RESOLVE_FAILED", err.Error(), nil)
		return
	}
	if err := tx.Commit(r.Context()); err != nil {
		httpx.Fail(w, 500, "RESOLVE_FAILED", err.Error(), nil)
		return
	}
	s.audit(r.Context(), uc, "sync.conflict_resolved", "sync_conflict", cid, map[string]any{"resolution": body.Resolution, "canonicalResult": result})
	httpx.JSON(w, 200, map[string]any{"status": "resolved", "syncStatus": "applied", "result": result}, nil)
}

// applyLateSaleCorrection uses the canonical sale, stock movement, daily fee,
// correction and sync ledgers in one transaction. The original offline time is
// preserved; closing remains finalized and is never reopened.
func (s *Server) applyLateSaleCorrection(r *http.Request, tx pgx.Tx, admin, sales *auth.UserContext, branchID uuid.UUID, sale salePayload, idempotencyKey string, outboxID, conflictID uuid.UUID, reason string) (map[string]any, error) {
	if sale.TransactionAt == nil {
		return nil, errors.New("timestamp transaksi asli wajib tersedia untuk koreksi historis")
	}
	jakarta, err := time.LoadLocation("Asia/Jakarta")
	if err != nil {
		return nil, err
	}
	feeDate := sale.TransactionAt.In(jakarta)
	var closingExists bool
	if err := tx.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM daily_closings WHERE branch_id=$1 AND closing_date=$2::date AND status='finalized')`, branchID, feeDate.Format("2006-01-02")).Scan(&closingExists); err != nil {
		return nil, err
	}
	if !closingExists {
		return nil, errors.New("closing historis untuk tanggal transaksi tidak ditemukan")
	}
	scopes := []dailyFeeScope{{name: "BRANCH"}}
	if sales.RoleCode != "SALES_RETAIL" {
		scopes = append([]dailyFeeScope{{name: "SALES", employeeID: employeeForUserBranch(r.Context(), tx, sales.UserID, branchID)}}, scopes...)
	}
	if sales.RoleCode != "SALES_RETAIL" && scopes[0].employeeID == nil {
		return nil, errors.New("Sales aktif pada Cabang tidak ditemukan")
	}
	feesBefore := make([]dailyFeeValue, len(scopes))
	for i, scope := range scopes {
		feesBefore[i], err = calculateHistoricalDailyFee(r.Context(), tx, branchID, feeDate, scope)
		if err != nil {
			return nil, err
		}
	}
	result, err := s.insertSaleTx(r.Context(), tx, sales, branchID, sale, idempotencyKey)
	if err != nil {
		return nil, err
	}
	transactionID, err := uuid.Parse(fmt.Sprint(result["id"]))
	if err != nil {
		return nil, err
	}
	// Admin verification is the explicit gate for late records. The transaction
	// is placed in finalized history on its original business date, not today.
	if _, err := tx.Exec(r.Context(), `UPDATE sales_transactions SET status='finalized',verified_at=now(),verified_by=$2,finalized_at=transaction_at,updated_at=now() WHERE id=$1 AND status='pending_verification'`, transactionID, admin.UserID); err != nil {
		return nil, err
	}
	var beforeSnapshot []byte
	if err := tx.QueryRow(r.Context(), `SELECT jsonb_build_object('status','late_after_closing','syncOutboxId',$1::text,'payload',$2::jsonb)`, outboxID, mustJSON(sale)).Scan(&beforeSnapshot); err != nil {
		return nil, err
	}
	var afterSnapshot []byte
	if err := tx.QueryRow(r.Context(), `SELECT row_to_json(st)::jsonb FROM sales_transactions st WHERE id=$1`, transactionID).Scan(&afterSnapshot); err != nil {
		return nil, err
	}
	if err := appendCorrectionDetails(r, tx, transactionID, &afterSnapshot); err != nil {
		return nil, err
	}
	var correctionID uuid.UUID
	if err := tx.QueryRow(r.Context(), `INSERT INTO transaction_corrections(transaction_id,corrected_by,reason,before_snapshot,after_snapshot) VALUES($1,$2,$3,$4::jsonb,$5::jsonb) RETURNING id`, transactionID, admin.UserID, reason, beforeSnapshot, afterSnapshot).Scan(&correctionID); err != nil {
		return nil, err
	}
	adjustments := make([]map[string]any, 0, len(scopes))
	for i, scope := range scopes {
		feeAfter, calcErr := calculateHistoricalDailyFee(r.Context(), tx, branchID, feeDate, scope)
		if calcErr != nil {
			return nil, calcErr
		}
		var employee any
		if scope.employeeID != nil {
			employee = *scope.employeeID
		}
		if _, err := tx.Exec(r.Context(), `INSERT INTO fee_correction_adjustments(correction_id,branch_id,employee_id,fee_date,scope,policy_version_id,before_fee_idr,corrected_fee_idr,delta_idr) VALUES($1,$2,$3,$4::date,$5,$6,$7,$8,$9)`, correctionID, branchID, employee, feeDate, scope.name, feeAfter.policyID, feesBefore[i].amount, feeAfter.amount, feeAfter.amount-feesBefore[i].amount); err != nil {
			return nil, err
		}
		if _, err := tx.Exec(r.Context(), `UPDATE daily_fee_results d SET amount_idr=$1 WHERE d.branch_id=$2 AND d.employee_id IS NOT DISTINCT FROM $3::uuid AND d.fee_date=$4::date AND d.scope=$5 AND d.payout_id IS NULL AND (d.scope<>'BRANCH' OR NOT EXISTS (SELECT 1 FROM branch_fee_payouts bp WHERE bp.branch_id=d.branch_id AND bp.fee_date=d.fee_date))`, feeAfter.amount, branchID, employee, feeDate, scope.name); err != nil {
			return nil, err
		}
		adjustments = append(adjustments, map[string]any{"scope": scope.name, "beforeIdr": feesBefore[i].amount, "correctedIdr": feeAfter.amount, "deltaIdr": feeAfter.amount - feesBefore[i].amount, "policyVersionId": feeAfter.policyID})
	}
	if _, err := tx.Exec(r.Context(), `UPDATE sync_outbox SET status='applied' WHERE id=$1`, outboxID); err != nil {
		return nil, err
	}
	if _, err := tx.Exec(r.Context(), `UPDATE sync_conflicts SET status='resolved_accept_client',resolved_at=now(),resolved_by=$2 WHERE id=$1 AND status='open'`, conflictID, admin.UserID); err != nil {
		return nil, err
	}
	if _, err := tx.Exec(r.Context(), `INSERT INTO audit_logs(actor_user_id,branch_id,action,entity_type,entity_id,metadata) VALUES($1,$2,'transaction.late_corrected','sales_transaction',$3,$4::jsonb)`, admin.UserID, branchID, transactionID, mustJSON(map[string]any{"reason": reason, "originalTransactionAt": sale.TransactionAt, "syncOutboxId": outboxID, "correctionId": correctionID, "feeAdjustments": adjustments})); err != nil {
		return nil, err
	}
	result["status"] = "finalized"
	result["originalTransactionAt"] = sale.TransactionAt
	result["correctionId"] = correctionID
	result["feeAdjustments"] = adjustments
	return result, nil
}

func employeeForUserBranch(ctx context.Context, tx pgx.Tx, userID, branchID uuid.UUID) *uuid.UUID {
	var employeeID uuid.UUID
	if err := tx.QueryRow(ctx, `SELECT id FROM employees WHERE user_id=$1 AND branch_id=$2 AND is_active`, userID, branchID).Scan(&employeeID); err != nil {
		return nil
	}
	return &employeeID
}

func mustJSON(value any) []byte {
	encoded, _ := json.Marshal(value)
	return encoded
}

func (s *Server) createBackup(w http.ResponseWriter, r *http.Request) {
	path := fmt.Sprintf("/data/backups/nka_manual_%d.sql", time.Now().Unix())
	var id uuid.UUID
	err := s.pool.QueryRow(r.Context(), `
		INSERT INTO backup_records (backup_type, storage_path) VALUES ('manual',$1) RETURNING id
	`, path).Scan(&id)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "BACKUP_META_FAILED", err.Error(), nil)
		return
	}
	httpx.JSON(w, http.StatusAccepted, map[string]any{
		"id":      id,
		"path":    path,
		"message": "catat metadata; jalankan scripts/backup/nka-backup.sh pada host untuk dump aktual",
	}, nil)
}

func (s *Server) verifyBackup(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	_, err := s.pool.Exec(r.Context(), `UPDATE backup_records SET verified_at=now() WHERE id=$1`, id)
	if err != nil {
		httpx.Fail(w, http.StatusBadRequest, "VERIFY_FAILED", err.Error(), nil)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]string{"status": "verified"}, nil)
}
