package server

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"sort"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/kmsitcomputer/nka-dms/apps/api/internal/httpx"
	"github.com/xuri/excelize/v2"
)

type feeTierInput struct {
	MinCarton float64 `json:"minCarton"`
	MaxCarton float64 `json:"maxCarton"`
	RateIDR   int64   `json:"rateIdr"`
}

func sortAndValidateFeeTiers(tiers []feeTierInput) bool {
	sort.Slice(tiers, func(i, j int) bool { return tiers[i].MinCarton < tiers[j].MinCarton })
	if len(tiers) == 0 || tiers[0].MinCarton != 0 || tiers[len(tiers)-1].MaxCarton != 0 {
		return false
	}
	for i, tier := range tiers {
		if tier.MinCarton < 0 || tier.RateIDR < 0 || (i < len(tiers)-1 && (tier.MaxCarton <= tier.MinCarton || tier.MaxCarton != tiers[i+1].MinCarton)) || (i == len(tiers)-1 && tier.MaxCarton != 0) {
			return false
		}
	}
	return true
}

func validateFeeEffectiveDate(value string) bool {
	if value == "" {
		return true
	}
	_, err := time.Parse("2006-01-02", value)
	return err == nil
}

func (s *Server) feeRoutes() http.Handler {
	r := chi.NewRouter()
	r.Get("/", s.listFeePolicies)
	r.Post("/", s.createFeePolicy)
	r.Post("/{id}/versions", s.createFeePolicyVersion)
	return r
}

func (s *Server) feeCalcRoutes() http.Handler {
	r := chi.NewRouter()
	r.Post("/daily", s.calcDailyFees)
	r.Post("/finalize", s.finalizeDailyFees)
	r.Get("/summary", s.feeSummary)
	return r
}

func (s *Server) feePayoutRoutes() http.Handler {
	r := chi.NewRouter()
	r.Post("/", s.createFeePayout)
	return r
}

func (s *Server) branchFeePayoutRoutes() http.Handler {
	r := chi.NewRouter()
	r.Post("/", s.createBranchFeePayout)
	return r
}

func (s *Server) biopCategoryRoutes() http.Handler {
	r := chi.NewRouter()
	r.Get("/", s.listBiopCategories)
	r.Post("/", s.createBiopCategory)
	return r
}

func (s *Server) biopRoutes() http.Handler {
	r := chi.NewRouter()
	r.Get("/", s.listBiop)
	r.Post("/", s.createBiop)
	r.Post("/{id}/verify", s.verifyBiop)
	r.Post("/{id}/reimburse", s.reimburseBiop)
	r.Post("/{id}/sales-liability", s.recordBiopSalesLiability)
	return r
}

func (s *Server) financeRoutes() http.Handler {
	r := chi.NewRouter()
	r.Get("/accounts", s.listFinancialAccounts)
	r.Post("/accounts", s.createFinancialAccount)
	r.Post("/accounts/{id}/opening-balance", s.setOpeningBalance)
	r.Get("/movements", s.listFinancialMovements)
	r.Get("/cash-flow", s.financeCashFlow)
	r.Get("/cash-flow/export", s.exportFinanceCashFlow)
	r.Get("/summary", s.financeSummary)
	return r
}

func (s *Server) salesRemittanceRoutes() http.Handler {
	r := chi.NewRouter()
	r.Get("/", s.listSalesRemittances)
	r.Post("/", s.createSalesRemittance)
	r.Post("/{id}/verify", s.verifySalesRemittance)
	return r
}

func (s *Server) branchRemittanceRoutes() http.Handler {
	r := chi.NewRouter()
	r.Get("/", s.listBranchRemittances)
	r.Post("/", s.createBranchRemittance)
	r.Get("/preview", s.branchRemittancePreview)
	r.Post("/{id}/verify", s.verifyBranchRemittance)
	return r
}

func (s *Server) listSalesRemittances(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	query := `SELECT sr.id,sr.branch_id,b.code,b.name,u.full_name,sr.remittance_date,sr.amount_idr,sr.status,sr.verified_at
		FROM sales_remittances sr
		JOIN branches b ON b.id=sr.branch_id
		JOIN employees e ON e.id=sr.sales_employee_id
		JOIN users u ON u.id=e.user_id
		WHERE 1=1`
	args := []any{}
	if isSalesOperator(uc) {
		query += ` AND e.user_id=$1`
		args = append(args, uc.UserID)
	} else if uc.RoleCode != "CENTRAL" {
		if uc.BranchID == nil {
			httpx.Fail(w, http.StatusForbidden, "BRANCH_REQUIRED", "branch context required", nil)
			return
		}
		query += ` AND sr.branch_id=$1`
		args = append(args, *uc.BranchID)
	}
	query += ` ORDER BY sr.remittance_date DESC,sr.id DESC LIMIT 200`
	rows, err := s.pool.Query(r.Context(), query, args...)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer rows.Close()
	items := []map[string]any{}
	for rows.Next() {
		var id, branchID uuid.UUID
		var branchCode, branchName, salesName, status string
		var remittanceDate time.Time
		var amount int64
		var verifiedAt *time.Time
		if err := rows.Scan(&id, &branchID, &branchCode, &branchName, &salesName, &remittanceDate, &amount, &status, &verifiedAt); err != nil {
			httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
			return
		}
		items = append(items, map[string]any{"id": id, "branchId": branchID, "branchCode": branchCode, "branchName": branchName, "salesName": salesName, "remittanceDate": remittanceDate.Format("2006-01-02"), "amountIdr": amount, "status": status, "verifiedAt": verifiedAt})
	}
	if err := rows.Err(); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	httpx.JSON(w, http.StatusOK, items, nil)
}

func (s *Server) listBranchRemittances(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	query := `SELECT br.id,br.branch_id,b.code,b.name,br.amount_idr,br.status,br.remitted_at
		FROM branch_remittances br JOIN branches b ON b.id=br.branch_id WHERE 1=1`
	args := []any{}
	if uc.RoleCode != "CENTRAL" {
		if uc.BranchID == nil {
			httpx.Fail(w, http.StatusForbidden, "BRANCH_REQUIRED", "branch context required", nil)
			return
		}
		query += ` AND br.branch_id=$1`
		args = append(args, *uc.BranchID)
	}
	query += ` ORDER BY br.remitted_at DESC LIMIT 200`
	rows, err := s.pool.Query(r.Context(), query, args...)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer rows.Close()
	items := []map[string]any{}
	for rows.Next() {
		var id, branchID uuid.UUID
		var branchCode, branchName, status string
		var amount int64
		var remittedAt time.Time
		if err := rows.Scan(&id, &branchID, &branchCode, &branchName, &amount, &status, &remittedAt); err != nil {
			httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
			return
		}
		items = append(items, map[string]any{"id": id, "branchId": branchID, "branchCode": branchCode, "branchName": branchName, "amountIdr": amount, "status": status, "remittedAt": remittedAt})
	}
	if err := rows.Err(); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	httpx.JSON(w, http.StatusOK, items, nil)
}

func (s *Server) returnRoutes() http.Handler {
	r := chi.NewRouter()
	r.Get("/", s.listReturns)
	r.Get("/history", s.listReturns)
	r.Post("/", s.createReturn)
	r.Post("/{id}/verify", s.verifyReturn)
	r.Post("/{id}/exchange", s.exchangeReturn)
	return r
}

func (s *Server) listFeePolicies(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	query := `SELECT id, scope, name, is_active, branch_id, employee_id FROM fee_policies`
	args := []any{}
	if uc.RoleCode != "CENTRAL" {
		if uc.BranchID == nil {
			httpx.Fail(w, 403, "BRANCH_REQUIRED", "branch required", nil)
			return
		}
		query += ` WHERE branch_id=$1 OR branch_id IS NULL`
		args = append(args, *uc.BranchID)
	}
	query += ` ORDER BY name`
	rows, err := s.pool.Query(r.Context(), query, args...)
	if err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer rows.Close()
	list := []map[string]any{}
	for rows.Next() {
		var id uuid.UUID
		var scope, name string
		var active bool
		var branchID *uuid.UUID
		var employeeID *uuid.UUID
		if err := rows.Scan(&id, &scope, &name, &active, &branchID, &employeeID); err != nil {
			httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
			return
		}
		list = append(list, map[string]any{"id": id, "scope": scope, "name": name, "isActive": active, "branchId": branchID, "employeeId": employeeID})
	}
	httpx.JSON(w, http.StatusOK, list, nil)
}

