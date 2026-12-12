package server

import (
	"encoding/json"
	"net/http"
	"sort"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/kmsitcomputer/nka-dms/apps/api/internal/auth"
	"github.com/kmsitcomputer/nka-dms/apps/api/internal/httpx"
	"github.com/kmsitcomputer/nka-dms/apps/api/internal/rbac"
)

func (s *Server) companyRoutes() http.Handler {
	r := chi.NewRouter()
	r.Get("/", s.getCompany)
	r.Get("/profile", s.getCompany)
	r.Put("/profile", s.updateCompany)
	return r
}

func (s *Server) branchRoutes() http.Handler {
	r := chi.NewRouter()
	r.Get("/", s.listBranches)
	r.Post("/", s.createBranch)
	r.Get("/{id}", s.getBranch)
	r.Patch("/{id}", s.updateBranch)
	r.Post("/{id}/activate", s.setBranchActive(true))
	r.Post("/{id}/deactivate", s.setBranchActive(false))
	r.Get("/{id}/profile", s.getBranchProfile)
	r.Put("/{id}/profile", s.updateBranchProfile)
	return r
}

func (s *Server) employeeRoutes() http.Handler {
	r := chi.NewRouter()
	r.Get("/", s.listEmployees)
	r.Post("/", s.createEmployee)
	r.Get("/{id}", s.getEmployee)
	r.Patch("/{id}", s.updateEmployee)
	r.Post("/{id}/roles", s.assignEmployeeRole)
	r.Post("/{id}/activate", s.setEmployeeActive(true))
	r.Post("/{id}/deactivate", s.setEmployeeActive(false))
	r.Post("/{id}/password-reset", s.resetEmployeePassword)
	r.Post("/{id}/transfer", s.transferEmployee)
	r.Get("/{id}/history", s.employeeHistory)
	return r
}

func (s *Server) roleRoutes() http.Handler {
	r := chi.NewRouter()
	r.Get("/", s.listRoles)
	r.Get("/permissions", s.listPermissions)
	return r
}

func (s *Server) getCompany(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if err := rbac.Require(uc, "company.read"); err != nil {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "tidak diizinkan", nil)
		return
	}
	row := s.pool.QueryRow(r.Context(), `
		SELECT id, legal_name, trade_name, tagline, motto, npwp, address, phone, email
		FROM companies ORDER BY created_at LIMIT 1
	`)
	var id uuid.UUID
	var legal, trade, tagline, motto string
	var npwp, addr, phone, email *string
	if err := row.Scan(&id, &legal, &trade, &tagline, &motto, &npwp, &addr, &phone, &email); err != nil {
		httpx.Fail(w, http.StatusNotFound, "NOT_FOUND", "perusahaan belum dikonfigurasi", nil)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{
		"id": id, "legalName": legal, "tradeName": trade, "tagline": tagline, "motto": motto,
		"npwp": npwp, "address": addr, "phone": phone, "email": email,
	}, nil)
}

func (s *Server) updateCompany(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if err := rbac.Require(uc, "company.write"); err != nil {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "tidak diizinkan", nil)
		return
	}
	var body map[string]any
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "invalid json", nil)
		return
	}
	_, err := s.pool.Exec(r.Context(), `
		UPDATE companies SET
			legal_name = COALESCE($1, legal_name),
			trade_name = COALESCE($2, trade_name),
			tagline = COALESCE($3, tagline),
			motto = COALESCE($4, motto),
			npwp = COALESCE($5, npwp),
			address = COALESCE($6, address),
			phone = COALESCE($7, phone),
			email = COALESCE($8, email),
			updated_at = now()
		WHERE id = (SELECT id FROM companies ORDER BY created_at LIMIT 1)
	`, body["legalName"], body["tradeName"], body["tagline"], body["motto"], body["npwp"], body["address"], body["phone"], body["email"])
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	s.audit(r.Context(), uc, "company.update", "company", uuid.Nil, map[string]any{"fields": sortedKeys(body)})
	s.getCompany(w, r)
}

