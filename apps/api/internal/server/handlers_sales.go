package server

import (
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/kmsitcomputer/nka-dms/apps/api/internal/auth"
	"github.com/kmsitcomputer/nka-dms/apps/api/internal/httpx"
	"github.com/kmsitcomputer/nka-dms/apps/api/internal/inventory"
	"github.com/kmsitcomputer/nka-dms/apps/api/internal/rbac"
)

func (s *Server) customerRoutes() http.Handler {
	r := chi.NewRouter()
	r.Get("/", s.listCustomers)
	r.Post("/", s.createCustomer)
	r.Get("/search", s.searchCustomers)
	r.Get("/map", s.customersMap)
	r.Get("/{id}", s.getCustomer)
	r.Patch("/{id}", s.updateCustomer)
	r.Post("/{id}/activate", s.setCustomerActive(true))
	r.Post("/{id}/deactivate", s.setCustomerActive(false))
	return r
}

func (s *Server) partnerAccountRoutes() http.Handler {
	r := chi.NewRouter()
	r.Get("/", s.listPartnerAccounts)
	r.Post("/", s.activatePartnerAccount)
	return r
}

func (s *Server) listPartnerAccounts(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if uc.RoleCode != "CENTRAL" && uc.RoleCode != "BRANCH_OWNER" && uc.RoleCode != "BRANCH_ADMIN" {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "akun Mitra dikelola Pusat atau administrasi cabang", nil)
		return
	}
	query := `SELECT pa.id,pa.customer_id,c.name,c.branch_id,u.id,u.username,u.full_name,pa.activated_at FROM partner_accounts pa JOIN customers c ON c.id=pa.customer_id JOIN users u ON u.id=pa.user_id`
	args := []any{}
	if uc.RoleCode != "CENTRAL" {
		if uc.BranchID == nil {
			httpx.Fail(w, http.StatusForbidden, "BRANCH_REQUIRED", "branch context required", nil)
			return
		}
		query += ` WHERE c.branch_id=$1`
		args = append(args, *uc.BranchID)
	}
	rows, err := s.pool.Query(r.Context(), query+` ORDER BY c.name`, args...)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "PARTNER_ACCOUNTS_READ_FAILED", err.Error(), nil)
		return
	}
	defer rows.Close()
	accounts := []map[string]any{}
	for rows.Next() {
		var id, customerID, branchID, userID uuid.UUID
		var customerName, username, fullName string
		var activatedAt time.Time
		if err := rows.Scan(&id, &customerID, &customerName, &branchID, &userID, &username, &fullName, &activatedAt); err != nil {
			httpx.Fail(w, http.StatusInternalServerError, "PARTNER_ACCOUNTS_READ_FAILED", err.Error(), nil)
			return
		}
		accounts = append(accounts, map[string]any{"id": id, "customerId": customerID, "customerName": customerName, "branchId": branchID, "userId": userID, "username": username, "fullName": fullName, "activatedAt": activatedAt})
	}
	if err := rows.Err(); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "PARTNER_ACCOUNTS_READ_FAILED", err.Error(), nil)
		return
	}
	httpx.JSON(w, http.StatusOK, accounts, nil)
}

func (s *Server) activatePartnerAccount(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if uc.RoleCode != "CENTRAL" && uc.RoleCode != "BRANCH_OWNER" && uc.RoleCode != "BRANCH_ADMIN" {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "akun Mitra dikelola Pusat atau administrasi cabang", nil)
		return
	}
	var body struct {
		CustomerID uuid.UUID `json:"customerId"`
		Username   string    `json:"username"`
		Email      string    `json:"email"`
		Password   string    `json:"temporaryPassword"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.CustomerID == uuid.Nil || strings.TrimSpace(body.Username) == "" || len(body.Password) < 8 {
		httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "customerId, username, dan password sementara minimal 8 karakter wajib diisi", nil)
		return
	}
	tx, err := s.pool.Begin(r.Context())
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	var customerName, phone string
	var branchID uuid.UUID
	if err := tx.QueryRow(r.Context(), `SELECT name,phone,branch_id FROM customers WHERE id=$1 AND is_active FOR UPDATE`, body.CustomerID).Scan(&customerName, &phone, &branchID); err != nil {
		httpx.Fail(w, http.StatusNotFound, "CUSTOMER_NOT_FOUND", "pelanggan aktif tidak ditemukan", nil)
		return
	}
	if uc.RoleCode != "CENTRAL" && (uc.BranchID == nil || *uc.BranchID != branchID) {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "pelanggan di luar cabang", nil)
		return
	}
	var exists bool
	if err := tx.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM partner_accounts WHERE customer_id=$1)`, body.CustomerID).Scan(&exists); err != nil || exists {
		httpx.Fail(w, http.StatusConflict, "PARTNER_ACCOUNT_EXISTS", "pelanggan sudah memiliki akun Mitra", nil)
		return
	}
	hash, err := auth.HashPassword(body.Password)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "PASSWORD_HASH_FAILED", "password akun tidak dapat disimpan", nil)
		return
	}
	var userID, roleID uuid.UUID
	if err := tx.QueryRow(r.Context(), `INSERT INTO users(username,email,phone,password_hash,full_name,must_change_password) VALUES($1,$2,$3,$4,$5,true) RETURNING id`, strings.TrimSpace(body.Username), nullableString(body.Email), phone, hash, customerName).Scan(&userID); err != nil {
		httpx.Fail(w, http.StatusConflict, "PARTNER_ACCOUNT_CREATE_FAILED", err.Error(), nil)
		return
	}
	if err := tx.QueryRow(r.Context(), `SELECT id FROM roles WHERE code='PARTNER'`).Scan(&roleID); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "ROLE_NOT_CONFIGURED", "role Mitra belum tersedia", nil)
		return
	}
	if _, err := tx.Exec(r.Context(), `INSERT INTO user_roles(user_id,role_id,branch_id,is_primary) VALUES($1,$2,$3,true)`, userID, roleID, branchID); err != nil {
		httpx.Fail(w, http.StatusConflict, "PARTNER_ACCOUNT_CREATE_FAILED", err.Error(), nil)
		return
	}
	var accountID uuid.UUID
	if err := tx.QueryRow(r.Context(), `INSERT INTO partner_accounts(customer_id,user_id) VALUES($1,$2) RETURNING id`, body.CustomerID, userID).Scan(&accountID); err != nil {
		httpx.Fail(w, http.StatusConflict, "PARTNER_ACCOUNT_CREATE_FAILED", err.Error(), nil)
		return
	}
	if err := tx.Commit(r.Context()); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "PARTNER_ACCOUNT_CREATE_FAILED", err.Error(), nil)
		return
	}
	s.audit(r.Context(), uc, "partner_account.activate", "partner_account", accountID, map[string]any{"customerId": body.CustomerID})
	httpx.JSON(w, http.StatusCreated, map[string]any{"id": accountID, "userId": userID, "customerId": body.CustomerID, "mustChangePassword": true}, nil)
}

func branchScopeValue(uc *auth.UserContext) any {
	if uc != nil && uc.RoleCode == "CENTRAL" {
		return nil
	}
	if uc == nil || uc.BranchID == nil {
		return uuid.Nil
	}
	return *uc.BranchID
}

func inTransaction(r *http.Request, pool *pgxpool.Pool, fn func(pgx.Tx) error) error {
	tx, err := pool.Begin(r.Context())
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	if err = fn(tx); err != nil {
		return err
	}
	return tx.Commit(r.Context())
}

func (s *Server) customerTransferRoutes() http.Handler {
	r := chi.NewRouter()
	r.Post("/", s.transferCustomer)
	return r
}

func (s *Server) routeVisitRoutes() http.Handler {
	r := chi.NewRouter()
	r.Get("/templates", s.listRouteTemplates)
	r.Post("/templates", s.createRouteTemplate)
	r.Post("/templates/{id}/generate", s.generateTemplateRoute)
	r.Post("/templates/{id}/deactivate", s.deactivateRouteTemplate)
	r.Get("/", s.listRoutes)
	r.Get("/{id}", s.getRoute)
	r.Post("/", s.createRoute)
	r.Post("/{id}/start", s.startRoute)
	r.Post("/{id}/complete", s.completeRoute)
	return r
}
func (s *Server) visitRoutes() http.Handler {
	r := chi.NewRouter()
	r.Get("/", s.listVisits)
	r.Post("/check-in", s.checkIn)
	r.Post("/check-out", s.checkOut)
	return r
}

