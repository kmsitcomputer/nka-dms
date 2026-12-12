package server

import (
	"net/http"

	"github.com/google/uuid"

	"github.com/kmsitcomputer/nka-dms/apps/api/internal/httpx"
)

func (s *Server) customersMap(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	q := `
		SELECT id, name, phone,
			ST_Y(location::geometry) AS lat,
			ST_X(location::geometry) AS lng
		FROM customers
		WHERE is_active AND location IS NOT NULL`
	args := []any{}
	if uc.RoleCode != "CENTRAL" {
		if uc.BranchID == nil {
			httpx.Fail(w, 403, "FORBIDDEN", "branch context required", nil)
			return
		}
		q += ` AND branch_id=$1`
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
		var id uuid.UUID
		var name, phone string
		var lat, lng *float64
		if err := rows.Scan(&id, &name, &phone, &lat, &lng); err != nil {
			httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
			return
		}
		list = append(list, map[string]any{"id": id, "name": name, "phone": phone, "latitude": lat, "longitude": lng})
	}
	if err := rows.Err(); err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	httpx.JSON(w, http.StatusOK, list, nil)
}
