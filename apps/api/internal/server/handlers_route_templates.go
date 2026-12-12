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
)

func (s *Server) listRouteTemplates(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	query := `SELECT id,branch_id,sales_employee_id,name,is_active,created_at FROM sales_route_templates WHERE 1=1`
	args := []any{}
	if uc.RoleCode != "CENTRAL" {
		if uc.BranchID == nil {
			httpx.Fail(w, http.StatusForbidden, "BRANCH_REQUIRED", "konteks cabang diperlukan", nil)
			return
		}
		query += ` AND branch_id=$1`
		args = append(args, *uc.BranchID)
		if uc.RoleCode == "SALES" {
			query += ` AND sales_employee_id=(SELECT id FROM employees WHERE user_id=$2)`
			args = append(args, uc.UserID)
		}
	}
	rows, err := s.pool.Query(r.Context(), query+` ORDER BY name`, args...)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	type templateRow struct {
		id, branch, employee uuid.UUID
		name                 string
		active               bool
		created              time.Time
	}
	templates := []templateRow{}
	for rows.Next() {
		var t templateRow
		if err := rows.Scan(&t.id, &t.branch, &t.employee, &t.name, &t.active, &t.created); err != nil {
			rows.Close()
			httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
			return
		}
		templates = append(templates, t)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	rows.Close()
	result := make([]map[string]any, 0, len(templates))
	for _, t := range templates {
		var days []int16
		if err := s.pool.QueryRow(r.Context(), `SELECT COALESCE(array_agg(day_of_week ORDER BY day_of_week),'{}'::smallint[]) FROM sales_route_template_days WHERE template_id=$1`, t.id).Scan(&days); err != nil {
			httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
			return
		}
		stops, err := s.pool.Query(r.Context(), `SELECT customer_id FROM sales_route_template_stops WHERE template_id=$1 ORDER BY stop_order`, t.id)
		if err != nil {
			httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
			return
		}
		customerIDs := []uuid.UUID{}
		for stops.Next() {
			var id uuid.UUID
			if err := stops.Scan(&id); err != nil {
				stops.Close()
				httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
				return
			}
			customerIDs = append(customerIDs, id)
		}
		if err := stops.Err(); err != nil {
			stops.Close()
			httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
			return
		}
		stops.Close()
		result = append(result, map[string]any{"id": t.id, "branchId": t.branch, "salesEmployeeId": t.employee, "name": t.name, "active": t.active, "daysOfWeek": days, "customerIds": customerIDs, "createdAt": t.created})
	}
	httpx.JSON(w, http.StatusOK, result, nil)
}

func (s *Server) createRouteTemplate(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if uc.RoleCode != "SALES" || uc.BranchID == nil {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "hanya Sales aktif dengan cabang yang dapat membuat template rute", nil)
		return
	}
	var body struct {
		Name        string      `json:"name"`
		Days        []int       `json:"daysOfWeek"`
		CustomerIDs []uuid.UUID `json:"customerIds"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.Name == "" || len(body.Name) > 120 || len(body.Days) == 0 || len(body.CustomerIDs) == 0 {
		httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "name, daysOfWeek, dan customerIds wajib", nil)
		return
	}
	daySet := map[int]bool{}
	for _, day := range body.Days {
		if day < 1 || day > 7 || daySet[day] {
			httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "daysOfWeek harus unik dan bernilai 1..7", nil)
			return
		}
		daySet[day] = true
	}
	var employeeID uuid.UUID
	if err := s.pool.QueryRow(r.Context(), `SELECT id FROM employees WHERE user_id=$1 AND branch_id=$2 AND is_active`, uc.UserID, *uc.BranchID).Scan(&employeeID); err != nil {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "karyawan Sales aktif tidak ditemukan", nil)
		return
	}
	id := uuid.New()
	err := inTransaction(r, s.pool, func(tx pgx.Tx) error {
		seen := map[uuid.UUID]bool{}
		for _, customerID := range body.CustomerIDs {
			if customerID == uuid.Nil || seen[customerID] {
				return fmt.Errorf("customerIds harus unik dan valid")
			}
			seen[customerID] = true
			var active bool
			if err := tx.QueryRow(r.Context(), `SELECT is_active FROM customers WHERE id=$1 AND branch_id=$2`, customerID, *uc.BranchID).Scan(&active); err != nil || !active {
				return fmt.Errorf("seluruh pelanggan harus aktif pada cabang Sales")
			}
		}
		if _, err := tx.Exec(r.Context(), `INSERT INTO sales_route_templates(id,branch_id,sales_employee_id,name,created_by) VALUES($1,$2,$3,$4,$5)`, id, *uc.BranchID, employeeID, body.Name, uc.UserID); err != nil {
			return err
		}
		for _, day := range body.Days {
			if _, err := tx.Exec(r.Context(), `INSERT INTO sales_route_template_days(template_id,day_of_week) VALUES($1,$2)`, id, day); err != nil {
				return err
			}
		}
		for i, customerID := range body.CustomerIDs {
			if _, err := tx.Exec(r.Context(), `INSERT INTO sales_route_template_stops(template_id,customer_id,stop_order) VALUES($1,$2,$3)`, id, customerID, i+1); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		httpx.Fail(w, http.StatusBadRequest, "TEMPLATE_CREATE_FAILED", err.Error(), nil)
		return
	}
	s.audit(r.Context(), uc, "sales_route_template.create", "sales_route_template", id, map[string]any{"daysOfWeek": body.Days, "stopCount": len(body.CustomerIDs)})
	httpx.JSON(w, http.StatusCreated, map[string]any{"id": id}, nil)
}

func (s *Server) generateTemplateRoute(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if uc.RoleCode != "SALES" || uc.BranchID == nil {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "hanya Sales aktif dengan cabang yang dapat membuat rute", nil)
		return
	}
	var body struct {
		RouteDate string `json:"routeDate"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "routeDate wajib dalam format YYYY-MM-DD", nil)
		return
	}
	date, err := time.Parse("2006-01-02", body.RouteDate)
	if err != nil {
		httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "routeDate wajib dalam format YYYY-MM-DD", nil)
		return
	}
	day := int(date.Weekday())
	if day == 0 {
		day = 7
	}
	var employeeID uuid.UUID
	if err := s.pool.QueryRow(r.Context(), `SELECT id FROM employees WHERE user_id=$1 AND branch_id=$2 AND is_active`, uc.UserID, *uc.BranchID).Scan(&employeeID); err != nil {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "karyawan Sales aktif tidak ditemukan", nil)
		return
	}
	templateID := chi.URLParam(r, "id")
	var routeID uuid.UUID
	err = inTransaction(r, s.pool, func(tx pgx.Tx) error {
		var active, scheduled bool
		if err := tx.QueryRow(r.Context(), `SELECT t.is_active,EXISTS(SELECT 1 FROM sales_route_template_days d WHERE d.template_id=t.id AND d.day_of_week=$4) FROM sales_route_templates t WHERE t.id=$1 AND t.branch_id=$2 AND t.sales_employee_id=$3`, templateID, *uc.BranchID, employeeID, day).Scan(&active, &scheduled); err != nil {
			return fmt.Errorf("template rute tidak ditemukan")
		}
		if !active || !scheduled {
			return fmt.Errorf("template tidak aktif atau tidak dijadwalkan pada tanggal tersebut")
		}
		err := tx.QueryRow(r.Context(), `INSERT INTO sales_routes(branch_id,sales_employee_id,route_date,status,source_template_id) VALUES($1,$2,$3,'planned',$4) ON CONFLICT (source_template_id,route_date) WHERE source_template_id IS NOT NULL DO NOTHING RETURNING id`, *uc.BranchID, employeeID, date, templateID).Scan(&routeID)
		if err == pgx.ErrNoRows {
			if err := tx.QueryRow(r.Context(), `SELECT id FROM sales_routes WHERE source_template_id=$1 AND route_date=$2`, templateID, date).Scan(&routeID); err != nil {
				return err
			}
			return nil
		}
		if err != nil {
			return err
		}
		_, err = tx.Exec(r.Context(), `INSERT INTO sales_route_stops(route_id,customer_id,stop_order) SELECT $1,customer_id,stop_order FROM sales_route_template_stops WHERE template_id=$2 ORDER BY stop_order`, routeID, templateID)
		return err
	})
	if err != nil {
		httpx.Fail(w, http.StatusConflict, "ROUTE_GENERATE_FAILED", err.Error(), nil)
		return
	}
	s.audit(r.Context(), uc, "sales_route_template.generate", "sales_route", routeID, map[string]any{"templateId": templateID, "routeDate": date.Format("2006-01-02")})
	httpx.JSON(w, http.StatusOK, map[string]any{"routeId": routeID, "deduplicated": true}, nil)
}

func (s *Server) deactivateRouteTemplate(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if uc.RoleCode != "SALES" || uc.BranchID == nil {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "hanya Sales aktif dapat menonaktifkan template rute", nil)
		return
	}
	var employeeID uuid.UUID
	if err := s.pool.QueryRow(r.Context(), `SELECT id FROM employees WHERE user_id=$1 AND branch_id=$2 AND is_active`, uc.UserID, *uc.BranchID).Scan(&employeeID); err != nil {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "karyawan Sales aktif tidak ditemukan", nil)
		return
	}
	tag, err := s.pool.Exec(r.Context(), `UPDATE sales_route_templates SET is_active=false,updated_at=now() WHERE id=$1 AND branch_id=$2 AND sales_employee_id=$3`, chi.URLParam(r, "id"), *uc.BranchID, employeeID)
	if err != nil || tag.RowsAffected() == 0 {
		httpx.Fail(w, http.StatusNotFound, "NOT_FOUND", "template rute tidak ditemukan", nil)
		return
	}
	s.audit(r.Context(), uc, "sales_route_template.deactivate", "sales_route_template", chi.URLParam(r, "id"), nil)
	httpx.JSON(w, http.StatusOK, map[string]string{"status": "deactivated"}, nil)
}