func (s *Server) listVisits(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	query := `SELECT v.id,v.customer_id,c.name,v.sales_employee_id,v.branch_id,v.check_in_at,v.check_out_at,v.gps_warning_reason,v.no_order_reason,
		ST_Y(v.check_in_location::geometry),ST_X(v.check_in_location::geometry)
		FROM visits v JOIN customers c ON c.id=v.customer_id WHERE 1=1`
	args := []any{}
	switch uc.RoleCode {
	case "CENTRAL":
	case "PARTNER":
		query += ` AND v.customer_id=(SELECT customer_id FROM partner_accounts WHERE user_id=$1)`
		args = append(args, uc.UserID)
	case "SALES":
		if uc.BranchID == nil {
			httpx.Fail(w, http.StatusForbidden, "BRANCH_REQUIRED", "konteks cabang diperlukan", nil)
			return
		}
		query += ` AND v.branch_id=$1 AND v.sales_employee_id=(SELECT id FROM employees WHERE user_id=$2)`
		args = append(args, *uc.BranchID, uc.UserID)
	default:
		if uc.BranchID == nil {
			httpx.Fail(w, http.StatusForbidden, "BRANCH_REQUIRED", "konteks cabang diperlukan", nil)
			return
		}
		query += ` AND v.branch_id=$1`
		args = append(args, *uc.BranchID)
	}
	if customerID := r.URL.Query().Get("customerId"); customerID != "" {
		query += fmt.Sprintf(" AND v.customer_id=$%d", len(args)+1)
		args = append(args, customerID)
	}
	rows, err := s.pool.Query(r.Context(), query+` ORDER BY v.check_in_at DESC LIMIT 500`, args...)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "VISITS_READ_FAILED", err.Error(), nil)
		return
	}
	defer rows.Close()
	visits := make([]map[string]any, 0)
	for rows.Next() {
		var id, customerID, employeeID, branchID uuid.UUID
		var customerName string
		var inAt, outAt *time.Time
		var warning, noOrderReason *string
		var lat, lng *float64
		if err := rows.Scan(&id, &customerID, &customerName, &employeeID, &branchID, &inAt, &outAt, &warning, &noOrderReason, &lat, &lng); err != nil {
			httpx.Fail(w, http.StatusInternalServerError, "VISITS_READ_FAILED", err.Error(), nil)
			return
		}
		visits = append(visits, map[string]any{"id": id, "customerId": customerID, "customerName": customerName, "employeeId": employeeID, "branchId": branchID, "checkInAt": inAt, "checkOutAt": outAt, "gpsWarningReason": warning, "noOrderReason": noOrderReason, "latitude": lat, "longitude": lng})
	}
	if err := rows.Err(); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "VISITS_READ_FAILED", err.Error(), nil)
		return
	}
	httpx.JSON(w, http.StatusOK, visits, nil)
}

func (s *Server) salesRoutes() http.Handler {
	r := chi.NewRouter()
	r.Get("/", s.listSalesTransactions)
	r.Post("/", s.createSalesTransaction)
	r.Get("/{id}", s.getSalesTransaction)
	r.Patch("/{id}", s.patchSalesTransaction)
	r.Post("/{id}/verify", s.verifyTransactionByID)
	r.Post("/{id}/corrections", s.correctFinalizedTransaction)
	return r
}

func (s *Server) mitraRoutes() http.Handler {
	r := chi.NewRouter()
	r.Get("/", s.listPartnerOrders)
	r.Post("/", s.createPartnerOrder)
	r.Get("/{id}", s.getPartnerOrder)
	r.Post("/{id}/assign", s.assignPartnerOrder)
	r.Post("/{id}/claim", s.claimPartnerOrder)
	r.Post("/{id}/realize", s.realizePartnerOrder)
	return r
}

func (s *Server) getPartnerOrder(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	query := `SELECT id,order_number,status,submitted_at,branch_id,customer_id,assigned_to FROM partner_orders WHERE id=$1`
	args := []any{chi.URLParam(r, "id")}
	if uc.RoleCode == "PARTNER" {
		query += ` AND customer_id=(SELECT customer_id FROM partner_accounts WHERE user_id=$2)`
		args = append(args, uc.UserID)
	} else if uc.RoleCode != "CENTRAL" {
		if uc.BranchID == nil {
			httpx.Fail(w, http.StatusForbidden, "BRANCH_REQUIRED", "branch context required", nil)
			return
		}
		query += ` AND branch_id=$2`
		args = append(args, *uc.BranchID)
	}
	var id, branchID, customerID uuid.UUID
	var assignedTo *uuid.UUID
	var number, status string
	var submittedAt time.Time
	if err := s.pool.QueryRow(r.Context(), query, args...).Scan(&id, &number, &status, &submittedAt, &branchID, &customerID, &assignedTo); err != nil {
		httpx.Fail(w, http.StatusNotFound, "NOT_FOUND", "pesanan tidak ditemukan", nil)
		return
	}
	rows, err := s.pool.Query(r.Context(), `SELECT i.product_id,p.sku,p.name,i.qty_pcs,i.qty_cartons,i.price_pcs,i.price_carton,i.line_total
		FROM partner_order_items i JOIN products p ON p.id=i.product_id
		WHERE i.order_id=$1 ORDER BY p.sku`, id)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "ORDER_READ_FAILED", err.Error(), nil)
		return
	}
	defer rows.Close()
	items := []map[string]any{}
	for rows.Next() {
		var productID uuid.UUID
		var sku, name string
		var qty, cartons int
		var pricePCS, priceCarton, lineTotal int64
		if err := rows.Scan(&productID, &sku, &name, &qty, &cartons, &pricePCS, &priceCarton, &lineTotal); err != nil {
			httpx.Fail(w, http.StatusInternalServerError, "ORDER_READ_FAILED", err.Error(), nil)
			return
		}
		items = append(items, map[string]any{"productId": productID, "sku": sku, "name": name, "qtyPcs": qty, "qtyCartons": cartons, "pricePcs": pricePCS, "priceCarton": priceCarton, "lineTotal": lineTotal, "currentPricePcs": pricePCS})
	}
	if err := rows.Err(); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "ORDER_READ_FAILED", err.Error(), nil)
		return
	}
	assignedToMe := false
	if uc.RoleCode == "SALES" && assignedTo != nil {
		var myEmployee uuid.UUID
		if s.pool.QueryRow(r.Context(), `SELECT id FROM employees WHERE user_id=$1 AND branch_id=$2`, uc.UserID, branchID).Scan(&myEmployee) == nil {
			assignedToMe = myEmployee == *assignedTo
		}
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"id": id, "orderNumber": number, "status": status, "submittedAt": submittedAt, "branchId": branchID, "customerId": customerID, "assignedTo": assignedTo, "assignedToMe": assignedToMe, "items": items}, nil)
}

func (s *Server) assignPartnerOrder(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if uc.RoleCode != "CENTRAL" && uc.RoleCode != "BRANCH_OWNER" && uc.RoleCode != "BRANCH_ADMIN" {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "penugasan pesanan hanya untuk administrasi", nil)
		return
	}
	var body struct {
		EmployeeID uuid.UUID `json:"employeeId"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.EmployeeID == uuid.Nil {
		httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "employeeId wajib", nil)
		return
	}
	tx, err := s.pool.Begin(r.Context())
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	var branchID uuid.UUID
	var status string
	if err := tx.QueryRow(r.Context(), `SELECT branch_id,status FROM partner_orders WHERE id=$1 FOR UPDATE`, chi.URLParam(r, "id")).Scan(&branchID, &status); err != nil {
		httpx.Fail(w, http.StatusNotFound, "NOT_FOUND", "pesanan tidak ditemukan", nil)
		return
	}
	if uc.RoleCode != "CENTRAL" && (uc.BranchID == nil || *uc.BranchID != branchID) {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "pesanan di luar cabang", nil)
		return
	}
	var eligible bool
	if err := tx.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM employees e JOIN user_roles ur ON ur.user_id=e.user_id JOIN roles r ON r.id=ur.role_id WHERE e.id=$1 AND e.branch_id=$2 AND e.is_active AND ur.branch_id=$2 AND r.code='SALES')`, body.EmployeeID, branchID).Scan(&eligible); err != nil || !eligible {
		httpx.Fail(w, http.StatusBadRequest, "INVALID_SALES_EMPLOYEE", "Sales aktif pada cabang pesanan tidak ditemukan", nil)
		return
	}
	if status != "submitted" {
		httpx.Fail(w, http.StatusConflict, "ORDER_STATE", "hanya pesanan yang belum ditangani dapat ditugaskan", nil)
		return
	}
	tag, err := tx.Exec(r.Context(), `UPDATE partner_orders SET assigned_to=$2,status='assigned' WHERE id=$1 AND status='submitted' AND assigned_to IS NULL`, chi.URLParam(r, "id"), body.EmployeeID)
	if err != nil || tag.RowsAffected() != 1 {
		httpx.Fail(w, http.StatusConflict, "ORDER_ASSIGN_FAILED", "pesanan sudah ditangani Sales lain", nil)
		return
	}
	if err := tx.Commit(r.Context()); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "ORDER_ASSIGN_FAILED", err.Error(), nil)
		return
	}
	s.audit(r.Context(), uc, "partner_order.assign", "partner_order", chi.URLParam(r, "id"), map[string]any{"employeeId": body.EmployeeID})
	httpx.JSON(w, http.StatusOK, map[string]any{"status": "assigned", "employeeId": body.EmployeeID}, nil)
}

func (s *Server) verificationRoutes() http.Handler {
	r := chi.NewRouter()
	r.Get("/pending", s.pendingVerifications)
	r.Post("/{id}/verify", s.verifyTransaction)
	return r
}