func (s *Server) listBranches(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if err := rbac.Require(uc, "branch.read"); err != nil {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "tidak diizinkan", nil)
		return
	}
	if uc.RoleCode != "CENTRAL" && uc.BranchID == nil {
		httpx.Fail(w, http.StatusForbidden, "BRANCH_REQUIRED", "konteks cabang diperlukan", nil)
		return
	}
	q := `SELECT id, code, name, address, phone, is_active, ST_Y(location::geometry)::float8, ST_X(location::geometry)::float8 FROM branches WHERE 1=1`
	args := []any{}
	if uc.RoleCode != "CENTRAL" && uc.BranchID != nil {
		q += ` AND id = $1`
		args = append(args, *uc.BranchID)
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
		var code, name string
		var addr, phone *string
		var latitude, longitude *float64
		var active bool
		if err := rows.Scan(&id, &code, &name, &addr, &phone, &active, &latitude, &longitude); err != nil {
			httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
			return
		}
		list = append(list, map[string]any{"id": id, "code": code, "name": name, "address": addr, "phone": phone, "isActive": active, "latitude": latitude, "longitude": longitude})
	}
	httpx.JSON(w, http.StatusOK, list, nil)
}

func (s *Server) createBranch(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if err := rbac.Require(uc, "branch.write"); err != nil {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "tidak diizinkan", nil)
		return
	}
	var body struct {
		CompanyID uuid.UUID `json:"companyId"`
		Code      string    `json:"code"`
		Name      string    `json:"name"`
		Address   string    `json:"address"`
		Phone     string    `json:"phone"`
		Latitude  *float64  `json:"latitude"`
		Longitude *float64  `json:"longitude"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.Code == "" || body.Name == "" {
		httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "data cabang tidak lengkap", nil)
		return
	}
	if body.CompanyID == uuid.Nil {
		if err := s.pool.QueryRow(r.Context(), `SELECT id FROM companies ORDER BY created_at LIMIT 1`).Scan(&body.CompanyID); err != nil {
			httpx.Fail(w, http.StatusUnprocessableEntity, "COMPANY_REQUIRED", "perusahaan belum dikonfigurasi", nil)
			return
		}
	}
	if (body.Latitude == nil) != (body.Longitude == nil) || body.Latitude != nil && (*body.Latitude < -90 || *body.Latitude > 90 || *body.Longitude < -180 || *body.Longitude > 180) {
		httpx.Fail(w, http.StatusBadRequest, "BAD_COORDINATES", "latitude/longitude harus berpasangan dan valid", nil)
		return
	}
	tx, err := s.pool.Begin(r.Context())
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	var id uuid.UUID
	err = tx.QueryRow(r.Context(), `
		INSERT INTO branches (company_id, code, name, address, phone, location) VALUES ($1,$2,$3,$4,$5,CASE WHEN $6::float8 IS NULL THEN NULL ELSE ST_SetSRID(ST_MakePoint($7,$6),4326)::geography END) RETURNING id
	`, body.CompanyID, body.Code, body.Name, body.Address, body.Phone, body.Latitude, body.Longitude).Scan(&id)
	if err != nil {
		httpx.Fail(w, http.StatusConflict, "CONFLICT", err.Error(), nil)
		return
	}
	if _, err = tx.Exec(r.Context(), `INSERT INTO branch_profiles (branch_id, display_name) VALUES ($1,$2)`, id, body.Name); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	if err = tx.Commit(r.Context()); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	s.audit(r.Context(), uc, "branch.create", "branch", id, map[string]any{"code": body.Code})
	httpx.JSON(w, http.StatusCreated, map[string]any{"id": id}, nil)
}

func (s *Server) getBranch(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	uc := s.user(r)
	if err := rbac.BranchScope(uc, id); err != nil {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "tidak diizinkan", nil)
		return
	}
	var bid uuid.UUID
	var code, name string
	var addr, phone *string
	var latitude, longitude *float64
	var active bool
	err := s.pool.QueryRow(r.Context(), `
		SELECT id, code, name, address, phone, is_active, ST_Y(location::geometry)::float8, ST_X(location::geometry)::float8 FROM branches WHERE id = $1
	`, id).Scan(&bid, &code, &name, &addr, &phone, &active, &latitude, &longitude)
	if err != nil {
		httpx.Fail(w, http.StatusNotFound, "NOT_FOUND", "cabang tidak ditemukan", nil)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"id": bid, "code": code, "name": name, "address": addr, "phone": phone, "isActive": active, "latitude": latitude, "longitude": longitude}, nil)
}

func (s *Server) updateBranch(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	uc := s.user(r)
	if err := rbac.Require(uc, "branch.write"); err != nil || rbac.BranchScope(uc, id) != nil && uc.RoleCode != "CENTRAL" {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "tidak diizinkan", nil)
		return
	}
	var body map[string]any
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "invalid json", nil)
		return
	}
	if _, hasLat := body["latitude"]; hasLat {
		lat, latOK := body["latitude"].(float64)
		lng, lngOK := body["longitude"].(float64)
		if !latOK || !lngOK || lat < -90 || lat > 90 || lng < -180 || lng > 180 {
			httpx.Fail(w, http.StatusBadRequest, "BAD_COORDINATES", "latitude/longitude harus berpasangan dan valid", nil)
			return
		}
	}
	if _, hasLng := body["longitude"]; hasLng {
		if _, hasLat := body["latitude"]; !hasLat {
			httpx.Fail(w, http.StatusBadRequest, "BAD_COORDINATES", "latitude/longitude harus berpasangan dan valid", nil)
			return
		}
	}
	_, err := s.pool.Exec(r.Context(), `
		UPDATE branches SET name = COALESCE($2,name), address = COALESCE($3,address), phone = COALESCE($4,phone),
			location = CASE WHEN $5::float8 IS NULL THEN location ELSE ST_SetSRID(ST_MakePoint($6,$5),4326)::geography END, updated_at = now()
		WHERE id = $1
	`, id, body["name"], body["address"], body["phone"], body["latitude"], body["longitude"])
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	s.audit(r.Context(), uc, "branch.update", "branch", id, map[string]any{"fields": sortedKeys(body)})
	s.getBranch(w, r)
}

func (s *Server) setBranchActive(active bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		uc := s.user(r)
		if err := rbac.Require(uc, "branch.write"); err != nil {
			httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "tidak diizinkan", nil)
			return
		}
		id := chi.URLParam(r, "id")
		if err := rbac.BranchScope(uc, id); err != nil {
			httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "cabang tidak sesuai", nil)
			return
		}
		tag, err := s.pool.Exec(r.Context(), `UPDATE branches SET is_active = $2, updated_at = now() WHERE id = $1`, id, active)
		if err != nil {
			httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
			return
		}
		if tag.RowsAffected() == 0 {
			httpx.Fail(w, http.StatusNotFound, "NOT_FOUND", "cabang tidak ditemukan", nil)
			return
		}
		action := "branch.deactivate"
		if active {
			action = "branch.activate"
		}
		s.audit(r.Context(), uc, action, "branch", id, nil)
		httpx.JSON(w, http.StatusOK, map[string]bool{"isActive": active}, nil)
	}
}

func (s *Server) getBranchProfile(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	uc := s.user(r)
	if err := rbac.BranchScope(uc, id); err != nil {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "tidak diizinkan", nil)
		return
	}
	var display *string
	var settings []byte
	err := s.pool.QueryRow(r.Context(), `SELECT display_name, settings FROM branch_profiles WHERE branch_id = $1`, id).Scan(&display, &settings)
	if err != nil {
		httpx.Fail(w, http.StatusNotFound, "NOT_FOUND", "profil cabang tidak ditemukan", nil)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"displayName": display, "settings": json.RawMessage(settings)}, nil)
}

func (s *Server) updateBranchProfile(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	uc := s.user(r)
	if err := rbac.Require(uc, "branch.write"); err != nil {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "tidak diizinkan", nil)
		return
	}
	if err := rbac.BranchScope(uc, id); err != nil {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "cabang tidak sesuai", nil)
		return
	}
	var body map[string]any
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "invalid json", nil)
		return
	}
	if body["settings"] == nil {
		body["settings"] = map[string]any{}
	}
	_, err := s.pool.Exec(r.Context(), `
		INSERT INTO branch_profiles (branch_id, display_name, settings, updated_at)
		VALUES ($1,$2,$3::jsonb, now())
		ON CONFLICT (branch_id) DO UPDATE SET display_name = EXCLUDED.display_name, settings = EXCLUDED.settings, updated_at = now()
	`, id, body["displayName"], body["settings"])
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	s.audit(r.Context(), uc, "branch.profile.update", "branch", id, map[string]any{"displayName": body["displayName"]})
	s.getBranchProfile(w, r)
}

func (s *Server) listEmployees(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if err := rbac.Require(uc, "user.read"); err != nil {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "tidak diizinkan", nil)
		return
	}
	if uc.RoleCode != "CENTRAL" && uc.BranchID == nil {
		httpx.Fail(w, http.StatusForbidden, "BRANCH_REQUIRED", "konteks cabang diperlukan", nil)
		return
	}
	q := `
		SELECT e.id, e.employee_code, u.full_name, u.username, e.branch_id, e.is_active,
		COALESCE((SELECT jsonb_agg(r.code ORDER BY r.code) FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=e.user_id), '[]'::jsonb)
		FROM employees e JOIN users u ON u.id = e.user_id WHERE 1=1`
	args := []any{}
	if uc.RoleCode != "CENTRAL" && uc.BranchID != nil {
		q += ` AND e.branch_id = $1`
		args = append(args, *uc.BranchID)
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
		var code, fullName, username string
		var branchID *uuid.UUID
		var active bool
		var roleJSON []byte
		if err := rows.Scan(&id, &code, &fullName, &username, &branchID, &active, &roleJSON); err != nil {
			httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
			return
		}
		roles := []string{}
		if err := json.Unmarshal(roleJSON, &roles); err != nil {
			httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
			return
		}
		list = append(list, map[string]any{"id": id, "employeeCode": code, "fullName": fullName, "username": username, "branchId": branchID, "isActive": active, "roleCodes": roles})
	}
	httpx.JSON(w, http.StatusOK, list, nil)
}

func sortedKeys(m map[string]any) []string {
	keys := make([]string, 0, len(m))
	for key := range m {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	return keys
}

func (s *Server) createEmployee(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if err := rbac.Require(uc, "user.write"); err != nil {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "tidak diizinkan", nil)
		return
	}
	var body struct {
		Username     string    `json:"username"`
		Email        string    `json:"email"`
		Phone        string    `json:"phone"`
		FullName     string    `json:"fullName"`
		Password     string    `json:"password"`
		EmployeeCode string    `json:"employeeCode"`
		BranchID     uuid.UUID `json:"branchId"`
		RoleCode     string    `json:"roleCode"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "invalid json", nil)
		return
	}
	if body.Username == "" || body.FullName == "" || body.Password == "" || body.EmployeeCode == "" || body.RoleCode == "" {
		httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "data akun dan karyawan tidak lengkap", nil)
		return
	}
	allowedRoles := map[string]map[string]bool{
		"CENTRAL":      {"CENTRAL": true, "BRANCH_OWNER": true, "BRANCH_ADMIN": true, "WAREHOUSE": true, "SALES": true, "SALES_RETAIL": true, "PARTNER": true},
		"BRANCH_OWNER": {"BRANCH_ADMIN": true, "WAREHOUSE": true, "SALES": true, "SALES_RETAIL": true},
		"BRANCH_ADMIN": {"WAREHOUSE": true, "SALES": true, "SALES_RETAIL": true},
	}
	if !allowedRoles[uc.RoleCode][body.RoleCode] {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "tidak berwenang membuat role tersebut", nil)
		return
	}
	if uc.RoleCode != "CENTRAL" {
		if uc.BranchID == nil || body.BranchID != *uc.BranchID || body.BranchID == uuid.Nil {
			httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "cabang tidak sesuai", nil)
			return
		}
	} else if body.RoleCode == "CENTRAL" && body.BranchID != uuid.Nil {
		httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "role Pusat tidak terikat pada cabang", nil)
		return
	} else if body.RoleCode != "CENTRAL" && body.BranchID == uuid.Nil {
		httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "cabang diperlukan untuk role cabang", nil)
		return
	}
	hash, err := auth.HashPassword(body.Password)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	tx, err := s.pool.Begin(r.Context())
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	var userID, empID, roleID uuid.UUID
	if err := tx.QueryRow(r.Context(), `
		INSERT INTO users (username, email, phone, full_name, password_hash) VALUES ($1,$2,$3,$4,$5) RETURNING id
	`, body.Username, nullableString(body.Email), nullableString(body.Phone), body.FullName, hash).Scan(&userID); err != nil {
		httpx.Fail(w, http.StatusConflict, "CONFLICT", err.Error(), nil)
		return
	}
	if err := tx.QueryRow(r.Context(), `
		INSERT INTO employees (user_id, employee_code, branch_id) VALUES ($1,$2,$3) RETURNING id
	`, userID, body.EmployeeCode, nullableBranchID(body.RoleCode, body.BranchID)).Scan(&empID); err != nil {
		httpx.Fail(w, http.StatusConflict, "CONFLICT", err.Error(), nil)
		return
	}
	if err := tx.QueryRow(r.Context(), `SELECT id FROM roles WHERE code = $1`, body.RoleCode).Scan(&roleID); err != nil {
		httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "role tidak valid", nil)
		return
	}
	if _, err := tx.Exec(r.Context(), `INSERT INTO user_roles (user_id, role_id, branch_id, is_primary) VALUES ($1,$2,$3,true)`, userID, roleID, nullableBranchID(body.RoleCode, body.BranchID)); err != nil {
		httpx.Fail(w, http.StatusConflict, "CONFLICT", err.Error(), nil)
		return
	}
	if err := tx.Commit(r.Context()); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	s.audit(r.Context(), uc, "employee.create", "employee", empID, map[string]any{"roleCode": body.RoleCode, "branchId": body.BranchID})
	httpx.JSON(w, http.StatusCreated, map[string]any{"id": empID, "userId": userID}, nil)
}