func (s *Server) createFeePolicy(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if err := requireRole(uc, "CENTRAL", "BRANCH_OWNER"); err != nil {
		httpx.Fail(w, 403, "FORBIDDEN", "tidak diizinkan", nil)
		return
	}
	var body struct {
		Scope       string         `json:"scope"`
		Name        string         `json:"name"`
		BranchID    *uuid.UUID     `json:"branchId"`
		EmployeeID  *uuid.UUID     `json:"employeeId"`
		EffectiveAt string         `json:"effectiveAt"`
		Tiers       []feeTierInput `json:"tiers"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || (body.Scope != "BRANCH" && body.Scope != "SALES") || body.Name == "" || len(body.Tiers) == 0 {
		httpx.Fail(w, 400, "BAD_REQUEST", "scope, name dan tiers wajib", nil)
		return
	}
	if !sortAndValidateFeeTiers(body.Tiers) {
		httpx.Fail(w, 400, "BAD_REQUEST", "fee tiers must start at zero, be contiguous and end with an open tier", nil)
		return
	}
	if !validateFeeEffectiveDate(body.EffectiveAt) {
		httpx.Fail(w, 400, "BAD_REQUEST", "effectiveAt must be a local calendar date", nil)
		return
	}
	if uc.RoleCode != "CENTRAL" && uc.RoleCode != "BRANCH_OWNER" {
		httpx.Fail(w, 403, "FORBIDDEN", "Central or Branch Owner required", nil)
		return
	}
	if uc.RoleCode == "BRANCH_OWNER" {
		if uc.BranchID == nil {
			httpx.Fail(w, 403, "BRANCH_REQUIRED", "branch required", nil)
			return
		}
		body.BranchID = uc.BranchID
		if body.EmployeeID != nil {
			httpx.Fail(w, 403, "FORBIDDEN", "hanya Pusat dapat menetapkan fee individual Sales", nil)
			return
		}
	}
	if body.EmployeeID != nil {
		if uc.RoleCode != "CENTRAL" || body.Scope != "SALES" {
			httpx.Fail(w, 403, "FORBIDDEN", "fee Sales individual hanya dapat ditetapkan Pusat", nil)
			return
		}
		var employeeBranch uuid.UUID
		if err := s.pool.QueryRow(r.Context(), `SELECT e.branch_id FROM employees e WHERE e.id=$1 AND e.is_active AND EXISTS (SELECT 1 FROM user_roles ur JOIN roles ro ON ro.id=ur.role_id WHERE ur.user_id=e.user_id AND ro.code='SALES')`, *body.EmployeeID).Scan(&employeeBranch); err != nil {
			httpx.Fail(w, 400, "INVALID_EMPLOYEE", "Sales aktif tidak ditemukan", nil)
			return
		}
		if body.BranchID != nil && *body.BranchID != employeeBranch {
			httpx.Fail(w, 400, "BRANCH_MISMATCH", "Sales harus menggunakan cabang aktifnya", nil)
			return
		}
		body.BranchID = &employeeBranch
	}
	tx, err := s.pool.Begin(r.Context())
	if err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	var pid, vid uuid.UUID
	if err = tx.QueryRow(r.Context(), `INSERT INTO fee_policies(scope,name,branch_id,employee_id) VALUES($1,$2,$3,$4) RETURNING id`, body.Scope, strings.TrimSpace(body.Name), body.BranchID, body.EmployeeID).Scan(&pid); err != nil {
		httpx.Fail(w, 409, "POLICY_CREATE_FAILED", err.Error(), nil)
		return
	}
	if err = tx.QueryRow(r.Context(), `INSERT INTO fee_policy_versions(policy_id,effective_at) VALUES($1,CASE WHEN NULLIF($2,'') IS NULL THEN date_trunc('day',now() AT TIME ZONE 'Asia/Jakarta') AT TIME ZONE 'Asia/Jakarta' ELSE ($2::date)::timestamp AT TIME ZONE 'Asia/Jakarta' END) RETURNING id`, pid, body.EffectiveAt).Scan(&vid); err != nil {
		httpx.Fail(w, 500, "POLICY_CREATE_FAILED", err.Error(), nil)
		return
	}
	for _, t := range body.Tiers {
		var max any
		if t.MaxCarton > 0 {
			max = t.MaxCarton
		}
		if _, err = tx.Exec(r.Context(), `INSERT INTO fee_tiers(version_id,min_carton_equivalent,max_carton_equivalent,rate_idr) VALUES($1,$2,$3,$4)`, vid, t.MinCarton, max, t.RateIDR); err != nil {
			httpx.Fail(w, 400, "POLICY_CREATE_FAILED", err.Error(), nil)
			return
		}
	}
	if err = tx.Commit(r.Context()); err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	httpx.JSON(w, 201, map[string]any{"id": pid}, nil)
}

func (s *Server) createFeePolicyVersion(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if uc.RoleCode != "CENTRAL" && uc.RoleCode != "BRANCH_OWNER" {
		httpx.Fail(w, 403, "FORBIDDEN", "Central or Branch Owner required", nil)
		return
	}
	var body struct {
		EffectiveAt string         `json:"effectiveAt"`
		Tiers       []feeTierInput `json:"tiers"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || len(body.Tiers) == 0 {
		httpx.Fail(w, 400, "BAD_REQUEST", "tiers wajib", nil)
		return
	}
	if !sortAndValidateFeeTiers(body.Tiers) {
		httpx.Fail(w, 400, "BAD_REQUEST", "fee tiers must start at zero, be contiguous and end with an open tier", nil)
		return
	}
	if !validateFeeEffectiveDate(body.EffectiveAt) {
		httpx.Fail(w, 400, "BAD_REQUEST", "effectiveAt must be a local calendar date", nil)
		return
	}
	tx, err := s.pool.Begin(r.Context())
	if err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	policyID, parseErr := uuid.Parse(chi.URLParam(r, "id"))
	if parseErr != nil {
		httpx.Fail(w, 400, "BAD_REQUEST", "policy id invalid", nil)
		return
	}
	var branchID, employeeID *uuid.UUID
	if err = tx.QueryRow(r.Context(), `SELECT branch_id,employee_id FROM fee_policies WHERE id=$1 AND is_active FOR UPDATE`, policyID).Scan(&branchID, &employeeID); err != nil {
		httpx.Fail(w, 404, "NOT_FOUND", "fee policy not found", nil)
		return
	}
	if employeeID != nil && uc.RoleCode != "CENTRAL" {
		httpx.Fail(w, 403, "FORBIDDEN", "kebijakan Sales individual hanya dapat dikelola Pusat", nil)
		return
	}
	if uc.RoleCode != "CENTRAL" && (uc.BranchID == nil || branchID == nil || *branchID != *uc.BranchID) {
		httpx.Fail(w, 403, "FORBIDDEN", "fee policy outside branch", nil)
		return
	}
	var versionID uuid.UUID
	if err = tx.QueryRow(r.Context(), `INSERT INTO fee_policy_versions(policy_id,effective_at) VALUES($1,CASE WHEN NULLIF($2,'') IS NULL THEN date_trunc('day',now() AT TIME ZONE 'Asia/Jakarta') AT TIME ZONE 'Asia/Jakarta' ELSE ($2::date)::timestamp AT TIME ZONE 'Asia/Jakarta' END) RETURNING id`, policyID, body.EffectiveAt).Scan(&versionID); err != nil {
		httpx.Fail(w, 400, "VERSION_CREATE_FAILED", err.Error(), nil)
		return
	}
	for _, tier := range body.Tiers {
		var max any
		if tier.MaxCarton > 0 {
			max = tier.MaxCarton
		}
		if _, err = tx.Exec(r.Context(), `INSERT INTO fee_tiers(version_id,min_carton_equivalent,max_carton_equivalent,rate_idr) VALUES($1,$2,$3,$4)`, versionID, tier.MinCarton, max, tier.RateIDR); err != nil {
			httpx.Fail(w, 400, "VERSION_CREATE_FAILED", err.Error(), nil)
			return
		}
	}
	if err = tx.Commit(r.Context()); err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	httpx.JSON(w, 201, map[string]any{"versionId": versionID}, nil)
}

func (s *Server) calcDailyFees(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if err := requireRole(uc, "CENTRAL", "BRANCH_OWNER", "BRANCH_ADMIN"); err != nil {
		httpx.Fail(w, 403, "FORBIDDEN", "fee calculation requires finance admin", nil)
		return
	}
	var body struct {
		Date     string    `json:"date"`
		BranchID uuid.UUID `json:"branchId"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		httpx.Fail(w, 400, "BAD_REQUEST", "invalid json", nil)
		return
	}
	bid := body.BranchID
	if uc.RoleCode != "CENTRAL" {
		if uc.BranchID == nil {
			httpx.Fail(w, 403, "FORBIDDEN", "branch required", nil)
			return
		}
		bid = *uc.BranchID
	} else if bid == uuid.Nil {
		httpx.Fail(w, 400, "BAD_REQUEST", "branchId wajib", nil)
		return
	}
	feeDate := time.Now().Format("2006-01-02")
	if body.Date != "" {
		feeDate = body.Date
	}
	parsedDate, err := time.Parse("2006-01-02", feeDate)
	if err != nil {
		httpx.Fail(w, 400, "BAD_REQUEST", "invalid fee date", nil)
		return
	}
	tx, err := s.pool.Begin(r.Context())
	if err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	employees, err := tx.Query(r.Context(), `SELECT DISTINCT sales_employee_id FROM sales_transactions WHERE branch_id=$1 AND status='finalized' AND sales_source <> 'retail' AND (transaction_at AT TIME ZONE 'Asia/Jakarta')::date=$2::date ORDER BY sales_employee_id`, bid, feeDate)
	if err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	employeeIDs := []uuid.UUID{}
	for employees.Next() {
		var employeeID uuid.UUID
		if err := employees.Scan(&employeeID); err != nil {
			employees.Close()
			httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
			return
		}
		employeeIDs = append(employeeIDs, employeeID)
	}
	if err := employees.Err(); err != nil {
		employees.Close()
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	employees.Close()
	results := []map[string]any{}
	for _, employeeID := range employeeIDs {
		scope := dailyFeeScope{name: "SALES", employeeID: &employeeID}
		value, calcErr := calculateHistoricalDailyFee(r.Context(), tx, bid, parsedDate, scope)
		if calcErr != nil {
			httpx.Fail(w, 500, "FEE_CALC_FAILED", calcErr.Error(), nil)
			return
		}
		tag, execErr := tx.Exec(r.Context(), `INSERT INTO daily_fee_results(branch_id,employee_id,fee_date,scope,amount_idr,finalized) VALUES($1,$2,$3::date,'SALES',$4,false) ON CONFLICT (branch_id,employee_id,fee_date,scope) WHERE employee_id IS NOT NULL DO UPDATE SET amount_idr=EXCLUDED.amount_idr WHERE daily_fee_results.finalized=false AND daily_fee_results.payout_id IS NULL`, bid, employeeID, feeDate, value.amount)
		if execErr != nil {
			httpx.Fail(w, 500, "FEE_CALC_FAILED", execErr.Error(), nil)
			return
		}
		if tag.RowsAffected() == 0 {
			httpx.Fail(w, 409, "FEE_FINALIZED", "fee harian sudah final atau dibayar", nil)
			return
		}
		results = append(results, map[string]any{"employeeId": employeeID, "scope": "SALES", "feeIdr": value.amount, "policyVersionId": value.policyID})
	}
	branchValue, err := calculateHistoricalDailyFee(r.Context(), tx, bid, parsedDate, dailyFeeScope{name: "BRANCH"})
	if err != nil {
		httpx.Fail(w, 500, "FEE_CALC_FAILED", err.Error(), nil)
		return
	}
	tag, err := tx.Exec(r.Context(), `INSERT INTO daily_fee_results(branch_id,employee_id,fee_date,scope,amount_idr,finalized) VALUES($1,NULL,$2::date,'BRANCH',$3,false) ON CONFLICT (branch_id,fee_date,scope) WHERE employee_id IS NULL DO UPDATE SET amount_idr=EXCLUDED.amount_idr WHERE daily_fee_results.finalized=false AND daily_fee_results.payout_id IS NULL`, bid, feeDate, branchValue.amount)
	if err != nil {
		httpx.Fail(w, 500, "FEE_CALC_FAILED", err.Error(), nil)
		return
	}
	if tag.RowsAffected() == 0 {
		httpx.Fail(w, 409, "FEE_FINALIZED", "fee harian sudah final atau dibayar", nil)
		return
	}
	results = append(results, map[string]any{"scope": "BRANCH", "feeIdr": branchValue.amount, "policyVersionId": branchValue.policyID})
	if err = tx.Commit(r.Context()); err != nil {
		httpx.Fail(w, 500, "FEE_CALC_FAILED", err.Error(), nil)
		return
	}
	httpx.JSON(w, 200, results, nil)
}

func (s *Server) finalizeDailyFees(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if err := requireRole(uc, "CENTRAL", "BRANCH_OWNER", "BRANCH_ADMIN"); err != nil {
		httpx.Fail(w, 403, "FORBIDDEN", "fee finalization requires finance admin", nil)
		return
	}
	var body struct {
		Date     string    `json:"date"`
		BranchID uuid.UUID `json:"branchId"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		httpx.Fail(w, 400, "BAD_REQUEST", "invalid json", nil)
		return
	}
	branchID := body.BranchID
	if uc.RoleCode != "CENTRAL" {
		if uc.BranchID == nil {
			httpx.Fail(w, 403, "BRANCH_REQUIRED", "branch required", nil)
			return
		}
		branchID = *uc.BranchID
	} else if branchID == uuid.Nil {
		httpx.Fail(w, 400, "BAD_REQUEST", "branchId wajib", nil)
		return
	}
	feeDate := time.Now().Format("2006-01-02")
	if body.Date != "" {
		feeDate = body.Date
	}
	if _, err := time.Parse("2006-01-02", feeDate); err != nil {
		httpx.Fail(w, 400, "BAD_REQUEST", "invalid fee date", nil)
		return
	}
	tx, err := s.pool.Begin(r.Context())
	if err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	var closingStatus string
	if err = tx.QueryRow(r.Context(), `SELECT status FROM daily_closings WHERE branch_id=$1 AND closing_date=$2::date FOR UPDATE`, branchID, feeDate).Scan(&closingStatus); err != nil || closingStatus != "finalized" {
		httpx.Fail(w, 409, "CLOSING_REQUIRED", "closing tanggal tersebut harus final sebelum fee", nil)
		return
	}
	tag, err := tx.Exec(r.Context(), `UPDATE daily_fee_results SET finalized=true WHERE branch_id=$1 AND fee_date=$2::date AND finalized=false`, branchID, feeDate)
	if err != nil {
		httpx.Fail(w, 500, "FEE_FINALIZE_FAILED", err.Error(), nil)
		return
	}
	if err = tx.Commit(r.Context()); err != nil {
		httpx.Fail(w, 500, "FEE_FINALIZE_FAILED", err.Error(), nil)
		return
	}
	s.audit(r.Context(), uc, "daily_fee.finalized", "daily_fee", nil, map[string]any{"branchId": branchID, "feeDate": feeDate, "resultCount": tag.RowsAffected()})
	httpx.JSON(w, 200, map[string]any{"status": "finalized", "resultCount": tag.RowsAffected()}, nil)
}

func (s *Server) feeSummary(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	period := r.URL.Query().Get("period")
	if period != "" && period != "week" && period != "month" && period != "year" {
		httpx.Fail(w, 400, "BAD_REQUEST", "period must be week, month or year", nil)
		return
	}
	q := `SELECT d.branch_id,d.employee_id,d.fee_date,d.scope,d.amount_idr,d.finalized,
		COALESCE((SELECT SUM(a.delta_idr) FROM fee_correction_adjustments a WHERE a.branch_id=d.branch_id AND a.fee_date=d.fee_date AND a.scope=d.scope AND a.employee_id IS NOT DISTINCT FROM d.employee_id),0)
		FROM daily_fee_results d WHERE 1=1`
	args := []any{}
	if uc.RoleCode == "SALES" || uc.RoleCode == "SALES_RETAIL" {
		q += ` AND d.scope='SALES' AND d.employee_id=(SELECT id FROM employees WHERE user_id=$1) AND EXISTS (SELECT 1 FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=$1 AND r.code='SALES')`
		args = append(args, uc.UserID)
	} else if uc.RoleCode != "CENTRAL" {
		if uc.BranchID == nil {
			httpx.Fail(w, 403, "FORBIDDEN", "branch required", nil)
			return
		}
		q += ` AND d.branch_id=$1`
		args = append(args, *uc.BranchID)
	}
	for _, filter := range []struct{ name, op string }{{"fromDate", ">="}, {"toDate", "<="}} {
		if value := r.URL.Query().Get(filter.name); value != "" {
			if _, err := time.Parse("2006-01-02", value); err != nil {
				httpx.Fail(w, 400, "BAD_REQUEST", filter.name+" must be YYYY-MM-DD", nil)
				return
			}
			args = append(args, value)
			q += fmt.Sprintf(` AND d.fee_date %s $%d::date`, filter.op, len(args))
		}
	}
	tx, err := s.pool.Begin(r.Context())
	if err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	orderLimit := ` ORDER BY d.fee_date DESC,d.scope`
	if period == "" {
		orderLimit += ` LIMIT 100`
	}
	rows, err := tx.Query(r.Context(), q+orderLimit, args...)
	if err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	type feeSummaryRow struct {
		branchID   uuid.UUID
		employeeID *uuid.UUID
		date       time.Time
		scope      string
		amount     int64
		finalized  bool
		adjustment int64
	}
	entries := []feeSummaryRow{}
	for rows.Next() {
		var entry feeSummaryRow
		if err := rows.Scan(&entry.branchID, &entry.employeeID, &entry.date, &entry.scope, &entry.amount, &entry.finalized, &entry.adjustment); err != nil {
			rows.Close()
			httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
			return
		}
		entries = append(entries, entry)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	rows.Close()
	out := []map[string]any{}
	for _, entry := range entries {
		feeValue, calcErr := calculateHistoricalDailyFee(r.Context(), tx, entry.branchID, entry.date, dailyFeeScope{name: entry.scope, employeeID: entry.employeeID})
		if calcErr != nil {
			httpx.Fail(w, 500, "FEE_SUMMARY_FAILED", calcErr.Error(), nil)
			return
		}
		var paid int64
		if entry.scope == "SALES" && entry.employeeID != nil {
			calcErr = tx.QueryRow(r.Context(), `SELECT COALESCE(SUM(amount_idr),0) FROM fee_payouts WHERE employee_id=$1 AND fee_date=$2::date AND scope='SALES'`, *entry.employeeID, entry.date).Scan(&paid)
		} else {
			calcErr = tx.QueryRow(r.Context(), `SELECT COALESCE(SUM(amount_idr),0) FROM branch_fee_payouts WHERE branch_id=$1 AND fee_date=$2::date`, entry.branchID, entry.date).Scan(&paid)
		}
		if calcErr != nil {
			httpx.Fail(w, 500, "FEE_SUMMARY_FAILED", calcErr.Error(), nil)
			return
		}
		outstanding := feeValue.amount - paid
		out = append(out, map[string]any{"employeeId": entry.employeeID, "branchId": entry.branchID, "feeDate": entry.date, "scope": entry.scope, "amountIdr": feeValue.amount, "persistedAmountIdr": entry.amount, "paidIdr": paid, "outstandingIdr": max(0, outstanding), "overpaidIdr": max(0, -outstanding), "correctionAdjustmentIdr": entry.adjustment, "finalized": entry.finalized})
	}
	if period != "" {
		type bucket struct {
			branch                                          uuid.UUID
			employee                                        *uuid.UUID
			scope, start                                    string
			amount, paid, outstanding, overpaid, adjustment int64
			count                                           int
		}
		buckets := map[string]*bucket{}
		for _, item := range out {
			feeDate := item["feeDate"].(time.Time)
			periodStart := feeDate
			switch period {
			case "week":
				periodStart = time.Date(feeDate.Year(), feeDate.Month(), feeDate.Day()-((int(feeDate.Weekday())+6)%7), 0, 0, 0, 0, feeDate.Location())
			case "month":
				periodStart = time.Date(feeDate.Year(), feeDate.Month(), 1, 0, 0, 0, 0, feeDate.Location())
			case "year":
				periodStart = time.Date(feeDate.Year(), time.January, 1, 0, 0, 0, 0, feeDate.Location())
			}
			branch := item["branchId"].(uuid.UUID)
			employee := item["employeeId"].(*uuid.UUID)
			scope := item["scope"].(string)
			start := periodStart.Format("2006-01-02")
			key := branch.String() + "/" + scope + "/" + start
			if employee != nil {
				key += "/" + employee.String()
			}
			b := buckets[key]
			if b == nil {
				b = &bucket{branch: branch, employee: employee, scope: scope, start: start}
				buckets[key] = b
			}
			b.amount += item["amountIdr"].(int64)
			b.paid += item["paidIdr"].(int64)
			b.outstanding += item["outstandingIdr"].(int64)
			b.overpaid += item["overpaidIdr"].(int64)
			b.adjustment += item["correctionAdjustmentIdr"].(int64)
			b.count++
		}
		out = make([]map[string]any, 0, len(buckets))
		for _, b := range buckets {
			out = append(out, map[string]any{"period": period, "periodStart": b.start, "branchId": b.branch, "employeeId": b.employee, "scope": b.scope, "dayCount": b.count, "amountIdr": b.amount, "paidIdr": b.paid, "outstandingIdr": b.outstanding, "overpaidIdr": b.overpaid, "correctionAdjustmentIdr": b.adjustment})
		}
		sort.Slice(out, func(i, j int) bool { return out[i]["periodStart"].(string) < out[j]["periodStart"].(string) })
	}
	httpx.JSON(w, 200, out, nil)
}

func (s *Server) createFeePayout(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if err := requireRole(uc, "CENTRAL", "BRANCH_OWNER", "BRANCH_ADMIN"); err != nil {
		httpx.Fail(w, 403, "FORBIDDEN", "fee payout requires finance admin", nil)
		return
	}
	idem := r.Header.Get("Idempotency-Key")
	if idem == "" {
		httpx.Fail(w, 400, "IDEMPOTENCY_REQUIRED", "Idempotency-Key wajib", nil)
		return
	}
	var body struct {
		EmployeeID uuid.UUID `json:"employeeId"`
		AmountIDR  int64     `json:"amountIdr"`
		FeeDate    string    `json:"feeDate"`
		FromDate   string    `json:"fromDate"`
		ToDate     string    `json:"toDate"`
		AccountID  uuid.UUID `json:"accountId"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.EmployeeID == uuid.Nil || body.AmountIDR <= 0 || body.AccountID == uuid.Nil || (body.FeeDate == "" && (body.FromDate == "" || body.ToDate == "")) || (body.FeeDate != "" && (body.FromDate != "" || body.ToDate != "")) {
		httpx.Fail(w, 400, "BAD_REQUEST", "employeeId, amountIdr, accountId and feeDate or fromDate/toDate wajib", nil)
		return
	}
	fromDate, toDate := body.FeeDate, body.FeeDate
	if fromDate == "" {
		fromDate, toDate = body.FromDate, body.ToDate
	}
	from, dateErr := time.Parse("2006-01-02", fromDate)
	to, toErr := time.Parse("2006-01-02", toDate)
	if dateErr != nil || toErr != nil || from.After(to) {
		httpx.Fail(w, 400, "BAD_REQUEST", "invalid fee date range", nil)
		return
	}
	tx, err := s.pool.Begin(r.Context())
	if err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	var branch uuid.UUID
	if err = tx.QueryRow(r.Context(), `SELECT branch_id FROM employees WHERE id=$1`, body.EmployeeID).Scan(&branch); err != nil {
		httpx.Fail(w, 404, "NOT_FOUND", "employee tidak ditemukan", nil)
		return
	}
	if uc.RoleCode != "CENTRAL" && (uc.BranchID == nil || *uc.BranchID != branch) {
		httpx.Fail(w, 403, "FORBIDDEN", "employee di luar cabang", nil)
		return
	}
	var accountBranch *uuid.UUID
	if err = tx.QueryRow(r.Context(), `SELECT branch_id FROM financial_accounts WHERE id=$1 AND is_active FOR UPDATE`, body.AccountID).Scan(&accountBranch); err != nil || accountBranch == nil || *accountBranch != branch {
		httpx.Fail(w, 409, "ACCOUNT_SCOPE", "fee Sales dibayar dari rekening aktif cabang Sales", nil)
		return
	}
	rows, err := tx.Query(r.Context(), `SELECT id,fee_date,finalized FROM daily_fee_results WHERE employee_id=$1 AND branch_id=$2 AND fee_date BETWEEN $3::date AND $4::date AND scope='SALES' ORDER BY fee_date FOR UPDATE`, body.EmployeeID, branch, fromDate, toDate)
	if err != nil {
		httpx.Fail(w, 500, "FEE_CALC_FAILED", err.Error(), nil)
		return
	}
	type salesFeeDay struct {
		id        uuid.UUID
		date      time.Time
		available int64
	}
	days := []salesFeeDay{}
	for rows.Next() {
		var day salesFeeDay
		var finalized bool
		if err = rows.Scan(&day.id, &day.date, &finalized); err != nil {
			rows.Close()
			httpx.Fail(w, 500, "FEE_CALC_FAILED", err.Error(), nil)
			return
		}
		if !finalized {
			rows.Close()
			httpx.Fail(w, 409, "FEE_NOT_PAYABLE", "semua fee harian dalam periode harus final", nil)
			return
		}
		days = append(days, day)
	}
	if err = rows.Err(); err != nil {
		rows.Close()
		httpx.Fail(w, 500, "FEE_CALC_FAILED", err.Error(), nil)
		return
	}
	rows.Close()
	for i := range days {
		feeValue, calcErr := calculateHistoricalDailyFee(r.Context(), tx, branch, days[i].date, dailyFeeScope{name: "SALES", employeeID: &body.EmployeeID})
		if calcErr != nil {
			httpx.Fail(w, 500, "FEE_CALC_FAILED", calcErr.Error(), nil)
			return
		}
		var paid int64
		if calcErr = tx.QueryRow(r.Context(), `SELECT COALESCE(SUM(amount_idr),0) FROM fee_payouts WHERE employee_id=$1 AND fee_date=$2::date AND scope='SALES'`, body.EmployeeID, days[i].date).Scan(&paid); calcErr != nil {
			httpx.Fail(w, 500, "FEE_CALC_FAILED", calcErr.Error(), nil)
			return
		}
		days[i].available = max(0, feeValue.amount-paid)
	}
	totalAvailable := int64(0)
	for _, day := range days {
		totalAvailable += day.available
	}
	if totalAvailable <= 0 || body.AmountIDR != totalAvailable {
		httpx.Fail(w, 409, "FEE_NOT_PAYABLE", "pembayaran harus sama dengan seluruh outstanding fee Sales dalam periode", map[string]int64{"availableIdr": totalAvailable})
		return
	}
	payoutIDs := []uuid.UUID{}
	for _, day := range days {
		if day.available == 0 {
			continue
		}
		dayKey := idem + ":" + day.date.Format("2006-01-02")
		var id uuid.UUID
		if err = tx.QueryRow(r.Context(), `INSERT INTO fee_payouts(employee_id,amount_idr,paid_by,idempotency_key,financial_account_id,fee_date,scope) VALUES($1,$2,$3,$4,$5,$6::date,'SALES') RETURNING id`, body.EmployeeID, day.available, uc.UserID, dayKey, body.AccountID, day.date).Scan(&id); err != nil {
			httpx.Fail(w, 409, "PAYOUT_FAILED", err.Error(), nil)
			return
		}
		if _, err = tx.Exec(r.Context(), `UPDATE daily_fee_results SET payout_id=$2,amount_idr=0 WHERE id=$1`, day.id, id); err != nil {
			httpx.Fail(w, 500, "PAYOUT_FAILED", err.Error(), nil)
			return
		}
		if _, err = tx.Exec(r.Context(), `INSERT INTO financial_movements(account_id,amount_idr,movement_type,reference_type,reference_id,created_by,idempotency_key) VALUES($1,$2,'fee_sales_payout','fee_payout',$3,$4,$5)`, body.AccountID, -day.available, id, uc.UserID, "movement:"+dayKey); err != nil {
			httpx.Fail(w, 500, "PAYOUT_FAILED", err.Error(), nil)
			return
		}
		payoutIDs = append(payoutIDs, id)
	}
	if err = tx.Commit(r.Context()); err != nil {
		httpx.Fail(w, 500, "PAYOUT_FAILED", err.Error(), nil)
		return
	}
	httpx.JSON(w, 201, map[string]any{"ids": payoutIDs, "amountIdr": totalAvailable, "fromDate": fromDate, "toDate": toDate}, nil)
}

func (s *Server) createBranchFeePayout(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if err := requireRole(uc, "CENTRAL"); err != nil {
		httpx.Fail(w, 403, "FORBIDDEN", "fee Cabang dibayar Pusat", nil)
		return
	}
	idem := r.Header.Get("Idempotency-Key")
	var body struct {
		BranchID  uuid.UUID `json:"branchId"`
		FeeDate   string    `json:"feeDate"`
		Amount    int64     `json:"amountIdr"`
		AccountID uuid.UUID `json:"accountId"`
	}
	if idem == "" || json.NewDecoder(r.Body).Decode(&body) != nil || body.BranchID == uuid.Nil || body.FeeDate == "" || body.Amount <= 0 || body.AccountID == uuid.Nil {
		httpx.Fail(w, 400, "BAD_REQUEST", "branchId, feeDate, positive amountIdr, accountId and Idempotency-Key required", nil)
		return
	}
	if _, err := time.Parse("2006-01-02", body.FeeDate); err != nil {
		httpx.Fail(w, 400, "BAD_REQUEST", "invalid feeDate", nil)
		return
	}
	tx, err := s.pool.Begin(r.Context())
	if err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	var accountBranch *uuid.UUID
	if err = tx.QueryRow(r.Context(), `SELECT branch_id FROM financial_accounts WHERE id=$1 AND is_active FOR UPDATE`, body.AccountID).Scan(&accountBranch); err != nil {
		httpx.Fail(w, 404, "ACCOUNT_NOT_FOUND", "rekening Pusat tidak ditemukan", nil)
		return
	}
	if accountBranch != nil {
		var code string
		if err = tx.QueryRow(r.Context(), `SELECT code FROM branches WHERE id=$1`, *accountBranch).Scan(&code); err != nil || code != "PST" {
			httpx.Fail(w, 409, "ACCOUNT_SCOPE", "fee Cabang harus dibayar dari rekening Pusat", nil)
			return
		}
	}
	var resultID uuid.UUID
	var finalized bool
	if err = tx.QueryRow(r.Context(), `SELECT id,finalized FROM daily_fee_results WHERE branch_id=$1 AND employee_id IS NULL AND fee_date=$2::date AND scope='BRANCH' FOR UPDATE`, body.BranchID, body.FeeDate).Scan(&resultID, &finalized); err != nil || !finalized {
		httpx.Fail(w, 409, "FEE_NOT_PAYABLE", "fee Cabang harus final", nil)
		return
	}
	feeDate, _ := time.Parse("2006-01-02", body.FeeDate)
	feeValue, err := calculateHistoricalDailyFee(r.Context(), tx, body.BranchID, feeDate, dailyFeeScope{name: "BRANCH"})
	if err != nil {
		httpx.Fail(w, 500, "FEE_CALC_FAILED", err.Error(), nil)
		return
	}
	var paid int64
	if err = tx.QueryRow(r.Context(), `SELECT COALESCE(SUM(amount_idr),0) FROM branch_fee_payouts WHERE branch_id=$1 AND fee_date=$2::date`, body.BranchID, body.FeeDate).Scan(&paid); err != nil {
		httpx.Fail(w, 500, "FEE_CALC_FAILED", err.Error(), nil)
		return
	}
	available := feeValue.amount - paid
	if available <= 0 || body.Amount != available {
		httpx.Fail(w, 409, "FEE_NOT_PAYABLE", "pembayaran harus sama dengan seluruh fee Cabang belum dibayar setelah penyesuaian historis", map[string]int64{"availableIdr": max(0, available)})
		return
	}
	var payoutID uuid.UUID
	if err = tx.QueryRow(r.Context(), `INSERT INTO branch_fee_payouts(branch_id,fee_date,amount_idr,paid_by,idempotency_key,financial_account_id) VALUES($1,$2::date,$3,$4,$5,$6) RETURNING id`, body.BranchID, body.FeeDate, body.Amount, uc.UserID, idem, body.AccountID).Scan(&payoutID); err != nil {
		httpx.Fail(w, 409, "PAYOUT_FAILED", "pembayaran fee Cabang sudah ada atau idempotency key digunakan", nil)
		return
	}
	if _, err = tx.Exec(r.Context(), `UPDATE daily_fee_results SET amount_idr=0 WHERE id=$1`, resultID); err != nil {
		httpx.Fail(w, 500, "PAYOUT_FAILED", err.Error(), nil)
		return
	}
	if _, err = tx.Exec(r.Context(), `INSERT INTO financial_movements(account_id,amount_idr,movement_type,reference_type,reference_id,created_by,idempotency_key) VALUES($1,$2,'fee_branch_payout','branch_fee_payout',$3,$4,$5)`, body.AccountID, -body.Amount, payoutID, uc.UserID, "movement:"+idem); err != nil {
		httpx.Fail(w, 500, "PAYOUT_FAILED", err.Error(), nil)
		return
	}
	if err = tx.Commit(r.Context()); err != nil {
		httpx.Fail(w, 500, "PAYOUT_FAILED", err.Error(), nil)
		return
	}
	s.audit(r.Context(), uc, "branch_fee.paid", "branch_fee_payout", payoutID, map[string]any{"branchId": body.BranchID, "feeDate": body.FeeDate, "amountIdr": body.Amount})
	httpx.JSON(w, 201, map[string]any{"id": payoutID}, nil)
}

func (s *Server) listBiopCategories(w http.ResponseWriter, r *http.Request) {
	rows, err := s.pool.Query(r.Context(), `SELECT id,code,name FROM expense_categories WHERE is_active`)
	if err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer rows.Close()
	list := []map[string]any{}
	for rows.Next() {
		var id uuid.UUID
		var code, name string
		if err := rows.Scan(&id, &code, &name); err != nil {
			httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
			return
		}
		list = append(list, map[string]any{"id": id, "code": code, "name": name})
	}
	if err := rows.Err(); err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	httpx.JSON(w, http.StatusOK, list, nil)
}

func (s *Server) createBiopCategory(w http.ResponseWriter, r *http.Request) {
	if err := requireRole(s.user(r), "CENTRAL"); err != nil {
		httpx.Fail(w, 403, "FORBIDDEN", "Pusat only", nil)
		return
	}
	var body struct {
		Code string `json:"code"`
		Name string `json:"name"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.Code == "" || body.Name == "" {
		httpx.Fail(w, 400, "BAD_REQUEST", "code dan name wajib", nil)
		return
	}
	var id uuid.UUID
	if err := s.pool.QueryRow(r.Context(), `INSERT INTO expense_categories(code,name) VALUES($1,$2) RETURNING id`, body.Code, body.Name).Scan(&id); err != nil {
		httpx.Fail(w, 409, "CREATE_FAILED", err.Error(), nil)
		return
	}
	httpx.JSON(w, 201, map[string]any{"id": id}, nil)
}

func (s *Server) listBiop(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	q := `SELECT e.id,e.branch_id,b.code,b.name,c.id,c.code,c.name,COALESCE(e.description,''),e.photo_file_id,e.amount_idr,e.status,e.expense_date,
		EXISTS(SELECT 1 FROM biop_reimbursements br WHERE br.expense_id=e.id),
		EXISTS(SELECT 1 FROM biop_sales_liabilities bl WHERE bl.expense_id=e.id),
		COALESCE((SELECT bl.amount_idr FROM biop_sales_liabilities bl WHERE bl.expense_id=e.id),0),
		EXISTS(SELECT 1 FROM user_roles ur JOIN roles ro ON ro.id=ur.role_id WHERE ur.user_id=e.recorded_by AND ro.code='SALES')
		FROM biop_expenses e JOIN branches b ON b.id=e.branch_id JOIN expense_categories c ON c.id=e.category_id WHERE 1=1`
	args := []any{}
	if uc.RoleCode != "CENTRAL" {
		if uc.BranchID == nil {
			httpx.Fail(w, 403, "FORBIDDEN", "branch required", nil)
			return
		}
		q += ` AND e.branch_id=$1`
		args = append(args, *uc.BranchID)
	}
	rows, err := s.pool.Query(r.Context(), q+` ORDER BY e.expense_date DESC,e.created_at DESC LIMIT 100`, args...)
	if err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer rows.Close()
	out := []map[string]any{}
	for rows.Next() {
		var id, branchID, categoryID uuid.UUID
		var branchCode, branchName, categoryCode, categoryName, description string
		var photoFileID *uuid.UUID
		var amount int64
		var status string
		var date time.Time
		var reimbursed, salesLiability, recordedBySales bool
		var liabilityAmount int64
		if err := rows.Scan(&id, &branchID, &branchCode, &branchName, &categoryID, &categoryCode, &categoryName, &description, &photoFileID, &amount, &status, &date, &reimbursed, &salesLiability, &liabilityAmount, &recordedBySales); err != nil {
			httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
			return
		}
		disposition := "unsettled"
		if reimbursed {
			disposition = "reimbursed"
		} else if salesLiability {
			disposition = "sales_liability"
		}
		out = append(out, map[string]any{
			"id": id, "branchId": branchID, "branchCode": branchCode, "branchName": branchName,
			"categoryId": categoryID, "categoryCode": categoryCode, "categoryName": categoryName,
			"description": description, "photoFileId": photoFileID, "amountIdr": amount, "status": status, "expenseDate": date,
			"settlementDisposition": disposition, "salesLiabilityIdr": liabilityAmount, "recordedBySales": recordedBySales,
		})
	}
	if err := rows.Err(); err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	httpx.JSON(w, 200, out, nil)
}

func (s *Server) createBiop(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if err := requireRole(uc, "BRANCH_OWNER", "BRANCH_ADMIN", "SALES"); err != nil {
		httpx.Fail(w, 403, "FORBIDDEN", "tidak diizinkan", nil)
		return
	}
	if uc.BranchID == nil {
		httpx.Fail(w, 400, "BRANCH_REQUIRED", "branch required", nil)
		return
	}
	var body struct {
		CategoryID  uuid.UUID  `json:"categoryId"`
		AmountIDR   int64      `json:"amountIdr"`
		Description string     `json:"description"`
		Date        string     `json:"expenseDate"`
		PhotoFileID *uuid.UUID `json:"photoFileId"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.CategoryID == uuid.Nil || body.AmountIDR <= 0 {
		httpx.Fail(w, 400, "BAD_REQUEST", "categoryId dan amountIdr wajib", nil)
		return
	}
	if body.PhotoFileID != nil && *body.PhotoFileID != uuid.Nil {
		var ownedImage bool
		if err := s.pool.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM files WHERE id=$1 AND uploaded_by=$2 AND mime_type LIKE 'image/%')`, *body.PhotoFileID, uc.UserID).Scan(&ownedImage); err != nil || !ownedImage {
			httpx.Fail(w, http.StatusForbidden, "PHOTO_SCOPE", "bukti foto tidak ditemukan atau bukan milik pengguna aktif", nil)
			return
		}
	}
	var id uuid.UUID
	err := s.pool.QueryRow(r.Context(), `INSERT INTO biop_expenses(branch_id,category_id,amount_idr,description,expense_date,photo_file_id,recorded_by,status) VALUES($1,$2,$3,$4,COALESCE(NULLIF($5,'')::date,CURRENT_DATE),$6,$7,'pending') RETURNING id`, *uc.BranchID, body.CategoryID, body.AmountIDR, body.Description, body.Date, body.PhotoFileID, uc.UserID).Scan(&id)
	if err != nil {
		httpx.Fail(w, 400, "BIOP_CREATE_FAILED", err.Error(), nil)
		return
	}
	httpx.JSON(w, 201, map[string]any{"id": id}, nil)
}

func (s *Server) verifyBiop(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	var branch uuid.UUID
	err := s.pool.QueryRow(r.Context(), `SELECT branch_id FROM biop_expenses WHERE id=$1`, chi.URLParam(r, "id")).Scan(&branch)
	if err != nil {
		httpx.Fail(w, 404, "NOT_FOUND", "BIOP tidak ditemukan", nil)
		return
	}
	if uc.RoleCode != "CENTRAL" && (uc.BranchID == nil || *uc.BranchID != branch) {
		httpx.Fail(w, 403, "FORBIDDEN", "BIOP di luar cabang", nil)
		return
	}
	tag, err := s.pool.Exec(r.Context(), `UPDATE biop_expenses SET status='verified',verified_by=$2,verified_at=now() WHERE id=$1 AND status='pending'`, chi.URLParam(r, "id"), uc.UserID)
	if err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	if tag.RowsAffected() == 0 {
		httpx.Fail(w, 409, "BIOP_STATE", "BIOP bukan pending", nil)
		return
	}
	httpx.JSON(w, 200, map[string]string{"status": "verified"}, nil)
}

func (s *Server) listFinancialAccounts(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	query := `SELECT fa.id,fa.branch_id,fa.account_type,fa.name,fa.is_active,COALESCE(SUM(fm.amount_idr),0)
		FROM financial_accounts fa LEFT JOIN financial_movements fm ON fm.account_id=fa.id`
	args := []any{}
	if uc.RoleCode != "CENTRAL" {
		if uc.BranchID == nil {
			httpx.Fail(w, 403, "BRANCH_REQUIRED", "branch required", nil)
			return
		}
		query += ` WHERE fa.branch_id=$1`
		args = append(args, *uc.BranchID)
	}
	query += ` GROUP BY fa.id ORDER BY fa.account_type,fa.name`
	rows, err := s.pool.Query(r.Context(), query, args...)
	if err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer rows.Close()
	accounts := []map[string]any{}
	for rows.Next() {
		var id uuid.UUID
		var branchID *uuid.UUID
		var accountType, name string
		var active bool
		var balance int64
		if err := rows.Scan(&id, &branchID, &accountType, &name, &active, &balance); err != nil {
			httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
			return
		}
		accounts = append(accounts, map[string]any{"id": id, "branchId": branchID, "accountType": accountType, "name": name, "isActive": active, "balanceIdr": balance})
	}
	if err := rows.Err(); err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	httpx.JSON(w, 200, accounts, nil)
}

func (s *Server) financeSummary(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	query := `SELECT fa.account_type,COALESCE(SUM(fm.amount_idr),0) FROM financial_accounts fa LEFT JOIN financial_movements fm ON fm.account_id=fa.id`
	args := []any{}
	if uc.RoleCode != "CENTRAL" {
		if uc.BranchID == nil {
			httpx.Fail(w, 403, "BRANCH_REQUIRED", "branch required", nil)
			return
		}
		query += ` WHERE fa.branch_id=$1`
		args = append(args, *uc.BranchID)
	}
	query += ` GROUP BY fa.account_type`
	rows, err := s.pool.Query(r.Context(), query, args...)
	if err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer rows.Close()
	summary := map[string]int64{"cashIdr": 0, "bankIdr": 0}
	for rows.Next() {
		var accountType string
		var amount int64
		if err := rows.Scan(&accountType, &amount); err != nil {
			httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
			return
		}
		if accountType == "cash" {
			summary["cashIdr"] += amount
		} else if accountType == "bank" {
			summary["bankIdr"] += amount
		}
	}
	httpx.JSON(w, 200, summary, nil)
}

func (s *Server) listFinancialMovements(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	query := `SELECT fm.id,fm.account_id,fa.branch_id,fa.account_type,fm.amount_idr,fm.movement_type,fm.reference_type,fm.reference_id,fm.movement_at
		FROM financial_movements fm JOIN financial_accounts fa ON fa.id=fm.account_id WHERE 1=1`
	args := []any{}
	if uc.RoleCode != "CENTRAL" {
		if uc.BranchID == nil {
			httpx.Fail(w, 403, "BRANCH_REQUIRED", "branch required", nil)
			return
		}
		query += ` AND fa.branch_id=$1`
		args = append(args, *uc.BranchID)
	} else if branchID := r.URL.Query().Get("branchId"); branchID != "" {
		parsed, err := uuid.Parse(branchID)
		if err != nil {
			httpx.Fail(w, 400, "BAD_REQUEST", "branchId invalid", nil)
			return
		}
		query += ` AND fa.branch_id=$1`
		args = append(args, parsed)
	}
	query += ` ORDER BY fm.movement_at DESC,fm.id DESC LIMIT 500`
	rows, err := s.pool.Query(r.Context(), query, args...)
	if err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer rows.Close()
	movements := []map[string]any{}
	for rows.Next() {
		var id, accountID uuid.UUID
		var branchID *uuid.UUID
		var accountType, movementType string
		var amount int64
		var referenceType *string
		var referenceID *uuid.UUID
		var movementAt time.Time
		if err := rows.Scan(&id, &accountID, &branchID, &accountType, &amount, &movementType, &referenceType, &referenceID, &movementAt); err != nil {
			httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
			return
		}
		movements = append(movements, map[string]any{"id": id, "accountId": accountID, "branchId": branchID, "accountType": accountType, "amountIdr": amount, "movementType": movementType, "referenceType": referenceType, "referenceId": referenceID, "movementAt": movementAt})
	}
	if err := rows.Err(); err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	httpx.JSON(w, 200, movements, nil)
}

func (s *Server) financeCashFlow(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	fromDate, toDate := r.URL.Query().Get("fromDate"), r.URL.Query().Get("toDate")
	if (fromDate == "") != (toDate == "") {
		httpx.Fail(w, 400, "BAD_REQUEST", "fromDate dan toDate harus diisi bersama", nil)
		return
	}
	if fromDate != "" {
		from, fromErr := time.Parse("2006-01-02", fromDate)
		to, toErr := time.Parse("2006-01-02", toDate)
		if fromErr != nil || toErr != nil || from.After(to) {
			httpx.Fail(w, 400, "BAD_REQUEST", "rentang tanggal kas/bank tidak valid", nil)
			return
		}
	}
	query := `SELECT fa.branch_id,fa.account_type,fm.movement_type,COALESCE(SUM(fm.amount_idr),0)
		FROM financial_movements fm JOIN financial_accounts fa ON fa.id=fm.account_id WHERE 1=1`
	args := []any{}
	if uc.RoleCode != "CENTRAL" {
		if uc.BranchID == nil {
			httpx.Fail(w, 403, "BRANCH_REQUIRED", "branch required", nil)
			return
		}
		args = append(args, *uc.BranchID)
		query += fmt.Sprintf(` AND fa.branch_id=$%d`, len(args))
	} else if branchID := r.URL.Query().Get("branchId"); branchID != "" {
		parsed, err := uuid.Parse(branchID)
		if err != nil {
			httpx.Fail(w, 400, "BAD_REQUEST", "branchId invalid", nil)
			return
		}
		args = append(args, parsed)
		query += fmt.Sprintf(` AND fa.branch_id=$%d`, len(args))
	}
	if fromDate != "" {
		args = append(args, fromDate)
		query += fmt.Sprintf(` AND fm.movement_at >= ($%d::date::timestamp AT TIME ZONE 'Asia/Jakarta')`, len(args))
		args = append(args, toDate)
		query += fmt.Sprintf(` AND fm.movement_at < (($%d::date + INTERVAL '1 day')::timestamp AT TIME ZONE 'Asia/Jakarta')`, len(args))
	}
	query += ` GROUP BY fa.branch_id,fa.account_type,fm.movement_type ORDER BY fa.branch_id,fa.account_type,fm.movement_type`
	rows, err := s.pool.Query(r.Context(), query, args...)
	if err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer rows.Close()
	items := []map[string]any{}
	totals := map[string]int64{"cashInIdr": 0, "cashOutIdr": 0, "cashNetIdr": 0, "bankInIdr": 0, "bankOutIdr": 0, "bankNetIdr": 0}
	for rows.Next() {
		var branchID *uuid.UUID
		var accountType, movementType string
		var amount int64
		if err = rows.Scan(&branchID, &accountType, &movementType, &amount); err != nil {
			httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
			return
		}
		items = append(items, map[string]any{"branchId": branchID, "accountType": accountType, "movementType": movementType, "netIdr": amount})
		prefix := "cash"
		if accountType == "bank" {
			prefix = "bank"
		}
		if amount >= 0 {
			totals[prefix+"InIdr"] += amount
		} else {
			totals[prefix+"OutIdr"] += -amount
		}
		totals[prefix+"NetIdr"] += amount
	}
	if err = rows.Err(); err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	result := map[string]any{"items": items, "totals": totals}
	if fromDate != "" {
		result["fromDate"] = fromDate
		result["toDate"] = toDate
	}
	httpx.JSON(w, 200, result, nil)
}

func (s *Server) exportFinanceCashFlow(w http.ResponseWriter, r *http.Request) {
	recorder := httptest.NewRecorder()
	s.financeCashFlow(recorder, r)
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
	var response struct {
		Data struct {
			Items []struct {
				BranchID     *uuid.UUID `json:"branchId"`
				AccountType  string     `json:"accountType"`
				MovementType string     `json:"movementType"`
				NetIDR       int64      `json:"netIdr"`
			} `json:"items"`
			Totals   map[string]int64 `json:"totals"`
			FromDate string           `json:"fromDate"`
			ToDate   string           `json:"toDate"`
		} `json:"data"`
	}
	if err := json.Unmarshal(recorder.Body.Bytes(), &response); err != nil {
		httpx.Fail(w, 500, "REPORT_EXPORT_FAILED", err.Error(), nil)
		return
	}
	book := excelize.NewFile()
	defer func() { _ = book.Close() }()
	const flowSheet = "Cash Flow"
	_, _ = book.NewSheet(flowSheet)
	_ = book.DeleteSheet("Sheet1")
	_ = book.SetSheetRow(flowSheet, "A1", &[]any{"branch_id", "account_type", "movement_type", "net_idr"})
	for i, item := range response.Data.Items {
		var branch any
		if item.BranchID != nil {
			branch = item.BranchID.String()
		}
		_ = book.SetSheetRow(flowSheet, fmt.Sprintf("A%d", i+2), &[]any{branch, item.AccountType, item.MovementType, item.NetIDR})
	}
	const totalSheet = "Totals"
	_, _ = book.NewSheet(totalSheet)
	_ = book.SetSheetRow(totalSheet, "A1", &[]any{"period_from", response.Data.FromDate})
	_ = book.SetSheetRow(totalSheet, "A2", &[]any{"period_to", response.Data.ToDate})
	_ = book.SetSheetRow(totalSheet, "A4", &[]any{"metric", "amount_idr"})
	keys := []string{"cashInIdr", "cashOutIdr", "cashNetIdr", "bankInIdr", "bankOutIdr", "bankNetIdr"}
	for i, key := range keys {
		_ = book.SetSheetRow(totalSheet, fmt.Sprintf("A%d", i+5), &[]any{key, response.Data.Totals[key]})
	}
	w.Header().Set("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
	w.Header().Set("Content-Disposition", `attachment; filename="nka-financial-cash-flow.xlsx"`)
	if err := book.Write(w); err != nil {
		return
	}
}

func (s *Server) createFinancialAccount(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	var body struct {
		BranchID    *uuid.UUID `json:"branchId"`
		AccountType string     `json:"accountType"`
		Name        string     `json:"name"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || (body.AccountType != "cash" && body.AccountType != "bank") || body.Name == "" {
		httpx.Fail(w, 400, "BAD_REQUEST", "accountType cash/bank dan name wajib", nil)
		return
	}
	if uc.RoleCode != "CENTRAL" {
		if uc.BranchID == nil {
			httpx.Fail(w, 403, "BRANCH_REQUIRED", "branch required", nil)
			return
		}
		body.BranchID = uc.BranchID
	}
	var id uuid.UUID
	if err := s.pool.QueryRow(r.Context(), `INSERT INTO financial_accounts(branch_id,account_type,name) VALUES($1,$2,$3) RETURNING id`, body.BranchID, body.AccountType, strings.TrimSpace(body.Name)).Scan(&id); err != nil {
		httpx.Fail(w, 400, "ACCOUNT_CREATE_FAILED", err.Error(), nil)
		return
	}
	s.audit(r.Context(), uc, "financial_account.created", "financial_account", id, map[string]any{"accountType": body.AccountType})
	httpx.JSON(w, 201, map[string]any{"id": id}, nil)
}

func (s *Server) setOpeningBalance(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	idem := r.Header.Get("Idempotency-Key")
	var body struct {
		AmountIDR int64 `json:"amountIdr"`
	}
	if idem == "" || json.NewDecoder(r.Body).Decode(&body) != nil || body.AmountIDR < 0 {
		httpx.Fail(w, 400, "BAD_REQUEST", "Idempotency-Key and non-negative amountIdr required", nil)
		return
	}
	tx, err := s.pool.Begin(r.Context())
	if err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	accountID := chi.URLParam(r, "id")
	accountUUID, parseErr := uuid.Parse(accountID)
	if parseErr != nil {
		httpx.Fail(w, 400, "BAD_REQUEST", "account id invalid", nil)
		return
	}
	var branchID *uuid.UUID
	if err = tx.QueryRow(r.Context(), `SELECT branch_id FROM financial_accounts WHERE id=$1 AND is_active FOR UPDATE`, accountUUID).Scan(&branchID); err != nil {
		httpx.Fail(w, 404, "NOT_FOUND", "rekening tidak ditemukan", nil)
		return
	}
	if uc.RoleCode != "CENTRAL" && (uc.BranchID == nil || branchID == nil || *uc.BranchID != *branchID) {
		httpx.Fail(w, 403, "FORBIDDEN", "rekening di luar cabang", nil)
		return
	}
	var movementID uuid.UUID
	if err = tx.QueryRow(r.Context(), `INSERT INTO financial_movements(account_id,amount_idr,movement_type,reference_type,reference_id,created_by,idempotency_key) VALUES($1,$2,'opening_balance','financial_account',$1,$3,$4) RETURNING id`, accountUUID, body.AmountIDR, uc.UserID, idem).Scan(&movementID); err != nil {
		httpx.Fail(w, 409, "OPENING_BALANCE_EXISTS", "saldo awal sudah dicatat atau idempotency key digunakan", nil)
		return
	}
	if err = tx.Commit(r.Context()); err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	s.audit(r.Context(), uc, "financial_account.opening_balance", "financial_account", accountUUID, map[string]any{"amountIdr": body.AmountIDR})
	httpx.JSON(w, 201, map[string]any{"movementId": movementID}, nil)
}

func (s *Server) createSalesRemittance(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	idem := r.Header.Get("Idempotency-Key")
	if idem == "" || !isSalesOperator(uc) || uc.BranchID == nil {
		httpx.Fail(w, 400, "BAD_REQUEST", "Sales branch context and Idempotency-Key required", nil)
		return
	}
	var body struct {
		AmountIDR int64  `json:"amountIdr"`
		Date      string `json:"remittanceDate"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.AmountIDR <= 0 {
		httpx.Fail(w, 400, "BAD_REQUEST", "amountIdr must be positive", nil)
		return
	}
	var empID uuid.UUID
	if err := s.pool.QueryRow(r.Context(), `SELECT id FROM employees WHERE user_id=$1 AND branch_id=$2 AND is_active`, uc.UserID, *uc.BranchID).Scan(&empID); err != nil {
		httpx.Fail(w, 404, "EMPLOYEE_NOT_FOUND", "Sales employee not found in active branch", nil)
		return
	}
	var id uuid.UUID
	if err := s.pool.QueryRow(r.Context(), `
		INSERT INTO sales_remittances (branch_id, sales_employee_id, remittance_date, amount_idr, idempotency_key)
		VALUES ($1,$2,COALESCE($3::date,CURRENT_DATE),$4,$5) RETURNING id
	`, *uc.BranchID, empID, body.Date, body.AmountIDR, idem).Scan(&id); err != nil {
		httpx.Fail(w, 409, "REMITTANCE_CREATE_FAILED", err.Error(), nil)
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]any{"id": id}, nil)
}

func (s *Server) createBranchRemittance(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	idem := r.Header.Get("Idempotency-Key")
	if idem == "" || uc.BranchID == nil || (uc.RoleCode != "BRANCH_OWNER" && uc.RoleCode != "BRANCH_ADMIN") {
		httpx.Fail(w, 403, "FORBIDDEN", "branch finance role and Idempotency-Key required", nil)
		return
	}
	var body struct {
		AmountIDR int64 `json:"amountIdr"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.AmountIDR <= 0 {
		httpx.Fail(w, 400, "BAD_REQUEST", "amountIdr must be positive", nil)
		return
	}
	var id uuid.UUID
	if err := s.pool.QueryRow(r.Context(), `
		INSERT INTO branch_remittances (branch_id, amount_idr, idempotency_key) VALUES ($1,$2,$3) RETURNING id
	`, *uc.BranchID, body.AmountIDR, idem).Scan(&id); err != nil {
		httpx.Fail(w, 409, "REMITTANCE_CREATE_FAILED", err.Error(), nil)
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]any{"id": id}, nil)
}

func (s *Server) verifySalesRemittance(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if err := requireRole(uc, "CENTRAL", "BRANCH_ADMIN"); err != nil {
		httpx.Fail(w, 403, "FORBIDDEN", "Admin required", nil)
		return
	}
	var body struct {
		AccountID uuid.UUID `json:"accountId"`
	}
	if json.NewDecoder(r.Body).Decode(&body) != nil || body.AccountID == uuid.Nil {
		httpx.Fail(w, 400, "BAD_REQUEST", "accountId wajib", nil)
		return
	}
	id, parseErr := uuid.Parse(chi.URLParam(r, "id"))
	if parseErr != nil {
		httpx.Fail(w, 400, "BAD_REQUEST", "remittance id invalid", nil)
		return
	}
	tx, err := s.pool.Begin(r.Context())
	if err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	var branchID uuid.UUID
	var amount int64
	var state string
	if err := tx.QueryRow(r.Context(), `SELECT branch_id,amount_idr,status FROM sales_remittances WHERE id=$1 FOR UPDATE`, id).Scan(&branchID, &amount, &state); err != nil {
		httpx.Fail(w, 404, "NOT_FOUND", "setoran Sales tidak ditemukan", nil)
		return
	}
	if state != "pending" {
		httpx.Fail(w, 409, "REMITTANCE_STATE", "setoran bukan pending", nil)
		return
	}
	if uc.RoleCode != "CENTRAL" && (uc.BranchID == nil || *uc.BranchID != branchID) {
		httpx.Fail(w, 403, "FORBIDDEN", "setoran di luar cabang", nil)
		return
	}
	var accountBranch *uuid.UUID
	if err = tx.QueryRow(r.Context(), `SELECT branch_id FROM financial_accounts WHERE id=$1 AND is_active FOR UPDATE`, body.AccountID).Scan(&accountBranch); err != nil || accountBranch == nil || *accountBranch != branchID {
		httpx.Fail(w, 409, "ACCOUNT_SCOPE", "setoran Sales masuk ke rekening aktif cabang yang sama", nil)
		return
	}
	if _, err = tx.Exec(r.Context(), `UPDATE sales_remittances SET status='verified',verified_by=$2,verified_at=now(),financial_account_id=$3 WHERE id=$1`, id, uc.UserID, body.AccountID); err != nil {
		httpx.Fail(w, 500, "VERIFY_FAILED", err.Error(), nil)
		return
	}
	if _, err = tx.Exec(r.Context(), `INSERT INTO financial_movements(account_id,amount_idr,movement_type,reference_type,reference_id,created_by,idempotency_key) VALUES($1,$2,'sales_remittance','sales_remittance',$3,$4,$5)`, body.AccountID, amount, id, uc.UserID, "movement:sales-remittance:"+id.String()); err != nil {
		httpx.Fail(w, 500, "VERIFY_FAILED", err.Error(), nil)
		return
	}
	if err = tx.Commit(r.Context()); err != nil {
		httpx.Fail(w, 500, "VERIFY_FAILED", err.Error(), nil)
		return
	}
	s.audit(r.Context(), uc, "sales_remittance.verified", "sales_remittance", id, map[string]any{"amountIdr": amount, "accountId": body.AccountID})
	httpx.JSON(w, 200, map[string]any{"status": "verified", "amountIdr": amount}, nil)
}

func (s *Server) verifyBranchRemittance(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if err := requireRole(uc, "CENTRAL"); err != nil {
		httpx.Fail(w, 403, "FORBIDDEN", "Pusat only", nil)
		return
	}
	var body struct {
		AccountID uuid.UUID `json:"accountId"`
	}
	if json.NewDecoder(r.Body).Decode(&body) != nil || body.AccountID == uuid.Nil {
		httpx.Fail(w, 400, "BAD_REQUEST", "accountId wajib", nil)
		return
	}
	id, parseErr := uuid.Parse(chi.URLParam(r, "id"))
	if parseErr != nil {
		httpx.Fail(w, 400, "BAD_REQUEST", "remittance id invalid", nil)
		return
	}
	tx, err := s.pool.Begin(r.Context())
	if err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	var amount int64
	var state string
	if err = tx.QueryRow(r.Context(), `SELECT amount_idr,status FROM branch_remittances WHERE id=$1 FOR UPDATE`, id).Scan(&amount, &state); err != nil {
		httpx.Fail(w, 404, "NOT_FOUND", "setoran Cabang tidak ditemukan", nil)
		return
	}
	if state != "pending" {
		httpx.Fail(w, 409, "REMITTANCE_STATE", "setoran bukan pending", nil)
		return
	}
	var accountBranch *uuid.UUID
	if err = tx.QueryRow(r.Context(), `SELECT branch_id FROM financial_accounts WHERE id=$1 AND is_active FOR UPDATE`, body.AccountID).Scan(&accountBranch); err != nil {
		httpx.Fail(w, 404, "ACCOUNT_NOT_FOUND", "rekening Pusat tidak ditemukan", nil)
		return
	}
	if accountBranch != nil {
		var code string
		if err = tx.QueryRow(r.Context(), `SELECT code FROM branches WHERE id=$1`, *accountBranch).Scan(&code); err != nil || code != "PST" {
			httpx.Fail(w, 409, "ACCOUNT_SCOPE", "setoran Cabang masuk ke rekening Pusat", nil)
			return
		}
	}
	if _, err = tx.Exec(r.Context(), `UPDATE branch_remittances SET status='verified',verified_by=$2,financial_account_id=$3 WHERE id=$1`, id, uc.UserID, body.AccountID); err != nil {
		httpx.Fail(w, 500, "VERIFY_FAILED", err.Error(), nil)
		return
	}
	if _, err = tx.Exec(r.Context(), `INSERT INTO financial_movements(account_id,amount_idr,movement_type,reference_type,reference_id,created_by,idempotency_key) VALUES($1,$2,'branch_remittance','branch_remittance',$3,$4,$5)`, body.AccountID, amount, id, uc.UserID, "movement:branch-remittance:"+id.String()); err != nil {
		httpx.Fail(w, 500, "VERIFY_FAILED", err.Error(), nil)
		return
	}
	if err = tx.Commit(r.Context()); err != nil {
		httpx.Fail(w, 500, "VERIFY_FAILED", err.Error(), nil)
		return
	}
	s.audit(r.Context(), uc, "branch_remittance.verified", "branch_remittance", id, map[string]any{"amountIdr": amount, "accountId": body.AccountID})
	httpx.JSON(w, 200, map[string]any{"status": "verified", "amountIdr": amount}, nil)
}

func (s *Server) listReturns(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	q := `SELECT id, customer_id, status, requested_at FROM return_requests WHERE 1=1`
	args := []any{}
	if uc.RoleCode == "PARTNER" {
		q += ` AND customer_id=(SELECT customer_id FROM partner_accounts WHERE user_id=$1)`
		args = append(args, uc.UserID)
	} else if uc.RoleCode != "CENTRAL" {
		if uc.BranchID == nil {
			httpx.Fail(w, http.StatusForbidden, "BRANCH_REQUIRED", "konteks cabang diperlukan", nil)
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
	list := []map[string]any{}
	for rows.Next() {
		var id, cid uuid.UUID
		var status string
		var at time.Time
		if err := rows.Scan(&id, &cid, &status, &at); err != nil {
			httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
			return
		}
		itemRows, itemErr := s.pool.Query(r.Context(), `SELECT rri.product_id,p.sku,p.name,rri.qty_pcs,rri.exchange_product_id,ep.sku,ep.name,rri.exchange_qty_pcs FROM return_request_items rri JOIN products p ON p.id=rri.product_id LEFT JOIN products ep ON ep.id=rri.exchange_product_id WHERE rri.return_id=$1 ORDER BY p.sku`, id)
		if itemErr != nil {
			httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", itemErr.Error(), nil)
			return
		}
		items := []map[string]any{}
		for itemRows.Next() {
			var productID uuid.UUID
			var sku, name string
			var qty int
			var exchangeID *uuid.UUID
			var exchangeSKU, exchangeName *string
			var exchangeQty *int
			if err := itemRows.Scan(&productID, &sku, &name, &qty, &exchangeID, &exchangeSKU, &exchangeName, &exchangeQty); err != nil {
				itemRows.Close()
				httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
				return
			}
			items = append(items, map[string]any{"productId": productID, "sku": sku, "productName": name, "qtyPcs": qty, "exchangeProductId": exchangeID, "exchangeSku": exchangeSKU, "exchangeProductName": exchangeName, "exchangeQtyPcs": exchangeQty})
		}
		if err := itemRows.Err(); err != nil {
			itemRows.Close()
			httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
			return
		}
		itemRows.Close()
		list = append(list, map[string]any{"id": id, "customerId": cid, "status": status, "requestedAt": at, "items": items})
	}
	if err := rows.Err(); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	httpx.JSON(w, http.StatusOK, list, nil)
}

func (s *Server) createReturn(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	var body struct {
		CustomerID uuid.UUID `json:"customerId"`
		Items      []struct {
			ProductID         uuid.UUID `json:"productId"`
			QtyPCS            int       `json:"qtyPcs"`
			ExchangeProductID uuid.UUID `json:"exchangeProductId"`
			ExchangeQtyPCS    int       `json:"exchangeQtyPcs"`
		} `json:"items"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.CustomerID == uuid.Nil || len(body.Items) == 0 {
		httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "customerId dan items wajib diisi", nil)
		return
	}
	var branchID uuid.UUID
	if err := s.pool.QueryRow(r.Context(), `SELECT branch_id FROM customers WHERE id=$1 AND is_active`, body.CustomerID).Scan(&branchID); err != nil {
		httpx.Fail(w, http.StatusNotFound, "NOT_FOUND", "pelanggan tidak ditemukan", nil)
		return
	}
	if uc.RoleCode != "CENTRAL" && (uc.BranchID == nil || *uc.BranchID != branchID) {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "pelanggan di luar cabang", nil)
		return
	}
	if uc.RoleCode == "PARTNER" {
		var owns bool
		if err := s.pool.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM partner_accounts WHERE user_id=$1 AND customer_id=$2)`, uc.UserID, body.CustomerID).Scan(&owns); err != nil || !owns {
			httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "retur hanya dapat dibuat untuk toko sendiri", nil)
			return
		}
	}
	tx, err := s.pool.Begin(r.Context())
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	var rid uuid.UUID
	if err := tx.QueryRow(r.Context(), `
		INSERT INTO return_requests (branch_id, customer_id, status) VALUES ($1,$2,'requested') RETURNING id
	`, branchID, body.CustomerID).Scan(&rid); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	seen := map[uuid.UUID]bool{}
	for _, it := range body.Items {
		if it.ProductID == uuid.Nil || it.QtyPCS <= 0 || it.ExchangeProductID == uuid.Nil || it.ExchangeQtyPCS <= 0 || seen[it.ProductID] {
			httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "item retur tidak valid", nil)
			return
		}
		seen[it.ProductID] = true
		if _, err := tx.Exec(r.Context(), `INSERT INTO return_request_items (return_id, product_id, qty_pcs, exchange_product_id, exchange_qty_pcs) VALUES ($1,$2,$3,$4,$5)`, rid, it.ProductID, it.QtyPCS, it.ExchangeProductID, it.ExchangeQtyPCS); err != nil {
			httpx.Fail(w, http.StatusBadRequest, "RETURN_CREATE_FAILED", err.Error(), nil)
			return
		}
	}
	if err := tx.Commit(r.Context()); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	s.audit(r.Context(), uc, "return.create", "return", rid, map[string]any{"customerId": body.CustomerID, "itemCount": len(body.Items)})
	httpx.JSON(w, http.StatusCreated, map[string]any{"id": rid}, nil)
}