func (s *Server) closingRoutes() http.Handler {
	r := chi.NewRouter()
	r.Post("/preview", s.closingPreview)
	r.Post("/finalize", s.closingFinalize)
	return r
}

func (s *Server) listCustomers(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	q := `SELECT id,name,address,phone,branch_id,is_active,photo_file_id,ST_Y(location::geometry),ST_X(location::geometry) FROM customers WHERE 1=1`
	if r.URL.Query().Get("includeInactive") != "true" {
		q += ` AND is_active`
	}
	args := []any{}
	if uc.RoleCode != "CENTRAL" {
		if uc.BranchID == nil {
			httpx.Fail(w, 403, "FORBIDDEN", "branch context required", nil)
			return
		}
		q += ` AND branch_id=$1`
		args = append(args, *uc.BranchID)
	}
	limit := 50
	offset := 0
	if v := r.URL.Query().Get("limit"); v != "" {
		n, e := strconv.Atoi(v)
		if e != nil || n < 1 || n > 200 {
			httpx.Fail(w, 400, "BAD_REQUEST", "limit must be 1..200", nil)
			return
		}
		limit = n
	}
	if v := r.URL.Query().Get("offset"); v != "" {
		n, e := strconv.Atoi(v)
		if e != nil || n < 0 {
			httpx.Fail(w, 400, "BAD_REQUEST", "offset invalid", nil)
			return
		}
		offset = n
	}
	args = append(args, limit, offset)
	q += fmt.Sprintf(` ORDER BY name LIMIT $%d OFFSET $%d`, len(args)-1, len(args))
	rows, err := s.pool.Query(r.Context(), q, args...)
	if err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer rows.Close()
	list := []map[string]any{}
	for rows.Next() {
		var id, bid uuid.UUID
		var name, address, phone string
		var active bool
		var photoID *uuid.UUID
		var latitude, longitude *float64
		if err := rows.Scan(&id, &name, &address, &phone, &bid, &active, &photoID, &latitude, &longitude); err != nil {
			httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
			return
		}
		list = append(list, map[string]any{"id": id, "name": name, "address": address, "phone": phone, "branchId": bid, "isActive": active, "photoFileId": photoID, "latitude": latitude, "longitude": longitude})
	}
	if err := rows.Err(); err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	httpx.JSON(w, 200, list, nil)
}

func (s *Server) setCustomerActive(active bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		uc := s.user(r)
		id := chi.URLParam(r, "id")
		tag, err := s.pool.Exec(r.Context(), `UPDATE customers SET is_active=$2,updated_at=now() WHERE id=$1 AND ($3::uuid IS NULL OR branch_id=$3)`, id, active, branchScopeValue(uc))
		if err != nil {
			httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
			return
		}
		if tag.RowsAffected() == 0 {
			httpx.Fail(w, http.StatusNotFound, "NOT_FOUND", "pelanggan tidak ditemukan pada cakupan akun", nil)
			return
		}
		action := "customer.deactivate"
		if active {
			action = "customer.activate"
		}
		s.audit(r.Context(), uc, action, "customer", id, map[string]any{"isActive": active})
		httpx.JSON(w, http.StatusOK, map[string]bool{"isActive": active}, nil)
	}
}

func (s *Server) searchCustomers(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query().Get("q")
	uc := s.user(r)
	sql := `SELECT id, name, phone FROM customers WHERE is_active AND (name ILIKE $1 OR phone ILIKE $1)`
	args := []any{"%" + q + "%"}
	if uc.RoleCode != "CENTRAL" {
		if uc.BranchID == nil {
			httpx.Fail(w, 403, "FORBIDDEN", "branch context required", nil)
			return
		}
		sql += ` AND branch_id=$2`
		args = append(args, *uc.BranchID)
	}
	rows, err := s.pool.Query(r.Context(), sql, args...)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer rows.Close()
	list := []map[string]any{}
	for rows.Next() {
		var id uuid.UUID
		var name, phone string
		if err := rows.Scan(&id, &name, &phone); err != nil {
			httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
			return
		}
		list = append(list, map[string]any{"id": id, "name": name, "phone": phone})
	}
	if err := rows.Err(); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	httpx.JSON(w, http.StatusOK, list, nil)
}

func (s *Server) createCustomer(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	var body struct {
		Name        string    `json:"name"`
		Address     string    `json:"address"`
		Phone       string    `json:"phone"`
		Latitude    float64   `json:"latitude"`
		Longitude   float64   `json:"longitude"`
		PhotoFileID uuid.UUID `json:"photoFileId"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.Name == "" || body.Address == "" || body.Phone == "" || body.PhotoFileID == uuid.Nil || body.Latitude < -90 || body.Latitude > 90 || body.Longitude < -180 || body.Longitude > 180 {
		httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "data pelanggan wajib lengkap", nil)
		return
	}
	if uc.BranchID == nil {
		httpx.Fail(w, http.StatusBadRequest, "BRANCH_REQUIRED", "cabang wajib", nil)
		return
	}
	var photoOK bool
	if err := s.pool.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM files WHERE id=$1 AND uploaded_by=$2 AND mime_type LIKE 'image/%')`, body.PhotoFileID, uc.UserID).Scan(&photoOK); err != nil || !photoOK {
		httpx.Fail(w, http.StatusBadRequest, "PHOTO_REQUIRED", "foto pelanggan harus diunggah oleh pengguna ini", nil)
		return
	}
	var id uuid.UUID
	err := s.pool.QueryRow(r.Context(), `
		INSERT INTO customers (branch_id, name, address, phone, location,photo_file_id)
		VALUES ($1,$2,$3,$4, ST_SetSRID(ST_MakePoint($6,$5),4326)::geography,$7) RETURNING id
	`, *uc.BranchID, body.Name, body.Address, body.Phone, body.Latitude, body.Longitude, body.PhotoFileID).Scan(&id)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	s.audit(r.Context(), uc, "customer.create", "customer", id, map[string]any{"branchId": *uc.BranchID, "photoFileId": body.PhotoFileID})
	httpx.JSON(w, http.StatusCreated, map[string]any{"id": id}, nil)
}

func (s *Server) getCustomer(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if uc.RoleCode != "CENTRAL" && uc.BranchID == nil {
		httpx.Fail(w, http.StatusForbidden, "BRANCH_REQUIRED", "branch context required", nil)
		return
	}
	id := chi.URLParam(r, "id")
	var cid uuid.UUID
	var name, address, phone string
	var branchID uuid.UUID
	var photoID *uuid.UUID
	var latitude, longitude *float64
	err := s.pool.QueryRow(r.Context(), `SELECT id,name,address,phone,branch_id,photo_file_id,ST_Y(location::geometry),ST_X(location::geometry) FROM customers WHERE id=$1 AND ($2::uuid IS NULL OR branch_id=$2)`, id, branchScopeValue(uc)).Scan(&cid, &name, &address, &phone, &branchID, &photoID, &latitude, &longitude)
	if err != nil {
		httpx.Fail(w, 404, "NOT_FOUND", "pelanggan tidak ditemukan", nil)
		return
	}
	if cid == uuid.Nil {
		httpx.Fail(w, http.StatusNotFound, "NOT_FOUND", "pelanggan tidak ditemukan", nil)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"id": cid, "name": name, "address": address, "phone": phone, "branchId": branchID, "photoFileId": photoID, "latitude": latitude, "longitude": longitude}, nil)
}

func (s *Server) updateCustomer(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if uc.RoleCode != "CENTRAL" && uc.BranchID == nil {
		httpx.Fail(w, http.StatusForbidden, "BRANCH_REQUIRED", "branch context required", nil)
		return
	}
	id := chi.URLParam(r, "id")
	var body struct {
		Name        *string    `json:"name"`
		Address     *string    `json:"address"`
		Phone       *string    `json:"phone"`
		Latitude    *float64   `json:"latitude"`
		Longitude   *float64   `json:"longitude"`
		PhotoFileID *uuid.UUID `json:"photoFileId"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || (body.Latitude == nil) != (body.Longitude == nil) || (body.Latitude != nil && (*body.Latitude < -90 || *body.Latitude > 90 || *body.Longitude < -180 || *body.Longitude > 180)) {
		httpx.Fail(w, 400, "BAD_REQUEST", "invalid json", nil)
		return
	}
	if body.PhotoFileID != nil {
		var photoOK bool
		if err := s.pool.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM files WHERE id=$1 AND uploaded_by=$2 AND mime_type LIKE 'image/%')`, *body.PhotoFileID, uc.UserID).Scan(&photoOK); err != nil || !photoOK {
			httpx.Fail(w, http.StatusBadRequest, "INVALID_PHOTO", "foto harus dimiliki pengguna ini", nil)
			return
		}
	}
	tag, err := s.pool.Exec(r.Context(), `UPDATE customers SET name=COALESCE($2,name), address=COALESCE($3,address), phone=COALESCE($4,phone), photo_file_id=COALESCE($5,photo_file_id), location=CASE WHEN $6::float8 IS NULL THEN location ELSE ST_SetSRID(ST_MakePoint($7,$6),4326)::geography END, updated_at=now() WHERE id=$1 AND ($8::uuid IS NULL OR branch_id=$8)`, id, body.Name, body.Address, body.Phone, body.PhotoFileID, body.Latitude, body.Longitude, branchScopeValue(uc))
	if err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	if tag.RowsAffected() == 0 {
		httpx.Fail(w, 404, "NOT_FOUND", "pelanggan tidak ditemukan", nil)
		return
	}
	s.audit(r.Context(), uc, "customer.update", "customer", id, map[string]any{"photoFileId": body.PhotoFileID})
	s.getCustomer(w, r)
}