func nullableBranchID(role string, id uuid.UUID) any {
	if role == "CENTRAL" {
		return nil
	}
	return id
}

func nullableString(value string) any {
	if strings.TrimSpace(value) == "" {
		return nil
	}
	return strings.TrimSpace(value)
}

func (s *Server) targetEmployee(r *http.Request, id string) (uuid.UUID, *uuid.UUID, error) {
	uc := s.user(r)
	var userID uuid.UUID
	var branchID *uuid.UUID
	if err := s.pool.QueryRow(r.Context(), `SELECT user_id,branch_id FROM employees WHERE id=$1`, id).Scan(&userID, &branchID); err != nil {
		return uuid.Nil, nil, err
	}
	if branchID != nil {
		if err := rbac.BranchScope(uc, branchID.String()); err != nil {
			return uuid.Nil, nil, err
		}
	} else if uc.RoleCode != "CENTRAL" {
		return uuid.Nil, nil, rbac.ErrForbidden
	}
	return userID, branchID, nil
}

func (s *Server) assignEmployeeRole(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	id := chi.URLParam(r, "id")
	userID, employeeBranch, err := s.targetEmployee(r, id)
	if err != nil {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "karyawan tidak ditemukan atau di luar cabang", nil)
		return
	}
	var body struct {
		RoleCode string `json:"roleCode"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.RoleCode == "" {
		httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "roleCode wajib diisi", nil)
		return
	}
	allowed := map[string]map[string]bool{
		"CENTRAL":      {"BRANCH_OWNER": true, "BRANCH_ADMIN": true, "WAREHOUSE": true, "SALES": true, "SALES_RETAIL": true},
		"BRANCH_OWNER": {"BRANCH_ADMIN": true, "WAREHOUSE": true, "SALES": true, "SALES_RETAIL": true},
		"BRANCH_ADMIN": {"WAREHOUSE": true, "SALES": true, "SALES_RETAIL": true},
	}
	if !allowed[uc.RoleCode][body.RoleCode] {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "tidak berwenang memberikan role tersebut", nil)
		return
	}
	branchID := any(nil)
	if body.RoleCode != "CENTRAL" {
		if employeeBranch == nil {
			httpx.Fail(w, http.StatusBadRequest, "BRANCH_REQUIRED", "karyawan harus ditempatkan di cabang sebelum menerima role cabang", nil)
			return
		}
		branchID = *employeeBranch
	}
	var roleID uuid.UUID
	if err := s.pool.QueryRow(r.Context(), `SELECT id FROM roles WHERE code=$1`, body.RoleCode).Scan(&roleID); err != nil {
		httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "role tidak valid", nil)
		return
	}
	if _, err := s.pool.Exec(r.Context(), `INSERT INTO user_roles(user_id,role_id,branch_id,is_primary) VALUES($1,$2,$3,false)`, userID, roleID, branchID); err != nil {
		httpx.Fail(w, http.StatusConflict, "CONFLICT", "role sudah dimiliki atau tidak valid", nil)
		return
	}
	s.audit(r.Context(), uc, "employee.role.assign", "employee", id, map[string]any{"roleCode": body.RoleCode})
	httpx.JSON(w, http.StatusCreated, map[string]string{"roleCode": body.RoleCode}, nil)
}

func (s *Server) setEmployeeActive(active bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		uc := s.user(r)
		id := chi.URLParam(r, "id")
		userID, _, err := s.targetEmployee(r, id)
		if err != nil {
			httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "karyawan tidak ditemukan atau di luar cabang", nil)
			return
		}
		if uc.RoleCode != "CENTRAL" {
			var targetRole string
			if err := s.pool.QueryRow(r.Context(), `SELECT r.code FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=$1 ORDER BY ur.is_primary DESC LIMIT 1`, userID).Scan(&targetRole); err != nil {
				httpx.Fail(w, http.StatusNotFound, "NOT_FOUND", "role karyawan tidak ditemukan", nil)
				return
			}
			allowed := map[string]map[string]bool{
				"BRANCH_OWNER": {"BRANCH_ADMIN": true, "WAREHOUSE": true, "SALES": true, "SALES_RETAIL": true},
				"BRANCH_ADMIN": {"WAREHOUSE": true, "SALES": true, "SALES_RETAIL": true},
			}
			if !allowed[uc.RoleCode][targetRole] {
				httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "tidak berwenang mengubah status akun tersebut", nil)
				return
			}
		}
		tx, err := s.pool.Begin(r.Context())
		if err != nil {
			httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
			return
		}
		defer func() { _ = tx.Rollback(r.Context()) }()
		if _, err = tx.Exec(r.Context(), `UPDATE employees SET is_active=$2 WHERE id=$1`, id, active); err != nil {
			httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
			return
		}
		if _, err = tx.Exec(r.Context(), `UPDATE users SET is_active=$2,updated_at=now() WHERE id=$1`, userID, active); err != nil {
			httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
			return
		}
		if !active {
			if _, err = tx.Exec(r.Context(), `UPDATE sessions SET revoked_at=COALESCE(revoked_at,now()) WHERE user_id=$1`, userID); err != nil {
				httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
				return
			}
		}
		if err = tx.Commit(r.Context()); err != nil {
			httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
			return
		}
		action := "employee.deactivate"
		if active {
			action = "employee.activate"
		}
		s.audit(r.Context(), uc, action, "employee", id, nil)
		httpx.JSON(w, http.StatusOK, map[string]bool{"isActive": active}, nil)
	}
}

func (s *Server) resetEmployeePassword(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	id := chi.URLParam(r, "id")
	userID, _, err := s.targetEmployee(r, id)
	if err != nil {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "karyawan tidak ditemukan atau di luar cabang", nil)
		return
	}
	var primaryRole string
	_ = s.pool.QueryRow(r.Context(), `SELECT r.code FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=$1 ORDER BY ur.is_primary DESC LIMIT 1`, userID).Scan(&primaryRole)
	allowed := map[string]map[string]bool{
		"CENTRAL":      {"CENTRAL": true, "BRANCH_OWNER": true, "BRANCH_ADMIN": true, "WAREHOUSE": true, "SALES": true, "SALES_RETAIL": true, "PARTNER": true},
		"BRANCH_OWNER": {"BRANCH_ADMIN": true, "WAREHOUSE": true, "SALES": true, "SALES_RETAIL": true},
		"BRANCH_ADMIN": {"WAREHOUSE": true, "SALES": true, "SALES_RETAIL": true},
	}
	if !allowed[uc.RoleCode][primaryRole] {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "tidak berwenang mereset password akun tersebut", nil)
		return
	}
	var body struct {
		TemporaryPassword string `json:"temporaryPassword"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.TemporaryPassword == "" {
		httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "temporaryPassword wajib diisi", nil)
		return
	}
	hash, err := auth.HashPassword(body.TemporaryPassword)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", "gagal membuat password", nil)
		return
	}
	tx, err := s.pool.Begin(r.Context())
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	if _, err = tx.Exec(r.Context(), `UPDATE users SET password_hash=$2,must_change_password=true,updated_at=now() WHERE id=$1`, userID, hash); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	if _, err = tx.Exec(r.Context(), `UPDATE sessions SET revoked_at=COALESCE(revoked_at,now()) WHERE user_id=$1`, userID); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	if err = tx.Commit(r.Context()); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	s.audit(r.Context(), uc, "employee.password.reset", "employee", id, nil)
	httpx.JSON(w, http.StatusOK, map[string]bool{"mustChangePassword": true}, nil)
}