func (s *Server) transferCustomer(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if err := rbac.Require(uc, "customer.write"); err != nil || uc.RoleCode != "CENTRAL" {
		httpx.Fail(w, 403, "FORBIDDEN", "hanya Pusat", nil)
		return
	}
	var body struct {
		CustomerID uuid.UUID `json:"customerId"`
		ToBranchID uuid.UUID `json:"toBranchId"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.CustomerID == uuid.Nil || body.ToBranchID == uuid.Nil {
		httpx.Fail(w, 400, "BAD_REQUEST", "customerId dan toBranchId wajib", nil)
		return
	}
	err := inTransaction(r, s.pool, func(tx pgx.Tx) error {
		var from uuid.UUID
		if err := tx.QueryRow(r.Context(), `SELECT branch_id FROM customers WHERE id=$1 FOR UPDATE`, body.CustomerID).Scan(&from); err != nil {
			return err
		}
		var targetOK bool
		if err := tx.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM branches WHERE id=$1 AND is_active)`, body.ToBranchID).Scan(&targetOK); err != nil {
			return err
		}
		if !targetOK {
			return fmt.Errorf("target branch tidak ditemukan atau nonaktif")
		}
		var activeOrders int
		if err := tx.QueryRow(r.Context(), `
			SELECT COUNT(*) FROM partner_orders
			WHERE customer_id=$1 AND status IN ('submitted','assigned','claimed')
		`, body.CustomerID).Scan(&activeOrders); err != nil {
			return err
		}
		if activeOrders > 0 {
			return fmt.Errorf("pelanggan memiliki pesanan mitra aktif; transfer ditolak (kebijakan aktif menunggu keputusan Owner)")
		}
		_, err := tx.Exec(r.Context(), `UPDATE customers SET branch_id=$2,updated_at=now() WHERE id=$1`, body.CustomerID, body.ToBranchID)
		if err != nil {
			return err
		}
		_, err = tx.Exec(r.Context(), `INSERT INTO customer_branch_history(customer_id,from_branch_id,to_branch_id,moved_by) VALUES($1,$2,$3,$4)`, body.CustomerID, from, body.ToBranchID, uc.UserID)
		return err
	})
	if err != nil {
		httpx.Fail(w, 400, "TRANSFER_FAILED", err.Error(), nil)
		return
	}
	s.audit(r.Context(), uc, "customer.transfer", "customer", body.CustomerID, map[string]any{"toBranchId": body.ToBranchID})
	httpx.JSON(w, 200, map[string]string{"status": "transferred"}, nil)
}

func (s *Server) checkIn(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	var body struct {
		CustomerID    uuid.UUID `json:"customerId"`
		Latitude      float64   `json:"latitude"`
		Longitude     float64   `json:"longitude"`
		GPSWarnReason *string   `json:"gpsWarningReason"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.CustomerID == uuid.Nil || body.Latitude < -90 || body.Latitude > 90 || body.Longitude < -180 || body.Longitude > 180 {
		httpx.Fail(w, 400, "BAD_REQUEST", "koordinat dan pelanggan tidak valid", nil)
		return
	}
	if uc.BranchID == nil {
		httpx.Fail(w, 400, "BRANCH_REQUIRED", "cabang wajib", nil)
		return
	}
	var radiusMeters, distanceMeters float64
	if err := s.pool.QueryRow(r.Context(), `SELECT (value->>'radiusMeters')::float8 FROM system_settings WHERE key='gps_validation_radius'`).Scan(&radiusMeters); err != nil || radiusMeters <= 0 {
		httpx.Fail(w, http.StatusServiceUnavailable, "GPS_RADIUS_NOT_CONFIGURED", "Pusat harus mengonfigurasi radius validasi GPS", nil)
		return
	}
	if err := s.pool.QueryRow(r.Context(), `SELECT ST_Distance(location,ST_SetSRID(ST_MakePoint($2,$3),4326)::geography) FROM customers WHERE id=$1 AND branch_id=$4 AND is_active AND location IS NOT NULL`, body.CustomerID, body.Longitude, body.Latitude, *uc.BranchID).Scan(&distanceMeters); err != nil {
		httpx.Fail(w, http.StatusBadRequest, "CUSTOMER_LOCATION_REQUIRED", "pelanggan aktif dengan lokasi GPS tidak ditemukan pada cabang ini", nil)
		return
	}
	warning := distanceMeters > radiusMeters
	var reason *string
	if warning {
		if body.GPSWarnReason == nil || strings.TrimSpace(*body.GPSWarnReason) == "" {
			httpx.Fail(w, http.StatusBadRequest, "GPS_REASON_REQUIRED", "alasan wajib diisi untuk check-in di luar radius; kunjungan tetap dapat dilanjutkan", map[string]any{"warning": true, "distanceMeters": distanceMeters, "radiusMeters": radiusMeters})
			return
		}
		trimmed := strings.TrimSpace(*body.GPSWarnReason)
		reason = &trimmed
	}
	var vid uuid.UUID
	err := s.pool.QueryRow(r.Context(), `INSERT INTO visits(customer_id,sales_employee_id,branch_id,check_in_at,check_in_location,gps_warning_reason) SELECT $1,e.id,$2,now(),ST_SetSRID(ST_MakePoint($4,$3),4326)::geography,$5 FROM employees e JOIN customers c ON c.id=$1 AND c.branch_id=$2 WHERE e.user_id=$6 AND e.branch_id=$2 RETURNING id`, body.CustomerID, *uc.BranchID, body.Latitude, body.Longitude, reason, uc.UserID).Scan(&vid)
	if err != nil {
		httpx.Fail(w, 400, "CHECK_IN_FAILED", err.Error(), nil)
		return
	}
	httpx.JSON(w, 201, map[string]any{"id": vid, "gpsWarning": warning, "distanceMeters": distanceMeters, "radiusMeters": radiusMeters}, nil)
}
func (s *Server) checkOut(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	var body struct {
		VisitID       uuid.UUID `json:"visitId"`
		NoOrderReason string    `json:"noOrderReason"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.VisitID == uuid.Nil {
		httpx.Fail(w, 400, "BAD_REQUEST", "visitId wajib", nil)
		return
	}
	var empID uuid.UUID
	if err := s.pool.QueryRow(r.Context(), `SELECT id FROM employees WHERE user_id=$1`, uc.UserID).Scan(&empID); err != nil {
		httpx.Fail(w, 403, "FORBIDDEN", "karyawan tidak ditemukan", nil)
		return
	}
	tx, err := s.pool.Begin(r.Context())
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer tx.Rollback(r.Context())
	var customerID uuid.UUID
	var checkInAt *time.Time
	if err := tx.QueryRow(r.Context(), `SELECT customer_id,check_in_at FROM visits WHERE id=$1 AND sales_employee_id=$2 AND branch_id=$3 AND check_out_at IS NULL FOR UPDATE`, body.VisitID, empID, uc.BranchID).Scan(&customerID, &checkInAt); err != nil {
		httpx.Fail(w, 404, "NOT_FOUND", "kunjungan aktif tidak ditemukan", nil)
		return
	}
	var hasSale bool
	if err := tx.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM sales_transactions WHERE customer_id=$1 AND sales_employee_id=$2 AND branch_id=$3 AND status IN ('pending_verification','verified','finalized') AND transaction_at >= COALESCE($4,created_at))`, customerID, empID, uc.BranchID, checkInAt).Scan(&hasSale); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	status, savedReason, completionErr := visitCompletion(hasSale, body.NoOrderReason)
	if completionErr != nil {
		code := "BAD_REQUEST"
		if errors.Is(completionErr, errNoOrderReasonRequired) {
			code = "NO_ORDER_REASON_REQUIRED"
		}
		httpx.Fail(w, http.StatusBadRequest, code, completionErr.Error(), nil)
		return
	}
	if _, err := tx.Exec(r.Context(), `UPDATE visits SET check_out_at=now(),no_order_reason=$2 WHERE id=$1`, body.VisitID, savedReason); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	if err := tx.Commit(r.Context()); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]string{"status": status}, nil)
}

func (s *Server) createSalesTransaction(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	idem := r.Header.Get("Idempotency-Key")
	if idem == "" {
		httpx.Fail(w, 400, "IDEMPOTENCY_REQUIRED", "Idempotency-Key wajib", nil)
		return
	}
	if idem != "" {
		var existing uuid.UUID
		if err := s.pool.QueryRow(r.Context(), `SELECT id FROM sales_transactions WHERE idempotency_key=$1 AND sales_employee_id IN (SELECT id FROM employees WHERE user_id=$2)`, idem, uc.UserID).Scan(&existing); err == nil {
			httpx.JSON(w, 200, map[string]any{"id": existing, "deduplicated": true}, nil)
			return
		}
	}
	var body salePayload
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "invalid json", nil)
		return
	}
	if uc.BranchID == nil {
		httpx.Fail(w, http.StatusBadRequest, "BRANCH_REQUIRED", "cabang wajib", nil)
		return
	}
	res, err := s.insertSale(r.Context(), uc, *uc.BranchID, body, idem)
	if err != nil {
		httpx.Fail(w, http.StatusBadRequest, "TX_FAILED", err.Error(), nil)
		return
	}
	httpx.JSON(w, http.StatusCreated, res, nil)
}

func nullIfEmpty(s string) any {
	if s == "" {
		return nil
	}
	return s
}

func (s *Server) listSalesTransactions(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	q := `SELECT st.id,st.transaction_number,st.status,st.subtotal,st.transaction_at,st.sales_employee_id,c.name
		FROM sales_transactions st LEFT JOIN customers c ON c.id=st.customer_id WHERE 1=1`
	args := []any{}
	if isSalesOperator(uc) {
		if uc.BranchID == nil {
			httpx.Fail(w, http.StatusForbidden, "BRANCH_REQUIRED", "branch context required", nil)
			return
		}
		q += ` AND st.branch_id=$1`
		args = append(args, *uc.BranchID)
		q += ` AND st.sales_employee_id=(SELECT id FROM employees WHERE user_id=$2)`
		args = append(args, uc.UserID)
	} else if uc.RoleCode != "CENTRAL" {
		if uc.BranchID == nil {
			httpx.Fail(w, 403, "FORBIDDEN", "branch context required", nil)
			return
		}
		q += ` AND st.branch_id=$1`
		args = append(args, *uc.BranchID)
	}
	rows, err := s.pool.Query(r.Context(), q+` ORDER BY transaction_at DESC LIMIT 200`, args...)
	if err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer rows.Close()
	out := []map[string]any{}
	for rows.Next() {
		var id, emp uuid.UUID
		var num, status string
		var customerName *string
		var amount int64
		var at time.Time
		if err := rows.Scan(&id, &num, &status, &amount, &at, &emp, &customerName); err != nil {
			httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
			return
		}
		out = append(out, map[string]any{"id": id, "transactionNumber": num, "status": status, "subtotal": amount, "transactionAt": at, "customerName": customerName})
	}
	httpx.JSON(w, 200, out, nil)
}

func (s *Server) getSalesTransaction(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if uc.RoleCode != "CENTRAL" && uc.BranchID == nil {
		httpx.Fail(w, http.StatusForbidden, "BRANCH_REQUIRED", "branch context required", nil)
		return
	}
	id := chi.URLParam(r, "id")
	var tid, empID, bid uuid.UUID
	var num, status, transactionType string
	var subtotal int64
	var transactionAt time.Time
	var customerID *uuid.UUID
	var customerName *string
	var err error
	if isSalesOperator(uc) {
		err = s.pool.QueryRow(r.Context(), `SELECT st.id,st.transaction_number,st.status,st.subtotal,st.sales_employee_id,st.branch_id,st.customer_id,c.name,st.transaction_type,st.transaction_at FROM sales_transactions st LEFT JOIN customers c ON c.id=st.customer_id WHERE st.id=$1 AND st.sales_employee_id=(SELECT id FROM employees WHERE user_id=$2) AND st.branch_id=$3`, id, uc.UserID, uc.BranchID).Scan(&tid, &num, &status, &subtotal, &empID, &bid, &customerID, &customerName, &transactionType, &transactionAt)
	} else if uc.RoleCode != "CENTRAL" {
		err = s.pool.QueryRow(r.Context(), `SELECT st.id,st.transaction_number,st.status,st.subtotal,st.sales_employee_id,st.branch_id,st.customer_id,c.name,st.transaction_type,st.transaction_at FROM sales_transactions st LEFT JOIN customers c ON c.id=st.customer_id WHERE st.id=$1 AND st.branch_id=$2`, id, uc.BranchID).Scan(&tid, &num, &status, &subtotal, &empID, &bid, &customerID, &customerName, &transactionType, &transactionAt)
	} else {
		err = s.pool.QueryRow(r.Context(), `SELECT st.id,st.transaction_number,st.status,st.subtotal,st.sales_employee_id,st.branch_id,st.customer_id,c.name,st.transaction_type,st.transaction_at FROM sales_transactions st LEFT JOIN customers c ON c.id=st.customer_id WHERE st.id=$1`, id).Scan(&tid, &num, &status, &subtotal, &empID, &bid, &customerID, &customerName, &transactionType, &transactionAt)
	}
	if err != nil {
		httpx.Fail(w, 404, "NOT_FOUND", "transaksi tidak ditemukan", nil)
		return
	}
	rows, err := s.pool.Query(r.Context(), `SELECT id,payment_method,amount,attachment_file_id,paid_at FROM sales_transaction_payments WHERE transaction_id=$1 ORDER BY paid_at,id`, tid)
	if err != nil {
		httpx.Fail(w, 500, "PAYMENT_READ_FAILED", err.Error(), nil)
		return
	}
	defer rows.Close()
	payments := []map[string]any{}
	for rows.Next() {
		var paymentID uuid.UUID
		var method string
		var amount int64
		var attachmentID *uuid.UUID
		var paidAt time.Time
		if err := rows.Scan(&paymentID, &method, &amount, &attachmentID, &paidAt); err != nil {
			httpx.Fail(w, 500, "PAYMENT_READ_FAILED", err.Error(), nil)
			return
		}
		payments = append(payments, map[string]any{"id": paymentID, "method": method, "amount": amount, "attachmentFileId": attachmentID, "paidAt": paidAt})
	}
	if err := rows.Err(); err != nil {
		httpx.Fail(w, 500, "PAYMENT_READ_FAILED", err.Error(), nil)
		return
	}
	rows.Close()
	itemRows, err := s.pool.Query(r.Context(), `SELECT i.product_id,p.sku,p.name,i.qty_pcs,i.unit_price_pcs,i.line_total FROM sales_transaction_items i JOIN products p ON p.id=i.product_id WHERE i.transaction_id=$1 ORDER BY i.id`, tid)
	if err != nil {
		httpx.Fail(w, 500, "ITEM_READ_FAILED", err.Error(), nil)
		return
	}
	items := []map[string]any{}
	for itemRows.Next() {
		var productID uuid.UUID
		var sku, name string
		var qty int
		var unitPrice, lineTotal int64
		if err := itemRows.Scan(&productID, &sku, &name, &qty, &unitPrice, &lineTotal); err != nil {
			itemRows.Close()
			httpx.Fail(w, 500, "ITEM_READ_FAILED", err.Error(), nil)
			return
		}
		items = append(items, map[string]any{"productId": productID, "sku": sku, "productName": name, "qtyPcs": qty, "unitPricePcs": unitPrice, "lineTotal": lineTotal})
	}
	if err := itemRows.Err(); err != nil {
		itemRows.Close()
		httpx.Fail(w, 500, "ITEM_READ_FAILED", err.Error(), nil)
		return
	}
	itemRows.Close()
	httpx.JSON(w, 200, map[string]any{"id": tid, "transactionNumber": num, "status": status, "subtotal": subtotal, "transactionAt": transactionAt, "customerId": customerID, "customerName": customerName, "transactionType": transactionType, "items": items, "payments": payments}, nil)
}
func (s *Server) patchSalesTransaction(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	id := chi.URLParam(r, "id")
	if uc.BranchID == nil {
		httpx.Fail(w, http.StatusForbidden, "BRANCH_REQUIRED", "branch context required", nil)
		return
	}
	var empID uuid.UUID
	if err := s.pool.QueryRow(r.Context(), `SELECT id FROM employees WHERE user_id=$1 AND branch_id=$2 AND is_active`, uc.UserID, *uc.BranchID).Scan(&empID); err != nil {
		httpx.Fail(w, 403, "FORBIDDEN", "karyawan tidak ditemukan", nil)
		return
	}
	var body struct {
		CustomerID      *uuid.UUID    `json:"customerId"`
		TransactionType *string       `json:"transactionType"`
		Items           []saleItem    `json:"items"`
		Payments        []salePayment `json:"payments"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil && err.Error() != "EOF" {
		httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "invalid transaction revision", nil)
		return
	}
	if len(body.Items) == 0 && len(body.Payments) == 0 && body.TransactionType == nil {
		tag, err := s.pool.Exec(r.Context(), `UPDATE sales_transactions SET verified_at=NULL,verified_by=NULL,status='draft',version=version+1,updated_at=now() WHERE id=$1 AND sales_employee_id=$2 AND branch_id=$3 AND finalized_at IS NULL AND status IN ('draft','pending_verification')`, id, empID, *uc.BranchID)
		if err != nil {
			httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
			return
		}
		if tag.RowsAffected() == 0 {
			httpx.Fail(w, 409, "NOT_EDITABLE", "transaksi tidak ditemukan atau sudah final", nil)
			return
		}
		s.audit(r.Context(), uc, "sales_transaction.reopen", "sales_transaction", id, nil)
		httpx.JSON(w, 200, map[string]string{"status": "draft"}, nil)
		return
	}
	if len(body.Items) == 0 || len(body.Payments) == 0 {
		httpx.Fail(w, 400, "BAD_REQUEST", "items dan payments wajib dikirim bersama saat revisi transaksi", nil)
		return
	}
	tx, err := s.pool.Begin(r.Context())
	if err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	var branchID uuid.UUID
	var oldType string
	var salesSource string
	var manifestID *uuid.UUID
	var transactionAt time.Time
	if err := tx.QueryRow(r.Context(), `SELECT branch_id,transaction_type,sales_manifest_id,transaction_at,sales_source FROM sales_transactions WHERE id=$1 AND sales_employee_id=$2 AND branch_id=$3 AND finalized_at IS NULL AND status IN ('draft','pending_verification') FOR UPDATE`, id, empID, *uc.BranchID).Scan(&branchID, &oldType, &manifestID, &transactionAt, &salesSource); err != nil {
		httpx.Fail(w, 409, "NOT_EDITABLE", "transaksi tidak ditemukan atau sudah final", nil)
		return
	}
	if salesSource == "retail" {
		if body.CustomerID != nil {
			httpx.Fail(w, 400, "BAD_REQUEST", "penjualan retail tidak dapat dihubungkan ke pelanggan toko", nil)
			return
		}
	} else {
		var customerOK bool
		if body.CustomerID == nil || tx.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM customers WHERE id=$1 AND branch_id=$2 AND is_active)`, *body.CustomerID, branchID).Scan(&customerOK) != nil || !customerOK {
			httpx.Fail(w, 400, "BAD_REQUEST", "pelanggan aktif tidak ditemukan pada cabang", nil)
			return
		}
	}
	typeCode := oldType
	if body.TransactionType != nil {
		typeCode = *body.TransactionType
	}
	if typeCode != "canvassing" && typeCode != "taking_order" && typeCode != "mitra_realization" {
		httpx.Fail(w, 400, "BAD_REQUEST", "jenis transaksi tidak valid", nil)
		return
	}
	oldQty := map[uuid.UUID]int{}
	rows, err := tx.Query(r.Context(), `SELECT product_id,SUM(qty_pcs)::int FROM sales_transaction_items WHERE transaction_id=$1 GROUP BY product_id`, id)
	if err != nil {
		httpx.Fail(w, 500, "REVISION_FAILED", err.Error(), nil)
		return
	}
	for rows.Next() {
		var productID uuid.UUID
		var qty int
		if err := rows.Scan(&productID, &qty); err != nil {
			rows.Close()
			httpx.Fail(w, 500, "REVISION_FAILED", err.Error(), nil)
			return
		}
		oldQty[productID] = qty
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		httpx.Fail(w, 500, "REVISION_FAILED", err.Error(), nil)
		return
	}
	rows.Close()
	newQty := map[uuid.UUID]int{}
	linePrices := make([]int64, len(body.Items))
	var subtotal int64
	for index, item := range body.Items {
		if item.ProductID == uuid.Nil || item.QtyPCS <= 0 || newQty[item.ProductID] > math.MaxInt-item.QtyPCS {
			httpx.Fail(w, 400, "BAD_REQUEST", "produk dan kuantitas tidak valid", nil)
			return
		}
		newQty[item.ProductID] += item.QtyPCS
		var price int64
		if err := tx.QueryRow(r.Context(), `
			SELECT pp.price_pcs FROM product_prices pp
			JOIN products p ON p.id=pp.product_id AND p.is_active
			JOIN price_versions pv ON pv.id=pp.price_version_id
			WHERE pp.product_id=$1 AND pv.effective_at<=$2
			ORDER BY pv.effective_at DESC,pv.created_at DESC,pv.id DESC
			LIMIT 1`, item.ProductID, transactionAt).Scan(&price); err != nil || price <= 0 {
			httpx.Fail(w, 400, "PRICE_VERSION_ITEM_MISSING", "produk tidak memiliki harga efektif pada waktu transaksi", nil)
			return
		}
		if int64(item.QtyPCS) > math.MaxInt64/price || subtotal > math.MaxInt64-int64(item.QtyPCS)*price {
			httpx.Fail(w, 400, "BAD_REQUEST", "nilai transaksi melampaui batas", nil)
			return
		}
		linePrices[index] = price
		subtotal += int64(item.QtyPCS) * price
	}
	var paid int64
	for _, payment := range body.Payments {
		if payment.Amount <= 0 || (payment.Method != "cash" && payment.Method != "bank_transfer") || paid > math.MaxInt64-payment.Amount {
			httpx.Fail(w, 400, "BAD_REQUEST", "pembayaran tidak valid", nil)
			return
		}
		paid += payment.Amount
		if payment.AttachmentFileID != nil {
			var allowed bool
			if err := tx.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM files WHERE id=$1 AND uploaded_by=$2 AND mime_type LIKE 'image/%')`, *payment.AttachmentFileID, uc.UserID).Scan(&allowed); err != nil || !allowed {
				httpx.Fail(w, 400, "INVALID_PAYMENT_PROOF", "bukti pembayaran harus foto milik pengguna ini", nil)
				return
			}
		}
	}
	if paid != subtotal {
		httpx.Fail(w, 400, "PAYMENT_TOTAL_MISMATCH", "pembayaran harus sama persis dengan total transaksi", nil)
		return
	}
	if manifestID != nil {
		var manifestEmployee uuid.UUID
		var manifestState string
		if err := tx.QueryRow(r.Context(), `SELECT sales_employee_id,status FROM sales_manifests WHERE id=$1 AND branch_id=$2 FOR UPDATE`, *manifestID, branchID).Scan(&manifestEmployee, &manifestState); err != nil || manifestEmployee != empID || manifestState != "open" {
			httpx.Fail(w, 409, "MANIFEST_STATE", "manifest terkait tidak lagi terbuka", nil)
			return
		}
		for productID, qty := range newQty {
			var available int
			if err := tx.QueryRow(r.Context(), `SELECT i.carry_qty_pcs+i.addition_qty_pcs-COALESCE((SELECT SUM(sti.qty_pcs)::int FROM sales_transactions st JOIN sales_transaction_items sti ON sti.transaction_id=st.id WHERE st.sales_manifest_id=i.manifest_id AND sti.product_id=i.product_id AND st.id<>$3),0) FROM sales_manifest_items i WHERE i.manifest_id=$1 AND i.product_id=$2 FOR UPDATE OF i`, *manifestID, productID, id).Scan(&available); err != nil || qty > available {
				httpx.Fail(w, 409, "MANIFEST_QUANTITY_EXCEEDED", "kuantitas revisi melebihi sisa manifest", nil)
				return
			}
		}
	}
	for productID := range unionProductIDs(oldQty, newQty) {
		delta := oldQty[productID] - newQty[productID]
		if delta == 0 {
			continue
		}
		tid, _ := uuid.Parse(id)
		if err := inventory.ApplyMovement(r.Context(), tx, branchID, productID, delta, "sales_transaction_revision", "sales_transaction", &tid, &uc.UserID); err != nil {
			httpx.Fail(w, 409, "REVISION_STOCK_FAILED", err.Error(), nil)
			return
		}
	}
	if _, err := tx.Exec(r.Context(), `DELETE FROM sales_transaction_items WHERE transaction_id=$1`, id); err != nil {
		httpx.Fail(w, 500, "REVISION_FAILED", err.Error(), nil)
		return
	}
	for index, item := range body.Items {
		line := int64(item.QtyPCS) * linePrices[index]
		if _, err := tx.Exec(r.Context(), `INSERT INTO sales_transaction_items(transaction_id,product_id,qty_pcs,unit_price_pcs,line_total) VALUES($1,$2,$3,$4,$5)`, id, item.ProductID, item.QtyPCS, linePrices[index], line); err != nil {
			httpx.Fail(w, 500, "REVISION_FAILED", err.Error(), nil)
			return
		}
	}
	if _, err := tx.Exec(r.Context(), `DELETE FROM sales_transaction_payments WHERE transaction_id=$1`, id); err != nil {
		httpx.Fail(w, 500, "REVISION_FAILED", err.Error(), nil)
		return
	}
	for _, payment := range body.Payments {
		if _, err := tx.Exec(r.Context(), `INSERT INTO sales_transaction_payments(transaction_id,payment_method,amount,attachment_file_id) VALUES($1,$2,$3,$4)`, id, payment.Method, payment.Amount, payment.AttachmentFileID); err != nil {
			httpx.Fail(w, 500, "REVISION_FAILED", err.Error(), nil)
			return
		}
	}
	if _, err := tx.Exec(r.Context(), `UPDATE sales_transactions SET customer_id=$2,transaction_type=$3,subtotal=$4,verified_at=NULL,verified_by=NULL,status='pending_verification',version=version+1,updated_at=now() WHERE id=$1`, id, body.CustomerID, typeCode, subtotal); err != nil {
		httpx.Fail(w, 500, "REVISION_FAILED", err.Error(), nil)
		return
	}
	if err := tx.Commit(r.Context()); err != nil {
		httpx.Fail(w, 500, "REVISION_FAILED", err.Error(), nil)
		return
	}
	s.audit(r.Context(), uc, "sales_transaction.revise", "sales_transaction", id, map[string]any{"subtotal": subtotal, "itemCount": len(body.Items)})
	httpx.JSON(w, 200, map[string]any{"status": "pending_verification", "subtotal": subtotal}, nil)
}