func (s *Server) transferEmployee(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if uc.RoleCode != "CENTRAL" {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "transfer karyawan hanya dapat dilakukan Pusat", nil)
		return
	}
	id := chi.URLParam(r, "id")
	userID, fromBranch, err := s.targetEmployee(r, id)
	if err != nil {
		httpx.Fail(w, http.StatusNotFound, "NOT_FOUND", "karyawan tidak ditemukan", nil)
		return
	}
	var body struct {
		BranchID uuid.UUID `json:"branchId"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.BranchID == uuid.Nil {
		httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "branchId tujuan wajib diisi", nil)
		return
	}
	var active bool
	if err := s.pool.QueryRow(r.Context(), `SELECT is_active FROM branches WHERE id=$1`, body.BranchID).Scan(&active); err != nil || !active {
		httpx.Fail(w, http.StatusUnprocessableEntity, "INVALID_BRANCH", "cabang tujuan tidak aktif atau tidak ditemukan", nil)
		return
	}
	if fromBranch != nil && *fromBranch == body.BranchID {
		httpx.Fail(w, http.StatusConflict, "UNCHANGED", "karyawan sudah berada di cabang tujuan", nil)
		return
	}
	tx, err := s.pool.Begin(r.Context())
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	if _, err = tx.Exec(r.Context(), `INSERT INTO employee_branch_history(employee_id,from_branch_id,to_branch_id,moved_by) VALUES($1,$2,$3,$4)`, id, fromBranch, body.BranchID, uc.UserID); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	if _, err = tx.Exec(r.Context(), `UPDATE employees SET branch_id=$2 WHERE id=$1`, id, body.BranchID); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	if fromBranch == nil {
		_, err = tx.Exec(r.Context(), `UPDATE user_roles SET branch_id=$2 WHERE user_id=$1 AND branch_id IS NULL AND role_id<>(SELECT id FROM roles WHERE code='CENTRAL')`, userID, body.BranchID)
	} else {
		_, err = tx.Exec(r.Context(), `DELETE FROM user_roles old USING user_roles existing WHERE old.user_id=$1 AND old.branch_id=$2 AND existing.user_id=old.user_id AND existing.role_id=old.role_id AND existing.branch_id=$3 AND old.id<>existing.id`, userID, *fromBranch, body.BranchID)
		if err == nil {
			_, err = tx.Exec(r.Context(), `UPDATE user_roles SET branch_id=$3 WHERE user_id=$1 AND branch_id=$2 AND role_id<>(SELECT id FROM roles WHERE code='CENTRAL')`, userID, *fromBranch, body.BranchID)
		}
	}
	if err != nil {
		httpx.Fail(w, http.StatusConflict, "CONFLICT", err.Error(), nil)
		return
	}
	if err = tx.Commit(r.Context()); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	s.audit(r.Context(), uc, "employee.transfer", "employee", id, map[string]any{"fromBranchId": fromBranch, "toBranchId": body.BranchID})
	httpx.JSON(w, http.StatusOK, map[string]any{"employeeId": id, "branchId": body.BranchID}, nil)
}

func (s *Server) employeeHistory(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if _, _, err := s.targetEmployee(r, id); err != nil {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "karyawan tidak ditemukan atau di luar cabang", nil)
		return
	}
	rows, err := s.pool.Query(r.Context(), `SELECT h.from_branch_id,h.to_branch_id,h.moved_at,u.username FROM employee_branch_history h JOIN users u ON u.id=h.moved_by WHERE h.employee_id=$1 ORDER BY h.moved_at DESC`, id)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer rows.Close()
	var transfers []map[string]any
	for rows.Next() {
		var from *uuid.UUID
		var to uuid.UUID
		var movedAt time.Time
		var movedBy string
		if err := rows.Scan(&from, &to, &movedAt, &movedBy); err != nil {
			httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
			return
		}
		transfers = append(transfers, map[string]any{"fromBranchId": from, "toBranchId": to, "movedAt": movedAt, "movedBy": movedBy})
	}
	if err := rows.Err(); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	events, err := s.pool.Query(r.Context(), `SELECT a.action,a.created_at,a.metadata,COALESCE(u.username,'system') FROM audit_logs a LEFT JOIN users u ON u.id=a.actor_user_id WHERE a.entity_type='employee' AND a.entity_id=$1 ORDER BY a.created_at DESC`, id)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer events.Close()
	var auditEvents []map[string]any
	for events.Next() {
		var action, actor string
		var created time.Time
		var metadata []byte
		if err := events.Scan(&action, &created, &metadata, &actor); err != nil {
			httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
			return
		}
		auditEvents = append(auditEvents, map[string]any{"action": action, "createdAt": created, "metadata": json.RawMessage(metadata), "actor": actor})
	}
	if err := events.Err(); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"branchTransfers": transfers, "auditEvents": auditEvents}, nil)
}

func (s *Server) getEmployee(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	uc := s.user(r)
	var empID uuid.UUID
	var code, fullName string
	var branchID *uuid.UUID
	var active bool
	err := s.pool.QueryRow(r.Context(), `
		SELECT e.id, e.employee_code, u.full_name, e.branch_id, e.is_active
		FROM employees e JOIN users u ON u.id = e.user_id WHERE e.id = $1
	`, id).Scan(&empID, &code, &fullName, &branchID, &active)
	if err != nil {
		httpx.Fail(w, http.StatusNotFound, "NOT_FOUND", "karyawan tidak ditemukan", nil)
		return
	}
	if branchID != nil && rbac.BranchScope(uc, branchID.String()) != nil {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "cabang tidak sesuai", nil)
		return
	}
	if branchID == nil && uc.RoleCode != "CENTRAL" {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "tidak diizinkan", nil)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"id": empID, "employeeCode": code, "fullName": fullName, "branchId": branchID, "isActive": active}, nil)
}

func (s *Server) updateEmployee(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	id := chi.URLParam(r, "id")
	userID, _, err := s.targetEmployee(r, id)
	if err != nil {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "karyawan tidak ditemukan atau di luar cabang", nil)
		return
	}
	var targetRole string
	if err := s.pool.QueryRow(r.Context(), `SELECT r.code FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=$1 ORDER BY ur.is_primary DESC LIMIT 1`, userID).Scan(&targetRole); err != nil {
		httpx.Fail(w, http.StatusNotFound, "NOT_FOUND", "role karyawan tidak ditemukan", nil)
		return
	}
	allowed := map[string]map[string]bool{
		"CENTRAL":      {"CENTRAL": true, "BRANCH_OWNER": true, "BRANCH_ADMIN": true, "WAREHOUSE": true, "SALES": true, "SALES_RETAIL": true, "PARTNER": true},
		"BRANCH_OWNER": {"BRANCH_ADMIN": true, "WAREHOUSE": true, "SALES": true, "SALES_RETAIL": true},
		"BRANCH_ADMIN": {"WAREHOUSE": true, "SALES": true, "SALES_RETAIL": true},
	}
	if !allowed[uc.RoleCode][targetRole] {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "tidak berwenang mengubah profil akun tersebut", nil)
		return
	}
	var body struct {
		FullName     *string `json:"fullName"`
		EmployeeCode *string `json:"employeeCode"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || (body.FullName == nil && body.EmployeeCode == nil) {
		httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "fullName atau employeeCode wajib diisi", nil)
		return
	}
	if body.FullName != nil && strings.TrimSpace(*body.FullName) == "" || body.EmployeeCode != nil && strings.TrimSpace(*body.EmployeeCode) == "" {
		httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "nilai profil tidak boleh kosong", nil)
		return
	}
	tx, err := s.pool.Begin(r.Context())
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	if _, err = tx.Exec(r.Context(), `UPDATE users SET full_name=COALESCE($2,full_name),updated_at=now() WHERE id=$1`, userID, body.FullName); err != nil {
		httpx.Fail(w, http.StatusConflict, "CONFLICT", err.Error(), nil)
		return
	}
	if _, err = tx.Exec(r.Context(), `UPDATE employees SET employee_code=COALESCE($2,employee_code) WHERE id=$1`, id, body.EmployeeCode); err != nil {
		httpx.Fail(w, http.StatusConflict, "CONFLICT", err.Error(), nil)
		return
	}
	if err = tx.Commit(r.Context()); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	s.audit(r.Context(), uc, "employee.update", "employee", id, map[string]any{"fullNameChanged": body.FullName != nil, "employeeCodeChanged": body.EmployeeCode != nil})
	s.getEmployee(w, r)
}

func (s *Server) listRoles(w http.ResponseWriter, r *http.Request) {
	rows, err := s.pool.Query(r.Context(), `SELECT id, code, name FROM roles ORDER BY code`)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer rows.Close()
	var list []map[string]any
	for rows.Next() {
		var id uuid.UUID
		var code, name string
		_ = rows.Scan(&id, &code, &name)
		list = append(list, map[string]any{"id": id, "code": code, "name": name})
	}
	httpx.JSON(w, http.StatusOK, list, nil)
}

func (s *Server) listPermissions(w http.ResponseWriter, r *http.Request) {
	rows, err := s.pool.Query(r.Context(), `SELECT code, domain, action FROM permissions ORDER BY code`)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer rows.Close()
	var list []map[string]any
	for rows.Next() {
		var code, domain, action string
		_ = rows.Scan(&code, &domain, &action)
		list = append(list, map[string]any{"code": code, "domain": domain, "action": action})
	}
	httpx.JSON(w, http.StatusOK, list, nil)
}