func (s *Server) listPartnerOrders(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	query := `SELECT id,order_number,status,submitted_at,assigned_to FROM partner_orders WHERE 1=1`
	args := []any{}
	if uc.RoleCode == "PARTNER" {
		query += ` AND customer_id=(SELECT customer_id FROM partner_accounts WHERE user_id=$1)`
		args = append(args, uc.UserID)
	} else if uc.RoleCode != "CENTRAL" {
		if uc.BranchID == nil {
			httpx.Fail(w, http.StatusForbidden, "BRANCH_REQUIRED", "branch context required", nil)
			return
		}
		query += ` AND branch_id=$1`
		args = append(args, *uc.BranchID)
	}
	rows, err := s.pool.Query(r.Context(), query+` ORDER BY submitted_at DESC LIMIT 50`, args...)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "ORDERS_READ_FAILED", err.Error(), nil)
		return
	}
	defer rows.Close()
	list := []map[string]any{}
	for rows.Next() {
		var id uuid.UUID
		var num, status string
		var at time.Time
		var assignedTo *uuid.UUID
		if err := rows.Scan(&id, &num, &status, &at, &assignedTo); err != nil {
			httpx.Fail(w, http.StatusInternalServerError, "ORDERS_READ_FAILED", err.Error(), nil)
			return
		}
		list = append(list, map[string]any{"id": id, "orderNumber": num, "status": status, "submittedAt": at, "assignedTo": assignedTo})
	}
	if err := rows.Err(); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "ORDERS_READ_FAILED", err.Error(), nil)
		return
	}
	httpx.JSON(w, http.StatusOK, list, nil)
}

func (s *Server) createPartnerOrder(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if uc.RoleCode != "PARTNER" {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "order hanya dibuat akun Mitra", nil)
		return
	}
	var body struct {
		Items []struct {
			ProductID  uuid.UUID `json:"productId"`
			QtyPCS     int       `json:"qtyPcs"`
			QtyCartons int       `json:"qtyCartons"`
		} `json:"items"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || len(body.Items) == 0 {
		httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "items wajib", nil)
		return
	}
	if len(body.Items) > 200 {
		httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "maksimal 200 item", nil)
		return
	}
	num := fmt.Sprintf("PO-%d", time.Now().UnixNano())
	var oid uuid.UUID
	err := inventory.WithTx(r.Context(), s.pool, func(tx pgx.Tx) error {
		var customerID, branchID uuid.UUID
		if err := tx.QueryRow(r.Context(), `SELECT pa.customer_id,c.branch_id FROM partner_accounts pa JOIN customers c ON c.id=pa.customer_id AND c.is_active WHERE pa.user_id=$1`, uc.UserID).Scan(&customerID, &branchID); err != nil {
			return fmt.Errorf("akun Mitra belum terhubung ke pelanggan aktif")
		}
		if err := tx.QueryRow(r.Context(), `INSERT INTO partner_orders(order_number,customer_id,branch_id,status) VALUES($1,$2,$3,'submitted') RETURNING id`, num, customerID, branchID).Scan(&oid); err != nil {
			return err
		}
		seen := map[uuid.UUID]bool{}
		for _, it := range body.Items {
			if it.ProductID == uuid.Nil || it.QtyPCS <= 0 || seen[it.ProductID] {
				return fmt.Errorf("produk, kuantitas atau item duplikat tidak valid")
			}
			seen[it.ProductID] = true
			var active bool
			var pcsPerCarton int
			if err := tx.QueryRow(r.Context(), `SELECT is_active,pcs_per_carton FROM products WHERE id=$1`, it.ProductID).Scan(&active, &pcsPerCarton); err != nil || !active {
				return fmt.Errorf("produk tidak ditemukan atau tidak aktif")
			}
			if it.QtyCartons < 0 || it.QtyPCS <= 0 || (it.QtyCartons > 0 && (int64(it.QtyCartons) > math.MaxInt64/int64(pcsPerCarton) || int64(it.QtyCartons)*int64(pcsPerCarton) != int64(it.QtyPCS))) {
				return fmt.Errorf("jumlah karton dan PCS tidak sesuai konversi produk")
			}
			var pricePCS, priceCarton int64
			if err := tx.QueryRow(r.Context(), `
				SELECT pp.price_pcs,pp.price_carton
				FROM product_prices pp
				JOIN price_versions pv ON pv.id=pp.price_version_id
				WHERE pp.product_id=$1 AND pv.effective_at<=now()
			ORDER BY pv.effective_at DESC,pv.created_at DESC,pv.id DESC
				LIMIT 1`, it.ProductID).Scan(&pricePCS, &priceCarton); err != nil || pricePCS <= 0 || priceCarton <= 0 {
				return fmt.Errorf("harga produk tidak ditemukan")
			}
			lineTotal := int64(it.QtyCartons) * priceCarton
			if it.QtyCartons == 0 {
				lineTotal = int64(it.QtyPCS) * pricePCS
			}
			if _, err := tx.Exec(r.Context(), `INSERT INTO partner_order_items(order_id,product_id,qty_pcs,qty_cartons,price_pcs,price_carton,line_total) VALUES($1,$2,$3,$4,$5,$6,$7)`, oid, it.ProductID, it.QtyPCS, it.QtyCartons, pricePCS, priceCarton, lineTotal); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		httpx.Fail(w, http.StatusBadRequest, "ORDER_CREATE_FAILED", err.Error(), nil)
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]any{"id": oid, "orderNumber": num}, nil)
}

func (s *Server) claimPartnerOrder(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if uc.RoleCode != "SALES" {
		httpx.Fail(w, 403, "FORBIDDEN", "klaim hanya Sales", nil)
		return
	}
	oid := chi.URLParam(r, "id")
	var empID uuid.UUID
	if err := s.pool.QueryRow(r.Context(), `SELECT id FROM employees WHERE user_id=$1 AND branch_id=$2 AND is_active`, uc.UserID, uc.BranchID).Scan(&empID); err != nil {
		httpx.Fail(w, 403, "FORBIDDEN", "karyawan aktif tidak ditemukan", nil)
		return
	}
	res, err := s.pool.Exec(r.Context(), `
		UPDATE partner_orders SET claimed_by=$2, status='claimed'
		WHERE id=$1 AND status='submitted' AND branch_id=$3 AND claimed_by IS NULL
	`, oid, empID, uc.BranchID)
	if err != nil || res.RowsAffected() == 0 {
		httpx.Fail(w, http.StatusConflict, "CLAIM_FAILED", "order tidak dapat diambil", nil)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]string{"status": "claimed"}, nil)
}

func (s *Server) realizePartnerOrder(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if uc.RoleCode != "SALES" && uc.RoleCode != "BRANCH_ADMIN" && uc.RoleCode != "BRANCH_OWNER" && uc.RoleCode != "CENTRAL" {
		httpx.Fail(w, 403, "FORBIDDEN", "tidak diizinkan merealisasikan order", nil)
		return
	}
	oid := chi.URLParam(r, "id")
	var body struct {
		Payments []salePayment `json:"payments"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		httpx.Fail(w, 400, "BAD_REQUEST", "invalid json", nil)
		return
	}
	tx, err := s.pool.Begin(r.Context())
	if err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	var cid, bid uuid.UUID
	var status string
	var claimed, assignedTo, priorTransaction *uuid.UUID
	if err = tx.QueryRow(r.Context(), `SELECT customer_id,branch_id,status,claimed_by,assigned_to,realized_transaction_id FROM partner_orders WHERE id=$1 FOR UPDATE`, oid).Scan(&cid, &bid, &status, &claimed, &assignedTo, &priorTransaction); err != nil {
		httpx.Fail(w, 409, "ORDER_STATE", "order harus ditugaskan atau diklaim", nil)
		return
	}
	if status == "realized" && priorTransaction != nil {
		if err = tx.Commit(r.Context()); err != nil {
			httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
			return
		}
		httpx.JSON(w, http.StatusOK, map[string]any{"orderId": oid, "transaction": map[string]any{"id": priorTransaction, "deduplicated": true}}, nil)
		return
	}
	if status != "claimed" && !(status == "assigned" && assignedTo != nil) {
		httpx.Fail(w, 409, "ORDER_STATE", "order harus ditugaskan atau diklaim", nil)
		return
	}
	if uc.RoleCode != "CENTRAL" && (uc.BranchID == nil || *uc.BranchID != bid) {
		httpx.Fail(w, 403, "FORBIDDEN", "order di luar cabang", nil)
		return
	}
	var emp uuid.UUID
	if err = tx.QueryRow(r.Context(), `SELECT id FROM employees WHERE user_id=$1 AND branch_id=$2 AND is_active`, uc.UserID, bid).Scan(&emp); err != nil {
		httpx.Fail(w, 403, "FORBIDDEN", "employee tidak ditemukan", nil)
		return
	}
	if uc.RoleCode == "SALES" && ((claimed != nil && *claimed != emp) || (assignedTo != nil && *assignedTo != emp)) {
		httpx.Fail(w, 403, "FORBIDDEN", "bukan order Anda", nil)
		return
	}
	if uc.RoleCode == "SALES" && status == "assigned" && assignedTo == nil {
		httpx.Fail(w, 409, "ORDER_STATE", "pesanan belum ditugaskan ke Sales ini", nil)
		return
	}
	rows, e := tx.Query(r.Context(), `SELECT product_id,qty_pcs,qty_cartons,line_total FROM partner_order_items WHERE order_id=$1`, oid)
	if e != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", e.Error(), nil)
		return
	}
	items := []saleItem{}
	for rows.Next() {
		var item saleItem
		if e = rows.Scan(&item.ProductID, &item.QtyPCS, &item.QtyCartons, &item.LineTotalOverride); e != nil {
			rows.Close()
			httpx.Fail(w, 500, "SERVER_ERROR", e.Error(), nil)
			return
		}
		items = append(items, item)
	}
	e = rows.Err()
	rows.Close()
	if e != nil || len(items) == 0 {
		httpx.Fail(w, 409, "ORDER_EMPTY", "order tidak memiliki item valid", nil)
		return
	}
	idem := "realize-" + oid
	payload := salePayload{CustomerID: cid, TransactionType: "mitra_realization", Items: items, Payments: body.Payments}
	res, err := s.insertSaleTx(r.Context(), tx, uc, bid, payload, idem)
	if err != nil {
		httpx.Fail(w, 400, "REALIZE_FAILED", err.Error(), nil)
		return
	}
	tid, _ := uuid.Parse(fmt.Sprint(res["id"]))
	tag, err := tx.Exec(r.Context(), `UPDATE partner_orders SET status='realized',realized_transaction_id=$2 WHERE id=$1 AND status=$3`, oid, tid, status)
	if err != nil || tag.RowsAffected() != 1 {
		httpx.Fail(w, 409, "REALIZE_STATE", "order tidak dapat ditandai realized", nil)
		return
	}
	if err = tx.Commit(r.Context()); err != nil {
		httpx.Fail(w, 500, "REALIZE_FAILED", err.Error(), nil)
		return
	}
	httpx.JSON(w, 201, map[string]any{"orderId": oid, "transaction": res}, nil)
}

func (s *Server) pendingVerifications(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	q := `SELECT id,transaction_number,subtotal,transaction_at FROM sales_transactions WHERE status='pending_verification'`
	args := []any{}
	if uc.RoleCode != "CENTRAL" {
		if uc.BranchID == nil {
			httpx.Fail(w, 403, "FORBIDDEN", "branch required", nil)
			return
		}
		q += ` AND branch_id=$1`
		args = append(args, *uc.BranchID)
	}
	rows, err := s.pool.Query(r.Context(), q+` ORDER BY transaction_at LIMIT 200`, args...)
	if err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer rows.Close()
	out := []map[string]any{}
	for rows.Next() {
		var id uuid.UUID
		var num string
		var total int64
		var at time.Time
		if err := rows.Scan(&id, &num, &total, &at); err != nil {
			httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
			return
		}
		out = append(out, map[string]any{"id": id, "transactionNumber": num, "subtotal": total, "transactionAt": at})
	}
	httpx.JSON(w, 200, out, nil)
}

func (s *Server) verifyTransaction(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if uc.RoleCode != "CENTRAL" && uc.BranchID == nil {
		httpx.Fail(w, http.StatusForbidden, "BRANCH_REQUIRED", "branch context required", nil)
		return
	}
	tag, err := s.pool.Exec(r.Context(), `UPDATE sales_transactions SET status='verified',verified_at=now(),verified_by=$2 WHERE id=$1 AND status='pending_verification' AND ($3::uuid IS NULL OR branch_id=$3)`, chi.URLParam(r, "id"), uc.UserID, uc.BranchID)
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

func (s *Server) closingPreview(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if uc.BranchID == nil {
		httpx.Fail(w, http.StatusBadRequest, "BRANCH_REQUIRED", "branch context required", nil)
		return
	}
	var body struct {
		ClosingDate string `json:"closingDate"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "invalid json", nil)
		return
	}
	dt := time.Now().Format("2006-01-02")
	if body.ClosingDate != "" {
		dt = body.ClosingDate
	}
	var draft, pending, verified, finalized int
	err := s.pool.QueryRow(r.Context(), `SELECT
		COUNT(*) FILTER (WHERE status='draft'),
		COUNT(*) FILTER (WHERE status='pending_verification'),
		COUNT(*) FILTER (WHERE status='verified'),
		COUNT(*) FILTER (WHERE status='finalized')
		FROM sales_transactions WHERE branch_id=$1 AND (transaction_at AT TIME ZONE 'Asia/Jakarta')::date=$2::date`, *uc.BranchID, dt).Scan(&draft, &pending, &verified, &finalized)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "CLOSING_PREVIEW_FAILED", err.Error(), nil)
		return
	}
	var closingFinalized bool
	if err := s.pool.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM daily_closings WHERE branch_id=$1 AND closing_date=$2::date AND status='finalized')`, *uc.BranchID, dt).Scan(&closingFinalized); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "CLOSING_PREVIEW_FAILED", err.Error(), nil)
		return
	}
	issues := []string{}
	if draft > 0 {
		issues = append(issues, fmt.Sprintf("%d transaksi masih draft", draft))
	}
	if pending > 0 {
		issues = append(issues, fmt.Sprintf("%d transaksi menunggu verifikasi", pending))
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"closingDate": dt, "draft": draft, "pendingVerification": pending, "verified": verified, "finalized": finalized, "closingFinalized": closingFinalized, "issues": issues, "ready": len(issues) == 0}, nil)
}

func (s *Server) closingFinalize(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if uc.BranchID == nil {
		httpx.Fail(w, 400, "BRANCH_REQUIRED", "cabang wajib", nil)
		return
	}
	var body struct {
		ClosingDate string `json:"closingDate"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		httpx.Fail(w, 400, "BAD_REQUEST", "invalid json", nil)
		return
	}
	dt := time.Now().Format("2006-01-02")
	if body.ClosingDate != "" {
		dt = body.ClosingDate
	}
	err := inTransaction(r, s.pool, func(tx pgx.Tx) error {
		var existingStatus string
		existingErr := tx.QueryRow(r.Context(), `SELECT status FROM daily_closings WHERE branch_id=$1 AND closing_date=$2::date FOR UPDATE`, *uc.BranchID, dt).Scan(&existingStatus)
		if existingErr != nil && existingErr != pgx.ErrNoRows {
			return existingErr
		}
		if existingErr == nil && existingStatus == "finalized" {
			return fmt.Errorf("closing already finalized")
		}
		var draft, pending int
		if err := tx.QueryRow(r.Context(), `SELECT COUNT(*) FILTER (WHERE status='draft'),COUNT(*) FILTER (WHERE status='pending_verification') FROM sales_transactions WHERE branch_id=$1 AND (transaction_at AT TIME ZONE 'Asia/Jakarta')::date=$2::date`, *uc.BranchID, dt).Scan(&draft, &pending); err != nil {
			return err
		}
		if draft > 0 || pending > 0 {
			return fmt.Errorf("closing blocked: %d draft and %d pending verification transactions", draft, pending)
		}
		var id uuid.UUID
		err := tx.QueryRow(r.Context(), `INSERT INTO daily_closings(branch_id,closing_date,status,finalized_at,finalized_by) VALUES($1,$2::date,'finalized',now(),$3) ON CONFLICT(branch_id,closing_date) DO UPDATE SET status='finalized',finalized_at=now(),finalized_by=$3 WHERE daily_closings.status<>'finalized' RETURNING id`, *uc.BranchID, dt, uc.UserID).Scan(&id)
		if err != nil && err != pgx.ErrNoRows {
			return err
		}
		tag, e := tx.Exec(r.Context(), `UPDATE sales_transactions SET status='finalized',finalized_at=now() WHERE branch_id=$1 AND status='verified' AND (transaction_at AT TIME ZONE 'Asia/Jakarta')::date=$2::date AND finalized_at IS NULL`, *uc.BranchID, dt)
		if e != nil {
			return e
		}
		if tag.RowsAffected() == 0 && err == pgx.ErrNoRows {
			return fmt.Errorf("closing already finalized")
		}
		return nil
	})
	if err != nil {
		httpx.Fail(w, 409, "CLOSING_FAILED", err.Error(), nil)
		return
	}
	httpx.JSON(w, 200, map[string]string{"status": "finalized"}, nil)
}
