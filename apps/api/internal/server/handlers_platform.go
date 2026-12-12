package server

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/kmsitcomputer/nka-dms/apps/api/internal/auth"
	"github.com/kmsitcomputer/nka-dms/apps/api/internal/httpx"
	"github.com/kmsitcomputer/nka-dms/apps/api/internal/inventory"
	"github.com/kmsitcomputer/nka-dms/apps/api/internal/push"
	"github.com/kmsitcomputer/nka-dms/apps/api/internal/rbac"
	"github.com/kmsitcomputer/nka-dms/apps/api/internal/routing"
	"github.com/kmsitcomputer/nka-dms/apps/api/internal/syncpolicy"
)

func (s *Server) routingRoutes() http.Handler {
	r := chi.NewRouter()
	r.Get("/capabilities", s.routingCapabilities)
	r.Post("/directions", s.routingDirections)
	r.Post("/optimize", s.routingOptimize)
	return r
}

func (s *Server) routingCapabilities(w http.ResponseWriter, r *http.Request) {
	carConfigured := s.cfg.KMSITRoutingCarURL != ""
	motorcycleConfigured := s.cfg.KMSITRoutingMotorcycleURL != ""
	status := "BLOCKED"
	blocker := "NKA_KMSIT_ROUTING_OSRM_CAR_URL and NKA_KMSIT_ROUTING_OSRM_MOTORCYCLE_URL are not configured"
	if carConfigured && motorcycleConfigured {
		status = "configured"
		blocker = ""
	} else if carConfigured || motorcycleConfigured {
		status = "PARTIAL"
		blocker = "one OSRM profile endpoint is not configured"
	}
	httpx.JSON(w, http.StatusOK, map[string]any{
		"provider":       "KMSITRouting",
		"profiles":       []string{"car", "motorcycle"},
		"status":         status,
		"gateway":        map[string]any{"configured": s.cfg.KMSITRoutingURL != "" && s.cfg.KMSITRoutingAPIKey != "", "contractVerified": s.cfg.KMSITRoutingURL != "" && s.cfg.KMSITRoutingAPIKey != ""},
		"osrm":           map[string]any{"car": carConfigured, "motorcycle": motorcycleConfigured, "route": carConfigured && motorcycleConfigured, "trip": carConfigured && motorcycleConfigured},
		"blocker":        blocker,
		"gatewayBlocker": routingBlocker(s.cfg.KMSITRoutingURL, s.cfg.KMSITRoutingAPIKey),
	}, nil)
}

func routingBlocker(base, apiKey string) string {
	if base == "" {
		return "NKA_KMSIT_ROUTING_BASE_URL not configured"
	}
	if apiKey == "" {
		return "NKA_KMSIT_ROUTING_API_KEY not configured"
	}
	return ""
}

func conditionalStatus(ok bool, yes, no string) string {
	if ok {
		return yes
	}
	return no
}

func validateRoutingInput(profile string, coordinates []routing.Coordinate) error {
	if profile != "car" && profile != "motorcycle" {
		return fmt.Errorf("profile must be car or motorcycle")
	}
	if len(coordinates) < 2 || len(coordinates) > 100 {
		return fmt.Errorf("coordinates must contain between 2 and 100 stops")
	}
	for _, point := range coordinates {
		if point.Longitude < -180 || point.Longitude > 180 || point.Latitude < -90 || point.Latitude > 90 {
			return fmt.Errorf("coordinate is outside valid longitude/latitude range")
		}
	}
	return nil
}

func (s *Server) routingDirections(w http.ResponseWriter, r *http.Request) {
	if s.cfg.KMSITRoutingURL != "" {
		var request struct {
			Profile     string               `json:"profile"`
			Coordinates []routing.Coordinate `json:"coordinates"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&request); err != nil {
			httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "valid profile and coordinates JSON required", nil)
			return
		}
		if err := validateRoutingInput(request.Profile, request.Coordinates); err != nil {
			httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", err.Error(), nil)
			return
		}
		code, body, err := routing.NewClient(s.cfg.KMSITRoutingURL, s.cfg.KMSITRoutingAPIKey).Route(r.Context(), request.Profile, request.Coordinates)
		if err != nil {
			httpx.Fail(w, http.StatusBadGateway, "ROUTING_ERROR", err.Error(), nil)
			return
		}
		// Keep the public NKA API response contract consistent with apiFetch: all
		// successful payloads live under `data`. The KMSITRouting gateway returns
		// a bare JSON object, so proxying its bytes directly made Web/Mobile read
		// `body.data` as undefined and drop otherwise valid route geometry.
		httpx.JSON(w, code, body, nil)
		return
	}
	if s.cfg.KMSITRoutingCarURL != "" || s.cfg.KMSITRoutingMotorcycleURL != "" {
		var request struct {
			Profile     string               `json:"profile"`
			Coordinates []routing.Coordinate `json:"coordinates"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&request); err != nil {
			httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "valid profile and coordinates JSON required", nil)
			return
		}
		if err := validateRoutingInput(request.Profile, request.Coordinates); err != nil {
			httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", err.Error(), nil)
			return
		}
		result, err := routing.NewOSRMClient(s.cfg.KMSITRoutingCarURL, s.cfg.KMSITRoutingMotorcycleURL).Directions(r.Context(), request.Profile, request.Coordinates)
		if err != nil {
			httpx.Fail(w, http.StatusBadGateway, "ROUTING_ERROR", err.Error(), nil)
			return
		}
		httpx.JSON(w, http.StatusOK, result, nil)
		return
	}
	if s.cfg.KMSITRoutingURL == "" {
		httpx.Fail(w, http.StatusServiceUnavailable, "ROUTING_BLOCKED", "NKA_KMSIT_ROUTING_BASE_URL not configured", map[string]string{"fav": "FAV-T01"})
		return
	}
	httpx.Fail(w, http.StatusServiceUnavailable, "ROUTING_BLOCKED", "no configured KMSITRouting provider", map[string]string{"fav": "FAV-T01"})
}

func (s *Server) routingOptimize(w http.ResponseWriter, r *http.Request) {
	if s.cfg.KMSITRoutingCarURL != "" || s.cfg.KMSITRoutingMotorcycleURL != "" {
		var request struct {
			Profile     string               `json:"profile"`
			Coordinates []routing.Coordinate `json:"coordinates"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&request); err != nil {
			httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "valid profile and coordinates JSON required", nil)
			return
		}
		if err := validateRoutingInput(request.Profile, request.Coordinates); err != nil {
			httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", err.Error(), nil)
			return
		}
		result, err := routing.NewOSRMClient(s.cfg.KMSITRoutingCarURL, s.cfg.KMSITRoutingMotorcycleURL).Optimize(r.Context(), request.Profile, request.Coordinates)
		if err != nil {
			httpx.Fail(w, http.StatusBadGateway, "ROUTING_ERROR", err.Error(), nil)
			return
		}
		httpx.JSON(w, http.StatusOK, result, nil)
		return
	}
	s.routingDirections(w, r)
}

func (s *Server) dashboardRoutes() http.Handler {
	r := chi.NewRouter()
	r.Get("/central", s.dashboardCentral)
	r.Get("/branch", s.dashboardBranch)
	r.Get("/admin", s.dashboardAdmin)
	r.Get("/warehouse", s.dashboardWarehouse)
	r.Get("/sales", s.dashboardSales)
	r.Get("/partner", s.dashboardPartner)
	return r
}

func (s *Server) dashboardAdmin(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if uc.RoleCode != "BRANCH_ADMIN" || uc.BranchID == nil {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "dashboard Admin & Finance hanya untuk Admin Cabang", nil)
		return
	}
	var pendingSales, pendingSalesVerifications, pendingExpenses, pendingRemittances int
	var todayFinalized int
	branch := *uc.BranchID
	queries := []struct {
		sql    string
		target *int
	}{
		{`SELECT COUNT(*) FROM sales_transactions WHERE branch_id=$1 AND status IN ('draft','pending_verification')`, &pendingSales},
		{`SELECT COUNT(*) FROM sales_transactions WHERE branch_id=$1 AND status='pending_verification'`, &pendingSalesVerifications},
		{`SELECT COUNT(*) FROM biop_expenses WHERE branch_id=$1 AND status='pending'`, &pendingExpenses},
		{`SELECT COUNT(*) FROM sales_remittances WHERE branch_id=$1 AND status='pending'`, &pendingRemittances},
		{`SELECT COUNT(*) FROM sales_transactions WHERE branch_id=$1 AND status='finalized' AND finalized_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Jakarta') AT TIME ZONE 'Asia/Jakarta'`, &todayFinalized},
	}
	for _, q := range queries {
		if err := s.pool.QueryRow(r.Context(), q.sql, branch).Scan(q.target); err != nil {
			httpx.Fail(w, http.StatusInternalServerError, "DASHBOARD_FAILED", err.Error(), nil)
			return
		}
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"pendingSales": pendingSales, "pendingVerifications": pendingSalesVerifications, "pendingBiop": pendingExpenses, "pendingSalesRemittances": pendingRemittances, "todayFinalizedTransactions": todayFinalized}, nil)
}

func (s *Server) dashboardCentral(w http.ResponseWriter, r *http.Request) {
	if s.user(r).RoleCode != "CENTRAL" {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "dashboard Pusat hanya untuk role Pusat", nil)
		return
	}
	ctx := r.Context()
	loc, err := time.LoadLocation("Asia/Jakarta")
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "DASHBOARD_FAILED", "zona waktu Jakarta tidak tersedia", nil)
		return
	}
	period := strings.TrimSpace(r.URL.Query().Get("period"))
	if period == "" {
		period = time.Now().In(loc).Format("2006-01")
	}
	periodStart, err := time.ParseInLocation("2006-01", period, loc)
	if err != nil || periodStart.Format("2006-01") != period {
		httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "period harus berformat YYYY-MM", nil)
		return
	}
	periodEnd := periodStart.AddDate(0, 1, 0)
	periodStartDate := periodStart.Format("2006-01-02")
	periodEndDate := periodEnd.Format("2006-01-02")
	trendStart := periodStart.AddDate(0, -11, 0)
	branchCode := strings.TrimSpace(r.URL.Query().Get("branchCode"))
	var selectedBranchID *uuid.UUID
	if branchCode != "" {
		var id uuid.UUID
		if err := s.pool.QueryRow(ctx, `SELECT id FROM branches WHERE code=$1 AND is_active`, branchCode).Scan(&id); err != nil {
			httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "branchCode tidak ditemukan atau tidak aktif", nil)
			return
		}
		selectedBranchID = &id
	}
	var branchOptions []map[string]string
	branchOptionRows, err := s.pool.Query(ctx, `SELECT code,name FROM branches WHERE is_active ORDER BY name`)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "DASHBOARD_FAILED", err.Error(), nil)
		return
	}
	branchOptions = make([]map[string]string, 0)
	for branchOptionRows.Next() {
		var code, name string
		if err := branchOptionRows.Scan(&code, &name); err != nil {
			branchOptionRows.Close()
			httpx.Fail(w, http.StatusInternalServerError, "DASHBOARD_FAILED", err.Error(), nil)
			return
		}
		branchOptions = append(branchOptions, map[string]string{"code": code, "name": name})
	}
	if err := branchOptionRows.Err(); err != nil {
		branchOptionRows.Close()
		httpx.Fail(w, http.StatusInternalServerError, "DASHBOARD_FAILED", err.Error(), nil)
		return
	}
	branchOptionRows.Close()
	var branches, products, customers, salesActive, pendingBiop, pendingRemit int
	var txCount, stockedProducts int
	var salesIdr, salesPCS, feeMonthIdr int64
	var stockPCS int64
	_ = s.pool.QueryRow(ctx, `SELECT COUNT(*) FROM branches WHERE is_active AND ($1::uuid IS NULL OR id=$1)`, selectedBranchID).Scan(&branches)
	_ = s.pool.QueryRow(ctx, `SELECT COUNT(*) FROM products WHERE is_active`).Scan(&products)
	_ = s.pool.QueryRow(ctx, `SELECT COUNT(*) FROM customers WHERE is_active AND ($1::uuid IS NULL OR branch_id=$1)`, selectedBranchID).Scan(&customers)
	_ = s.pool.QueryRow(ctx, `SELECT COUNT(*), COALESCE(SUM(subtotal),0) FROM sales_transactions WHERE status='finalized' AND finalized_at >= $1 AND finalized_at < $2 AND ($3::uuid IS NULL OR branch_id=$3)`, periodStart, periodEnd, selectedBranchID).Scan(&txCount, &salesIdr)
	if err := s.pool.QueryRow(ctx, `SELECT COALESCE(SUM(i.qty_pcs),0) FROM sales_transaction_items i JOIN sales_transactions t ON t.id=i.transaction_id WHERE t.status='finalized' AND t.finalized_at >= $1 AND t.finalized_at < $2 AND ($3::uuid IS NULL OR t.branch_id=$3)`, periodStart, periodEnd, selectedBranchID).Scan(&salesPCS); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "DASHBOARD_FAILED", err.Error(), nil)
		return
	}
	if err := s.pool.QueryRow(ctx, `SELECT COUNT(DISTINCT product_id), COALESCE(SUM(qty_pcs),0) FROM inventory_balances WHERE qty_pcs > 0 AND ($1::uuid IS NULL OR branch_id=$1)`, selectedBranchID).Scan(&stockedProducts, &stockPCS); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "DASHBOARD_FAILED", err.Error(), nil)
		return
	}
	if err := s.pool.QueryRow(ctx, `SELECT COALESCE(SUM(amount_idr),0) FROM daily_fee_results WHERE finalized AND fee_date >= $1::date AND fee_date < $2::date AND ($3::uuid IS NULL OR branch_id=$3)`, periodStartDate, periodEndDate, selectedBranchID).Scan(&feeMonthIdr); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "DASHBOARD_FAILED", err.Error(), nil)
		return
	}
	_ = s.pool.QueryRow(ctx, `
		SELECT COUNT(DISTINCT e.id) FROM employees e
		JOIN user_roles ur ON ur.user_id=e.user_id AND ur.is_primary
		JOIN roles ro ON ro.id=ur.role_id AND ro.code='SALES'
		WHERE e.is_active AND ($1::uuid IS NULL OR ur.branch_id=$1)`, selectedBranchID).Scan(&salesActive)
	_ = s.pool.QueryRow(ctx, `SELECT COUNT(*) FROM biop_expenses WHERE status='pending' AND ($1::uuid IS NULL OR branch_id=$1)`, selectedBranchID).Scan(&pendingBiop)
	_ = s.pool.QueryRow(ctx, `SELECT COUNT(*) FROM sales_remittances WHERE status='pending' AND ($1::uuid IS NULL OR branch_id=$1)`, selectedBranchID).Scan(&pendingRemit)

	branchRows, _ := s.pool.Query(ctx, `
		SELECT b.code, b.name, COALESCE(SUM(st.subtotal),0)::bigint
		FROM branches b
		LEFT JOIN sales_transactions st ON st.branch_id=b.id AND st.status='finalized' AND st.finalized_at >= $1 AND st.finalized_at < $2
		WHERE b.is_active AND ($3::uuid IS NULL OR b.id=$3) GROUP BY b.id ORDER BY 3 DESC LIMIT 8`, periodStart, periodEnd, selectedBranchID)
	branchShare := make([]map[string]any, 0)
	if branchRows != nil {
		defer branchRows.Close()
		for branchRows.Next() {
			var code, name string
			var omzet int64
			if err := branchRows.Scan(&code, &name, &omzet); err == nil {
				branchShare = append(branchShare, map[string]any{"code": code, "name": name, "salesIdr": omzet})
			}
		}
	}

	monthlyTrend := make([]map[string]any, 0, 12)
	trendRows, err := s.pool.Query(ctx, `
		WITH months AS (
			SELECT generate_series(
				date_trunc('month', $1::timestamptz AT TIME ZONE 'Asia/Jakarta') - interval '11 months',
				date_trunc('month', $1::timestamptz AT TIME ZONE 'Asia/Jakarta'), interval '1 month'
			) AS month_start
		), sales AS (
			SELECT date_trunc('month', finalized_at AT TIME ZONE 'Asia/Jakarta') AS month_start, SUM(subtotal)::bigint AS sales_idr
			FROM sales_transactions WHERE status='finalized' AND finalized_at >= $4 AND finalized_at < $2 AND ($3::uuid IS NULL OR branch_id=$3) GROUP BY 1
		), pcs AS (
			SELECT date_trunc('month', t.finalized_at AT TIME ZONE 'Asia/Jakarta') AS month_start, SUM(i.qty_pcs)::bigint AS sales_pcs
			FROM sales_transactions t JOIN sales_transaction_items i ON i.transaction_id=t.id
			WHERE t.status='finalized' AND t.finalized_at >= $4 AND t.finalized_at < $2 AND ($3::uuid IS NULL OR t.branch_id=$3) GROUP BY 1
		)
		SELECT to_char(m.month_start, 'YYYY-MM'), COALESCE(s.sales_idr,0), COALESCE(p.sales_pcs,0)
		FROM months m LEFT JOIN sales s USING(month_start) LEFT JOIN pcs p USING(month_start)
		ORDER BY m.month_start`, periodStart, periodEnd, selectedBranchID, trendStart)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "DASHBOARD_FAILED", err.Error(), nil)
		return
	}
	for trendRows.Next() {
		var period string
		var omzet, pcs int64
		if err := trendRows.Scan(&period, &omzet, &pcs); err != nil {
			trendRows.Close()
			httpx.Fail(w, http.StatusInternalServerError, "DASHBOARD_FAILED", err.Error(), nil)
			return
		}
		monthlyTrend = append(monthlyTrend, map[string]any{"period": period, "salesIdr": omzet, "salesPCS": pcs})
	}
	if err := trendRows.Err(); err != nil {
		trendRows.Close()
		httpx.Fail(w, http.StatusInternalServerError, "DASHBOARD_FAILED", err.Error(), nil)
		return
	}
	trendRows.Close()

	categorySales := make([]map[string]any, 0)
	categoryRows, err := s.pool.Query(ctx, `
		SELECT COALESCE(c.name,'Tanpa kategori'), COALESCE(SUM(i.line_total),0)::bigint
		FROM sales_transaction_items i
		JOIN sales_transactions t ON t.id=i.transaction_id AND t.status='finalized' AND t.finalized_at >= $1 AND t.finalized_at < $2 AND ($3::uuid IS NULL OR t.branch_id=$3)
		JOIN products p ON p.id=i.product_id
		LEFT JOIN categories c ON c.id=p.category_id
		GROUP BY c.name ORDER BY 2 DESC LIMIT 8`, periodStart, periodEnd, selectedBranchID)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "DASHBOARD_FAILED", err.Error(), nil)
		return
	}
	for categoryRows.Next() {
		var name string
		var amount int64
		if err := categoryRows.Scan(&name, &amount); err != nil {
			categoryRows.Close()
			httpx.Fail(w, http.StatusInternalServerError, "DASHBOARD_FAILED", err.Error(), nil)
			return
		}
		categorySales = append(categorySales, map[string]any{"name": name, "salesIdr": amount})
	}
	if err := categoryRows.Err(); err != nil {
		categoryRows.Close()
		httpx.Fail(w, http.StatusInternalServerError, "DASHBOARD_FAILED", err.Error(), nil)
		return
	}
	categoryRows.Close()

	branchLocations := make([]map[string]any, 0)
	locationRows, err := s.pool.Query(ctx, `SELECT code,name,ST_Y(location::geometry)::float8,ST_X(location::geometry)::float8 FROM branches WHERE is_active AND location IS NOT NULL AND ($1::uuid IS NULL OR id=$1) ORDER BY code`, selectedBranchID)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "DASHBOARD_FAILED", err.Error(), nil)
		return
	}
	for locationRows.Next() {
		var code, name string
		var latitude, longitude float64
		if err := locationRows.Scan(&code, &name, &latitude, &longitude); err != nil {
			locationRows.Close()
			httpx.Fail(w, http.StatusInternalServerError, "DASHBOARD_FAILED", err.Error(), nil)
			return
		}
		branchLocations = append(branchLocations, map[string]any{"code": code, "name": name, "latitude": latitude, "longitude": longitude})
	}
	if err := locationRows.Err(); err != nil {
		locationRows.Close()
		httpx.Fail(w, http.StatusInternalServerError, "DASHBOARD_FAILED", err.Error(), nil)
		return
	}
	locationRows.Close()

	activity := make([]map[string]any, 0)
	actRows, _ := s.pool.Query(ctx, `SELECT action, entity_type, created_at FROM audit_logs ORDER BY created_at DESC LIMIT 6`)
	if actRows != nil {
		defer actRows.Close()
		for actRows.Next() {
			var action, entity string
			var at time.Time
			if err := actRows.Scan(&action, &entity, &at); err == nil {
				activity = append(activity, map[string]any{"action": action, "entityType": entity, "at": at})
			}
		}
	}

	httpx.JSON(w, http.StatusOK, map[string]any{
		"branches": branches, "activeProducts": products, "customers": customers,
		"transactionCount": txCount, "salesIdr": salesIdr, "salesPCS": salesPCS, "activeSales": salesActive,
		"stockedProducts": stockedProducts, "stockPCS": stockPCS, "feeMonthIdr": feeMonthIdr,
		"pendingBiop": pendingBiop, "pendingSalesRemittances": pendingRemit,
		"branchShare": branchShare, "branchLocations": branchLocations,
		"monthlyTrend": monthlyTrend, "categorySales": categorySales, "recentActivity": activity,
		"selectedPeriod": period, "selectedBranchCode": branchCode, "branchOptions": branchOptions,
	}, nil)
}

func (s *Server) dashboardBranch(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if err := requireRole(uc, "BRANCH_OWNER", "BRANCH_ADMIN"); err != nil {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "dashboard Cabang hanya untuk Owner/Admin Cabang", nil)
		return
	}
	if uc.BranchID == nil {
		httpx.Fail(w, http.StatusForbidden, "BRANCH_REQUIRED", "branch context required", nil)
		return
	}
	var products, customers, salesCount int
	var sales int64
	_ = s.pool.QueryRow(r.Context(), `SELECT COUNT(*) FROM products WHERE is_active`).Scan(&products)
	_ = s.pool.QueryRow(r.Context(), `SELECT COUNT(*) FROM customers WHERE branch_id=$1 AND is_active`, *uc.BranchID).Scan(&customers)
	_ = s.pool.QueryRow(r.Context(), `SELECT COUNT(*),COALESCE(SUM(subtotal),0) FROM sales_transactions WHERE branch_id=$1 AND status='finalized'`, *uc.BranchID).Scan(&salesCount, &sales)
	ctx := r.Context()
	monthlyTrend := make([]map[string]any, 0, 12)
	trendRows, err := s.pool.Query(ctx, `
		WITH months AS (
			SELECT generate_series(
				date_trunc('month', now() AT TIME ZONE 'Asia/Jakarta') - interval '11 months',
				date_trunc('month', now() AT TIME ZONE 'Asia/Jakarta'), interval '1 month'
			) AS month_start
		), sales AS (
			SELECT date_trunc('month', finalized_at AT TIME ZONE 'Asia/Jakarta') AS month_start, SUM(subtotal)::bigint AS sales_idr
			FROM sales_transactions WHERE branch_id=$1 AND status='finalized' GROUP BY 1
		), pcs AS (
			SELECT date_trunc('month', t.finalized_at AT TIME ZONE 'Asia/Jakarta') AS month_start, SUM(i.qty_pcs)::bigint AS sales_pcs
			FROM sales_transactions t JOIN sales_transaction_items i ON i.transaction_id=t.id
			WHERE t.branch_id=$1 AND t.status='finalized' GROUP BY 1
		)
		SELECT to_char(m.month_start, 'YYYY-MM'), COALESCE(s.sales_idr,0), COALESCE(p.sales_pcs,0)
		FROM months m LEFT JOIN sales s USING(month_start) LEFT JOIN pcs p USING(month_start)
		ORDER BY m.month_start`, *uc.BranchID)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "DASHBOARD_FAILED", err.Error(), nil)
		return
	}
	for trendRows.Next() {
		var period string
		var omzet, pcs int64
		if err := trendRows.Scan(&period, &omzet, &pcs); err != nil {
			trendRows.Close()
			httpx.Fail(w, http.StatusInternalServerError, "DASHBOARD_FAILED", err.Error(), nil)
			return
		}
		monthlyTrend = append(monthlyTrend, map[string]any{"period": period, "salesIdr": omzet, "salesPCS": pcs})
	}
	if err := trendRows.Err(); err != nil {
		trendRows.Close()
		httpx.Fail(w, http.StatusInternalServerError, "DASHBOARD_FAILED", err.Error(), nil)
		return
	}
	trendRows.Close()

	categorySales := make([]map[string]any, 0)
	categoryRows, err := s.pool.Query(ctx, `
		SELECT COALESCE(c.name,'Tanpa kategori'), COALESCE(SUM(i.line_total),0)::bigint
		FROM sales_transaction_items i
		JOIN sales_transactions t ON t.id=i.transaction_id AND t.status='finalized' AND t.branch_id=$1
		JOIN products p ON p.id=i.product_id
		LEFT JOIN categories c ON c.id=p.category_id
		GROUP BY c.name ORDER BY 2 DESC LIMIT 8`, *uc.BranchID)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "DASHBOARD_FAILED", err.Error(), nil)
		return
	}
	for categoryRows.Next() {
		var name string
		var amount int64
		if err := categoryRows.Scan(&name, &amount); err != nil {
			categoryRows.Close()
			httpx.Fail(w, http.StatusInternalServerError, "DASHBOARD_FAILED", err.Error(), nil)
			return
		}
		categorySales = append(categorySales, map[string]any{"name": name, "salesIdr": amount})
	}
	if err := categoryRows.Err(); err != nil {
		categoryRows.Close()
		httpx.Fail(w, http.StatusInternalServerError, "DASHBOARD_FAILED", err.Error(), nil)
		return
	}
	categoryRows.Close()

	topProducts := make([]map[string]any, 0, 5)
	productRows, err := s.pool.Query(ctx, `
		SELECT p.id, p.sku, p.name, COALESCE(SUM(i.qty_pcs),0)::bigint, COALESCE(SUM(i.line_total),0)::bigint
		FROM sales_transaction_items i JOIN sales_transactions t ON t.id=i.transaction_id AND t.branch_id=$1 AND t.status='finalized'
		JOIN products p ON p.id=i.product_id
		GROUP BY p.id ORDER BY 5 DESC LIMIT 5`, *uc.BranchID)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "DASHBOARD_FAILED", err.Error(), nil)
		return
	}
	for productRows.Next() {
		var id uuid.UUID
		var sku, name string
		var qty, amount int64
		if err := productRows.Scan(&id, &sku, &name, &qty, &amount); err != nil {
			productRows.Close()
			httpx.Fail(w, http.StatusInternalServerError, "DASHBOARD_FAILED", err.Error(), nil)
			return
		}
		topProducts = append(topProducts, map[string]any{"id": id, "sku": sku, "name": name, "qtyPCS": qty, "salesIdr": amount})
	}
	if err := productRows.Err(); err != nil {
		productRows.Close()
		httpx.Fail(w, http.StatusInternalServerError, "DASHBOARD_FAILED", err.Error(), nil)
		return
	}
	productRows.Close()
	httpx.JSON(w, http.StatusOK, map[string]any{"activeProducts": products, "customers": customers, "transactionCount": salesCount, "salesIdr": sales, "monthlyTrend": monthlyTrend, "categorySales": categorySales, "topProducts": topProducts}, nil)
}

func (s *Server) dashboardWarehouse(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if err := requireRole(uc, "CENTRAL", "BRANCH_OWNER", "BRANCH_ADMIN", "WAREHOUSE"); err != nil {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "dashboard Gudang tidak diizinkan", nil)
		return
	}
	var products, totalPCS int
	q := `SELECT COUNT(DISTINCT product_id),COALESCE(SUM(qty_pcs),0) FROM inventory_balances`
	var branchID *uuid.UUID
	if uc.RoleCode != "CENTRAL" {
		if uc.BranchID == nil {
			httpx.Fail(w, http.StatusForbidden, "BRANCH_REQUIRED", "branch context required", nil)
			return
		}
		branchID = uc.BranchID
		_ = s.pool.QueryRow(r.Context(), q+` WHERE branch_id=$1`, *uc.BranchID).Scan(&products, &totalPCS)
	} else {
		_ = s.pool.QueryRow(r.Context(), q).Scan(&products, &totalPCS)
	}
	trendSQL := `
		WITH days AS (
			SELECT generate_series((now() AT TIME ZONE 'Asia/Jakarta')::date - 6, (now() AT TIME ZONE 'Asia/Jakarta')::date, interval '1 day')::date AS day
		), movements AS (
			SELECT (created_at AT TIME ZONE 'Asia/Jakarta')::date AS day,
				SUM(GREATEST(qty_pcs,0))::bigint AS inbound_pcs,
				SUM(GREATEST(-qty_pcs,0))::bigint AS outbound_pcs
			FROM stock_movements WHERE created_at >= ((now() AT TIME ZONE 'Asia/Jakarta')::date - 6)::timestamp AT TIME ZONE 'Asia/Jakarta'
				AND created_at < ((now() AT TIME ZONE 'Asia/Jakarta')::date + 1)::timestamp AT TIME ZONE 'Asia/Jakarta'
				AND ($1::uuid IS NULL OR branch_id=$1)
			GROUP BY 1
		)
		SELECT to_char(d.day,'YYYY-MM-DD'), COALESCE(m.inbound_pcs,0), COALESCE(m.outbound_pcs,0)
		FROM days d LEFT JOIN movements m USING(day) ORDER BY d.day`
	trendRows, err := s.pool.Query(r.Context(), trendSQL, branchID)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "DASHBOARD_FAILED", err.Error(), nil)
		return
	}
	movementTrend := make([]map[string]any, 0, 7)
	for trendRows.Next() {
		var day string
		var inbound, outbound int64
		if err := trendRows.Scan(&day, &inbound, &outbound); err != nil {
			trendRows.Close()
			httpx.Fail(w, http.StatusInternalServerError, "DASHBOARD_FAILED", err.Error(), nil)
			return
		}
		movementTrend = append(movementTrend, map[string]any{"day": day, "inboundPCS": inbound, "outboundPCS": outbound})
	}
	if err := trendRows.Err(); err != nil {
		trendRows.Close()
		httpx.Fail(w, http.StatusInternalServerError, "DASHBOARD_FAILED", err.Error(), nil)
		return
	}
	trendRows.Close()
	movementRows, err := s.pool.Query(r.Context(), `
		SELECT sm.id, p.sku, p.name, sm.qty_pcs, sm.movement_type, sm.created_at
		FROM stock_movements sm JOIN products p ON p.id=sm.product_id
		WHERE ($1::uuid IS NULL OR sm.branch_id=$1)
		ORDER BY sm.created_at DESC LIMIT 8`, branchID)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "DASHBOARD_FAILED", err.Error(), nil)
		return
	}
	recentMovements := make([]map[string]any, 0, 8)
	for movementRows.Next() {
		var id uuid.UUID
		var sku, name, movementType string
		var qty int
		var at time.Time
		if err := movementRows.Scan(&id, &sku, &name, &qty, &movementType, &at); err != nil {
			movementRows.Close()
			httpx.Fail(w, http.StatusInternalServerError, "DASHBOARD_FAILED", err.Error(), nil)
			return
		}
		recentMovements = append(recentMovements, map[string]any{"id": id, "sku": sku, "name": name, "qtyPCS": qty, "movementType": movementType, "createdAt": at})
	}
	if err := movementRows.Err(); err != nil {
		movementRows.Close()
		httpx.Fail(w, http.StatusInternalServerError, "DASHBOARD_FAILED", err.Error(), nil)
		return
	}
	movementRows.Close()
	httpx.JSON(w, http.StatusOK, map[string]any{"stockedProducts": products, "stockPCS": totalPCS, "movementTrend": movementTrend, "recentMovements": recentMovements}, nil)
}
func (s *Server) dashboardSales(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if uc.RoleCode != "SALES" && uc.RoleCode != "SALES_RETAIL" {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "dashboard ini hanya untuk role Sales", nil)
		return
	}
	ctx := r.Context()
	var empID uuid.UUID
	if err := s.pool.QueryRow(ctx, `SELECT id FROM employees WHERE user_id=$1 AND is_active`, uc.UserID).Scan(&empID); err != nil {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "karyawan Sales tidak ditemukan", nil)
		return
	}
	var count int
	var sales int64
	var todayCount int
	var todaySales int64
	var visitsToday int
	var pendingOrders int
	_ = s.pool.QueryRow(ctx, `SELECT COUNT(*), COALESCE(SUM(subtotal),0) FROM sales_transactions WHERE sales_employee_id=$1 AND status='finalized'`, empID).Scan(&count, &sales)
	_ = s.pool.QueryRow(ctx, `
		SELECT COUNT(*), COALESCE(SUM(subtotal),0) FROM sales_transactions
		WHERE sales_employee_id=$1 AND status='finalized'
		AND finalized_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Jakarta') AT TIME ZONE 'Asia/Jakarta'`, empID).Scan(&todayCount, &todaySales)
	if uc.RoleCode == "SALES" {
		_ = s.pool.QueryRow(ctx, `
		SELECT COUNT(*) FROM visits v
		WHERE v.sales_employee_id=$1
		AND v.check_in_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Jakarta') AT TIME ZONE 'Asia/Jakarta'`, empID).Scan(&visitsToday)
	}
	if uc.RoleCode == "SALES" {
		_ = s.pool.QueryRow(ctx, `
		SELECT COUNT(*) FROM partner_orders po
		WHERE po.claimed_by=$1 AND po.status IN ('claimed','assigned')`, empID).Scan(&pendingOrders)
	}
	dailyTrend := make([]map[string]any, 0, 7)
	trendRows, err := s.pool.Query(ctx, `
		WITH days AS (
			SELECT generate_series(
				(date_trunc('day', now() AT TIME ZONE 'Asia/Jakarta') - interval '6 days')::date,
				date_trunc('day', now() AT TIME ZONE 'Asia/Jakarta')::date,
				interval '1 day'
			)::date AS day
		), sales AS (
			SELECT (finalized_at AT TIME ZONE 'Asia/Jakarta')::date AS day,
				COUNT(*)::int AS transaction_count, COALESCE(SUM(subtotal),0)::bigint AS sales_idr
			FROM sales_transactions
			WHERE sales_employee_id=$1 AND status='finalized'
				AND finalized_at >= ((date_trunc('day', now() AT TIME ZONE 'Asia/Jakarta') - interval '6 days') AT TIME ZONE 'Asia/Jakarta')
			GROUP BY 1
		), pcs AS (
			SELECT (t.finalized_at AT TIME ZONE 'Asia/Jakarta')::date AS day,
				COALESCE(SUM(i.qty_pcs),0)::bigint AS sales_pcs
			FROM sales_transactions t JOIN sales_transaction_items i ON i.transaction_id=t.id
			WHERE t.sales_employee_id=$1 AND t.status='finalized'
				AND t.finalized_at >= ((date_trunc('day', now() AT TIME ZONE 'Asia/Jakarta') - interval '6 days') AT TIME ZONE 'Asia/Jakarta')
			GROUP BY 1
		)
		SELECT to_char(d.day,'YYYY-MM-DD'), COALESCE(s.sales_idr,0), COALESCE(p.sales_pcs,0), COALESCE(s.transaction_count,0)
		FROM days d LEFT JOIN sales s USING(day) LEFT JOIN pcs p USING(day) ORDER BY d.day`, empID)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "DASHBOARD_FAILED", err.Error(), nil)
		return
	}
	for trendRows.Next() {
		var day string
		var salesIdr, salesPCS int64
		var transactions int
		if err := trendRows.Scan(&day, &salesIdr, &salesPCS, &transactions); err != nil {
			trendRows.Close()
			httpx.Fail(w, http.StatusInternalServerError, "DASHBOARD_FAILED", err.Error(), nil)
			return
		}
		dailyTrend = append(dailyTrend, map[string]any{"day": day, "salesIdr": salesIdr, "salesPCS": salesPCS, "transactionCount": transactions})
	}
	if err := trendRows.Err(); err != nil {
		trendRows.Close()
		httpx.Fail(w, http.StatusInternalServerError, "DASHBOARD_FAILED", err.Error(), nil)
		return
	}
	trendRows.Close()
	httpx.JSON(w, http.StatusOK, map[string]any{
		"transactionCount": count, "subtotalIdr": sales,
		"todayTransactionCount": todayCount, "todaySubtotalIdr": todaySales,
		"visitsToday": visitsToday, "pendingPartnerOrders": pendingOrders, "dailyTrend": dailyTrend,
	}, nil)
}
func (s *Server) dashboardPartner(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if uc.RoleCode != "PARTNER" {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "dashboard Mitra hanya untuk role Mitra", nil)
		return
	}
	var orders int
	var pending int
	_ = s.pool.QueryRow(r.Context(), `SELECT COUNT(*),COUNT(*) FILTER (WHERE po.status IN ('submitted','assigned','claimed')) FROM partner_orders po JOIN partner_accounts pa ON pa.customer_id=po.customer_id WHERE pa.user_id=$1`, uc.UserID).Scan(&orders, &pending)
	httpx.JSON(w, http.StatusOK, map[string]any{"orders": orders, "pendingOrders": pending}, nil)
}

func (s *Server) reportRoutes() http.Handler {
	r := chi.NewRouter()
	r.Get("/sales", s.reportSales)
	r.Get("/sales/summary", s.reportSalesSummary)
	r.Get("/visits", s.reportVisits)
	r.Get("/exports/download", s.exportSalesExcel)
	return r
}

func (s *Server) reportSalesSummary(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	loc, err := time.LoadLocation("Asia/Jakarta")
	if err != nil {
		httpx.Fail(w, 500, "REPORT_FAILED", "timezone Asia/Jakarta unavailable", nil)
		return
	}
	now := time.Now().In(loc)
	period := r.URL.Query().Get("period")
	if period == "" {
		period = "day"
	}
	from := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, loc)
	var to time.Time
	switch period {
	case "day":
		to = from.AddDate(0, 0, 1)
	case "week":
		daysSinceMonday := (int(from.Weekday()) + 6) % 7
		from = from.AddDate(0, 0, -daysSinceMonday)
		to = from.AddDate(0, 0, 7)
	case "month":
		from = time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, loc)
		to = from.AddDate(0, 1, 0)
	case "year":
		from = time.Date(now.Year(), 1, 1, 0, 0, 0, 0, loc)
		to = from.AddDate(1, 0, 0)
	case "custom":
		var parseErr error
		from, parseErr = time.ParseInLocation("2006-01-02", r.URL.Query().Get("fromDate"), loc)
		if parseErr != nil {
			httpx.Fail(w, 400, "BAD_REQUEST", "custom period membutuhkan fromDate YYYY-MM-DD dan toDate YYYY-MM-DD", nil)
			return
		}
		end, parseErr := time.ParseInLocation("2006-01-02", r.URL.Query().Get("toDate"), loc)
		if parseErr != nil || end.Before(from) {
			httpx.Fail(w, 400, "BAD_REQUEST", "rentang tanggal tidak valid", nil)
			return
		}
		to = end.AddDate(0, 0, 1)
	default:
		httpx.Fail(w, 400, "BAD_REQUEST", "period harus day, week, month, year, atau custom", nil)
		return
	}
	if to.Sub(from) > 367*24*time.Hour {
		httpx.Fail(w, 400, "BAD_REQUEST", "rentang maksimal 366 hari", nil)
		return
	}
	base := ` FROM sales_transactions st JOIN sales_transaction_items sti ON sti.transaction_id=st.id JOIN products p ON p.id=sti.product_id WHERE st.status='finalized' AND st.finalized_at >= $1 AND st.finalized_at < $2`
	args := []any{from, to}
	if isSalesOperator(uc) {
		base += ` AND st.sales_employee_id=(SELECT id FROM employees WHERE user_id=$3)`
		args = append(args, uc.UserID)
	} else if uc.RoleCode == "PARTNER" {
		base += ` AND st.customer_id=(SELECT customer_id FROM partner_accounts WHERE user_id=$3)`
		args = append(args, uc.UserID)
	} else if uc.RoleCode != "CENTRAL" {
		if uc.BranchID == nil {
			httpx.Fail(w, 403, "BRANCH_REQUIRED", "branch context required", nil)
			return
		}
		base += ` AND st.branch_id=$3`
		args = append(args, *uc.BranchID)
	}
	var transactionCount int
	var subtotal int64
	if err := s.pool.QueryRow(r.Context(), `SELECT COUNT(*),COALESCE(SUM(subtotal),0) FROM (SELECT st.id,st.subtotal FROM sales_transactions st WHERE st.status='finalized' AND st.finalized_at >= $1 AND st.finalized_at < $2`+salesReportScope(uc)+` GROUP BY st.id,st.subtotal) scoped`, args...).Scan(&transactionCount, &subtotal); err != nil {
		httpx.Fail(w, 500, "REPORT_FAILED", err.Error(), nil)
		return
	}
	rows, err := s.pool.Query(r.Context(), `SELECT p.id,p.sku,p.name,p.pcs_per_carton,SUM(sti.qty_pcs)::int,SUM(sti.line_total)::bigint`+base+` GROUP BY p.id,p.sku,p.name,p.pcs_per_carton ORDER BY p.sku`, args...)
	if err != nil {
		httpx.Fail(w, 500, "REPORT_FAILED", err.Error(), nil)
		return
	}
	defer rows.Close()
	products := []map[string]any{}
	for rows.Next() {
		var id uuid.UUID
		var sku, name string
		var perCarton, qty int
		var amount int64
		if err := rows.Scan(&id, &sku, &name, &perCarton, &qty, &amount); err != nil {
			httpx.Fail(w, 500, "REPORT_FAILED", err.Error(), nil)
			return
		}
		products = append(products, map[string]any{"productId": id, "sku": sku, "productName": name, "qtyPcs": qty, "cartons": qty / perCarton, "leftoverPcs": qty % perCarton, "subtotalIdr": amount})
	}
	if err := rows.Err(); err != nil {
		httpx.Fail(w, 500, "REPORT_FAILED", err.Error(), nil)
		return
	}
	httpx.JSON(w, 200, map[string]any{"period": period, "fromDate": from.Format("2006-01-02"), "toDate": to.AddDate(0, 0, -1).Format("2006-01-02"), "transactionCount": transactionCount, "subtotalIdr": subtotal, "products": products}, nil)
}

func salesReportScope(uc *auth.UserContext) string {
	if uc.RoleCode == "SALES" || uc.RoleCode == "SALES_RETAIL" {
		return ` AND st.sales_employee_id=(SELECT id FROM employees WHERE user_id=$3)`
	}
	if uc.RoleCode == "PARTNER" {
		return ` AND st.customer_id=(SELECT customer_id FROM partner_accounts WHERE user_id=$3)`
	}
	if uc.RoleCode != "CENTRAL" && uc.BranchID != nil {
		return ` AND st.branch_id=$3`
	}
	return ""
}

func (s *Server) reportVisits(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if uc.RoleCode == "PARTNER" || uc.RoleCode == "SALES_RETAIL" {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "laporan kunjungan tidak tersedia untuk Mitra", nil)
		return
	}
	from, errFrom := time.Parse("2006-01-02", r.URL.Query().Get("from"))
	to, errTo := time.Parse("2006-01-02", r.URL.Query().Get("to"))
	if errFrom != nil || errTo != nil || to.Before(from) || to.Sub(from) > 366*24*time.Hour {
		httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "from dan to wajib berupa tanggal YYYY-MM-DD dengan rentang maksimal 366 hari", nil)
		return
	}
	query := `WITH target_rollup AS (
			SELECT sr.branch_id,sr.sales_employee_id,COUNT(DISTINCT srs.customer_id)::int AS targets,
				COUNT(DISTINCT srs.customer_id) FILTER (WHERE EXISTS (
					SELECT 1 FROM visits matched WHERE matched.sales_employee_id=sr.sales_employee_id AND matched.customer_id=srs.customer_id
					AND matched.check_in_at >= $1::date AND matched.check_in_at < ($2::date + INTERVAL '1 day')
				))::int AS visited_targets
			FROM sales_routes sr JOIN sales_route_stops srs ON srs.route_id=sr.id
			WHERE sr.route_date BETWEEN $1::date AND $2::date
			GROUP BY sr.branch_id,sr.sales_employee_id
		), visit_rollup AS (
			SELECT branch_id,sales_employee_id,COUNT(*)::int AS visits,
				COUNT(*) FILTER (WHERE check_out_at IS NOT NULL)::int AS completed,
				COUNT(DISTINCT customer_id)::int AS unique_customers,
				COALESCE(AVG(EXTRACT(EPOCH FROM (check_out_at-check_in_at))) FILTER (WHERE check_out_at IS NOT NULL),0)::float8 AS average_seconds
			FROM visits WHERE check_in_at >= $1::date AND check_in_at < ($2::date + INTERVAL '1 day')
			GROUP BY branch_id,sales_employee_id
		), report_keys AS (
			SELECT branch_id,sales_employee_id FROM target_rollup
			UNION SELECT branch_id,sales_employee_id FROM visit_rollup
		)
		SELECT k.branch_id,b.name,k.sales_employee_id,u.full_name,
			COALESCE(t.targets,0),COALESCE(t.visited_targets,0),COALESCE(v.visits,0),COALESCE(v.completed,0),COALESCE(v.unique_customers,0),COALESCE(v.average_seconds,0)
		FROM report_keys k JOIN branches b ON b.id=k.branch_id JOIN employees e ON e.id=k.sales_employee_id JOIN users u ON u.id=e.user_id
		LEFT JOIN target_rollup t ON t.branch_id=k.branch_id AND t.sales_employee_id=k.sales_employee_id
		LEFT JOIN visit_rollup v ON v.branch_id=k.branch_id AND v.sales_employee_id=k.sales_employee_id
		WHERE TRUE`
	args := []any{from.Format("2006-01-02"), to.Format("2006-01-02")}
	if uc.RoleCode != "CENTRAL" {
		if uc.BranchID == nil {
			httpx.Fail(w, http.StatusForbidden, "BRANCH_REQUIRED", "konteks cabang diperlukan", nil)
			return
		}
		query += ` AND k.branch_id=$3`
		args = append(args, *uc.BranchID)
		if uc.RoleCode == "SALES" {
			query += ` AND k.sales_employee_id=(SELECT id FROM employees WHERE user_id=$4)`
			args = append(args, uc.UserID)
		}
	}
	query += ` ORDER BY b.name,u.full_name`
	rows, err := s.pool.Query(r.Context(), query, args...)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "REPORT_FAILED", err.Error(), nil)
		return
	}
	defer rows.Close()
	results := []map[string]any{}
	for rows.Next() {
		var branchID, employeeID uuid.UUID
		var branchName, employeeName string
		var targets, visitedTargets, visits, completed, customers int
		var averageSeconds float64
		if err := rows.Scan(&branchID, &branchName, &employeeID, &employeeName, &targets, &visitedTargets, &visits, &completed, &customers, &averageSeconds); err != nil {
			httpx.Fail(w, http.StatusInternalServerError, "REPORT_FAILED", err.Error(), nil)
			return
		}
		results = append(results, map[string]any{"branchId": branchID, "branchName": branchName, "salesEmployeeId": employeeID, "salesEmployeeName": employeeName, "targets": targets, "visitedTargets": visitedTargets, "unvisitedTargets": targets - visitedTargets, "visits": visits, "completedVisits": completed, "uniqueCustomers": customers, "averageVisitDurationSeconds": averageSeconds})
	}
	if err := rows.Err(); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "REPORT_FAILED", err.Error(), nil)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"from": from.Format("2006-01-02"), "to": to.Format("2006-01-02"), "results": results}, nil)
}

func (s *Server) reportSales(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	query := `SELECT transaction_number,status,subtotal,transaction_at FROM sales_transactions WHERE 1=1`
	args := []any{}
	if isSalesOperator(uc) {
		query += ` AND sales_employee_id=(SELECT id FROM employees WHERE user_id=$1)`
		args = append(args, uc.UserID)
	} else if uc.RoleCode == "PARTNER" {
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
	rows, err := s.pool.Query(r.Context(), query+` ORDER BY transaction_at DESC LIMIT 500`, args...)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer rows.Close()
	list := []map[string]any{}
	for rows.Next() {
		var num, status string
		var subtotal int64
		var at time.Time
		_ = rows.Scan(&num, &status, &subtotal, &at)
		list = append(list, map[string]any{"transactionNumber": num, "status": status, "subtotal": subtotal, "transactionAt": at})
	}
	if err := rows.Err(); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	httpx.JSON(w, http.StatusOK, list, nil)
}

func (s *Server) syncRoutes() http.Handler {
	r := chi.NewRouter()
	r.Post("/devices/register", s.registerSyncDevice)
	r.Get("/bootstrap", s.syncBootstrap)
	r.Get("/changes", s.syncChanges)
	r.Post("/push", s.syncPush)
	r.Post("/retry", s.syncRetry)
	r.Get("/conflicts", s.syncConflicts)
	r.Post("/conflicts/{id}/resolve", s.syncResolveConflict)
	r.Post("/outbox/{outboxId}/resolve", s.syncResolveConflict)
	r.Get("/status", s.syncStatus)
	return r
}

func offlineClosingDate(entityType string, payload map[string]any, fallback time.Time, jakarta *time.Location) (string, error) {
	if entityType != "sale" {
		return fallback.In(jakarta).Format("2006-01-02"), nil
	}
	payloadJSON, err := json.Marshal(payload)
	if err != nil {
		return "", fmt.Errorf("payload penjualan offline tidak valid")
	}
	var sale salePayload
	if err := json.Unmarshal(payloadJSON, &sale); err != nil {
		return "", fmt.Errorf("payload penjualan offline tidak valid")
	}
	if sale.TransactionAt == nil {
		return fallback.In(jakarta).Format("2006-01-02"), nil
	}
	return sale.TransactionAt.In(jakarta).Format("2006-01-02"), nil
}

func parseOfflineVisitTime(raw *string) (time.Time, error) {
	if raw == nil || strings.TrimSpace(*raw) == "" {
		return time.Now().UTC(), nil
	}
	visitedAt, err := time.Parse(time.RFC3339Nano, strings.TrimSpace(*raw))
	if err != nil {
		return time.Time{}, fmt.Errorf("visitedAt harus memakai format RFC3339")
	}
	return visitedAt.UTC(), nil
}

func (s *Server) registerSyncDevice(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	var body struct {
		DeviceKey string `json:"deviceKey"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.DeviceKey == "" {
		httpx.Fail(w, 400, "BAD_REQUEST", "deviceKey wajib", nil)
		return
	}
	if len(body.DeviceKey) > 128 {
		httpx.Fail(w, 400, "BAD_REQUEST", "deviceKey terlalu panjang", nil)
		return
	}
	var id uuid.UUID
	err := s.pool.QueryRow(r.Context(), `
		INSERT INTO sync_devices (user_id, device_key) VALUES ($1,$2)
		ON CONFLICT (device_key) DO UPDATE SET user_id = EXCLUDED.user_id WHERE sync_devices.user_id=EXCLUDED.user_id
		RETURNING id`, uc.UserID, body.DeviceKey).Scan(&id)
	if err != nil {
		httpx.Fail(w, 400, "DEVICE_REGISTER_FAILED", err.Error(), nil)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"deviceId": id}, nil)
}

func (s *Server) syncPush(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
	uc := s.user(r)
	var body struct {
		DeviceID       uuid.UUID      `json:"deviceId"`
		EntityType     string         `json:"entityType"`
		Payload        map[string]any `json:"payload"`
		IdempotencyKey string         `json:"idempotencyKey"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.DeviceID == uuid.Nil || body.EntityType == "" || len(body.Payload) == 0 || body.IdempotencyKey == "" {
		httpx.Fail(w, 400, "BAD_REQUEST", "sync payload tidak lengkap", nil)
		return
	}
	var owner uuid.UUID
	if err := s.pool.QueryRow(r.Context(), `SELECT user_id FROM sync_devices WHERE id=$1`, body.DeviceID).Scan(&owner); err != nil || owner != uc.UserID {
		httpx.Fail(w, 403, "FORBIDDEN", "device tidak terdaftar untuk user", nil)
		return
	}
	allowed := map[string]bool{"customer": true, "sale": true, "manifest": true, "visit": true, "biop": true, "return": true, "photo": true}
	if !allowed[body.EntityType] {
		httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "entityType tidak didukung", nil)
		return
	}
	// The sync route has a broad mount grant so one authenticated endpoint can
	// carry several offline entity types. Reapply each existing role/permission
	// boundary here before queuing anything, including late-after-closing data.
	var entityAllowed bool
	switch body.EntityType {
	case "customer":
		entityAllowed = (uc.RoleCode == "BRANCH_OWNER" || uc.RoleCode == "BRANCH_ADMIN" || uc.RoleCode == "SALES") && rbac.Require(uc, "customer.write") == nil
	case "sale":
		entityAllowed = isSalesOperator(uc) && rbac.Require(uc, "sales.own") == nil
	case "manifest":
		entityAllowed = isSalesOperator(uc) && rbac.Require(uc, "sales.own") == nil
	case "visit":
		entityAllowed = uc.RoleCode == "SALES" && rbac.Require(uc, "sales.own") == nil
	case "biop":
		entityAllowed = (uc.RoleCode == "BRANCH_OWNER" || uc.RoleCode == "BRANCH_ADMIN" || uc.RoleCode == "SALES") && rbac.Require(uc, "biop.write") == nil
	case "return":
		entityAllowed = (uc.RoleCode == "SALES" || uc.RoleCode == "PARTNER" || uc.RoleCode == "WAREHOUSE") && (rbac.Require(uc, "mitra.order") == nil || rbac.Require(uc, "sales.own") == nil || rbac.Require(uc, "inventory.write") == nil)
	case "photo":
		entityAllowed = (uc.RoleCode == "SALES" || uc.RoleCode == "SALES_RETAIL") && rbac.Require(uc, "sales.own") == nil
	}
	if !entityAllowed {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "role tidak diizinkan menyinkronkan jenis data ini", map[string]any{"entityType": body.EntityType})
		return
	}
	late := false
	if uc.BranchID != nil {
		jakarta, locErr := time.LoadLocation("Asia/Jakarta")
		if locErr != nil {
			httpx.Fail(w, 500, "SYNC_CHECK_FAILED", locErr.Error(), nil)
			return
		}
		closingDate, dateErr := offlineClosingDate(body.EntityType, body.Payload, time.Now(), jakarta)
		if dateErr != nil {
			httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", dateErr.Error(), nil)
			return
		}
		if err := s.pool.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM daily_closings WHERE branch_id=$1 AND status='finalized' AND closing_date=$2::date)`, *uc.BranchID, closingDate).Scan(&late); err != nil {
			httpx.Fail(w, 500, "SYNC_CHECK_FAILED", err.Error(), nil)
			return
		}
	}
	status := syncpolicy.QueueStatus(late)
	tx, err := s.pool.Begin(r.Context())
	if err != nil {
		httpx.Fail(w, 500, "SYNC_WRITE_FAILED", err.Error(), nil)
		return
	}
	defer tx.Rollback(r.Context())
	var outboxID uuid.UUID
	err = tx.QueryRow(r.Context(), `INSERT INTO sync_outbox(device_id,entity_type,payload,idempotency_key,status) VALUES($1,$2,$3::jsonb,$4,$5) ON CONFLICT(idempotency_key) DO NOTHING RETURNING id`, body.DeviceID, body.EntityType, body.Payload, body.IdempotencyKey, status).Scan(&outboxID)
	if errors.Is(err, pgx.ErrNoRows) {
		var existingOwner uuid.UUID
		if queryErr := tx.QueryRow(r.Context(), `SELECT d.user_id FROM sync_outbox o JOIN sync_devices d ON d.id=o.device_id WHERE o.idempotency_key=$1`, body.IdempotencyKey).Scan(&existingOwner); queryErr != nil || existingOwner != uc.UserID {
			httpx.Fail(w, 409, "SYNC_CONFLICT", "idempotency key sudah digunakan", nil)
			return
		}
		httpx.JSON(w, 202, map[string]string{"status": "already_queued"}, nil)
		return
	}
	if err != nil {
		httpx.Fail(w, 409, "SYNC_CONFLICT", err.Error(), nil)
		return
	}
	var appliedResult map[string]any
	var appliedAction, appliedEntityType string
	if body.EntityType == "sale" && !late {
		if uc.BranchID == nil {
			httpx.Fail(w, http.StatusBadRequest, "BRANCH_REQUIRED", "cabang wajib untuk sinkronisasi penjualan", nil)
			return
		}
		payloadJSON, marshalErr := json.Marshal(body.Payload)
		var sale salePayload
		if marshalErr != nil || json.Unmarshal(payloadJSON, &sale) != nil {
			httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "payload penjualan offline tidak valid", nil)
			return
		}
		if _, err := tx.Exec(r.Context(), `SAVEPOINT offline_sale_apply`); err != nil {
			httpx.Fail(w, 500, "SYNC_WRITE_FAILED", err.Error(), nil)
			return
		}
		appliedResult, err = s.insertSaleTx(r.Context(), tx, uc, *uc.BranchID, sale, body.IdempotencyKey)
		if err != nil {
			applyErr := err
			if _, rollbackErr := tx.Exec(r.Context(), `ROLLBACK TO SAVEPOINT offline_sale_apply`); rollbackErr != nil {
				httpx.Fail(w, 500, "SYNC_WRITE_FAILED", rollbackErr.Error(), nil)
				return
			}
			appliedResult = nil
			if _, err := tx.Exec(r.Context(), `RELEASE SAVEPOINT offline_sale_apply`); err != nil {
				httpx.Fail(w, 500, "SYNC_WRITE_FAILED", err.Error(), nil)
				return
			}
			if !errors.Is(applyErr, inventory.ErrInsufficientStock) {
				httpx.Fail(w, http.StatusBadRequest, "SALE_SYNC_FAILED", applyErr.Error(), nil)
				return
			}
		} else {
			if _, err := tx.Exec(r.Context(), `RELEASE SAVEPOINT offline_sale_apply`); err != nil {
				httpx.Fail(w, 500, "SYNC_WRITE_FAILED", err.Error(), nil)
				return
			}
			appliedAction, appliedEntityType = "sales.offline_applied", "sales_transaction"
		}
	} else if body.EntityType == "visit" && !late {
		if uc.RoleCode != "SALES" {
			httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "kunjungan hanya tersedia untuk Sales Toko", nil)
			return
		}
		if uc.BranchID == nil {
			httpx.Fail(w, http.StatusBadRequest, "BRANCH_REQUIRED", "cabang wajib untuk sinkronisasi kunjungan", nil)
			return
		}
		var visit struct {
			CustomerID    uuid.UUID `json:"customerId"`
			Latitude      float64   `json:"latitude"`
			Longitude     float64   `json:"longitude"`
			GPSWarnReason *string   `json:"gpsWarningReason"`
			VisitedAt     *string   `json:"visitedAt"`
		}
		payloadJSON, marshalErr := json.Marshal(body.Payload)
		if marshalErr != nil || json.Unmarshal(payloadJSON, &visit) != nil || visit.CustomerID == uuid.Nil || visit.Latitude < -90 || visit.Latitude > 90 || visit.Longitude < -180 || visit.Longitude > 180 {
			httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "koordinat dan pelanggan kunjungan offline tidak valid", nil)
			return
		}
		visitedAt, timestampErr := parseOfflineVisitTime(visit.VisitedAt)
		if timestampErr != nil {
			httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", timestampErr.Error(), nil)
			return
		}
		var radiusMeters, distanceMeters float64
		if err := tx.QueryRow(r.Context(), `SELECT (value->>'radiusMeters')::float8 FROM system_settings WHERE key='gps_validation_radius'`).Scan(&radiusMeters); err != nil || radiusMeters <= 0 {
			httpx.Fail(w, http.StatusServiceUnavailable, "GPS_RADIUS_NOT_CONFIGURED", "Pusat harus mengonfigurasi radius validasi GPS", nil)
			return
		}
		if err := tx.QueryRow(r.Context(), `SELECT ST_Distance(location,ST_SetSRID(ST_MakePoint($2,$3),4326)::geography) FROM customers WHERE id=$1 AND branch_id=$4 AND is_active AND location IS NOT NULL`, visit.CustomerID, visit.Longitude, visit.Latitude, *uc.BranchID).Scan(&distanceMeters); err != nil {
			httpx.Fail(w, http.StatusBadRequest, "CUSTOMER_LOCATION_REQUIRED", "pelanggan aktif dengan lokasi GPS tidak ditemukan pada cabang ini", nil)
			return
		}
		var reason *string
		if distanceMeters > radiusMeters {
			if visit.GPSWarnReason == nil || strings.TrimSpace(*visit.GPSWarnReason) == "" {
				httpx.Fail(w, http.StatusBadRequest, "GPS_REASON_REQUIRED", "alasan wajib diisi untuk check-in di luar radius; kunjungan tetap dapat dilanjutkan", map[string]any{"warning": true, "distanceMeters": distanceMeters, "radiusMeters": radiusMeters})
				return
			}
			trimmed := strings.TrimSpace(*visit.GPSWarnReason)
			reason = &trimmed
		}
		var visitID uuid.UUID
		if err := tx.QueryRow(r.Context(), `INSERT INTO visits(customer_id,sales_employee_id,branch_id,check_in_at,check_in_location,gps_warning_reason) SELECT $1,e.id,$2,$7::timestamptz,ST_SetSRID(ST_MakePoint($4,$3),4326)::geography,$5 FROM employees e JOIN customers c ON c.id=$1 AND c.branch_id=$2 WHERE e.user_id=$6 AND e.branch_id=$2 AND e.is_active RETURNING id`, visit.CustomerID, *uc.BranchID, visit.Latitude, visit.Longitude, reason, uc.UserID, visitedAt).Scan(&visitID); err != nil {
			httpx.Fail(w, http.StatusBadRequest, "VISIT_SYNC_FAILED", err.Error(), nil)
			return
		}
		appliedResult = map[string]any{"id": visitID, "gpsWarning": distanceMeters > radiusMeters, "distanceMeters": distanceMeters, "radiusMeters": radiusMeters}
		appliedAction, appliedEntityType = "visit.offline_applied", "visit"
	} else if body.EntityType == "customer" && !late {
		if uc.BranchID == nil {
			httpx.Fail(w, http.StatusBadRequest, "BRANCH_REQUIRED", "cabang wajib untuk sinkronisasi pelanggan", nil)
			return
		}
		var customer struct {
			Name        string    `json:"name"`
			Address     string    `json:"address"`
			Phone       string    `json:"phone"`
			Latitude    float64   `json:"latitude"`
			Longitude   float64   `json:"longitude"`
			PhotoFileID uuid.UUID `json:"photoFileId"`
		}
		payloadJSON, marshalErr := json.Marshal(body.Payload)
		if marshalErr != nil || json.Unmarshal(payloadJSON, &customer) != nil || customer.Name == "" || customer.Address == "" || customer.Phone == "" || customer.PhotoFileID == uuid.Nil || customer.Latitude < -90 || customer.Latitude > 90 || customer.Longitude < -180 || customer.Longitude > 180 {
			httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "data pelanggan offline tidak valid atau foto belum tersinkron", nil)
			return
		}
		var photoOK bool
		if err := tx.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM files WHERE id=$1 AND uploaded_by=$2 AND mime_type LIKE 'image/%')`, customer.PhotoFileID, uc.UserID).Scan(&photoOK); err != nil || !photoOK {
			httpx.Fail(w, http.StatusBadRequest, "PHOTO_REQUIRED", "foto pelanggan harus diunggah oleh pengguna ini", nil)
			return
		}
		var customerID uuid.UUID
		if err := tx.QueryRow(r.Context(), `INSERT INTO customers(branch_id,name,address,phone,location,photo_file_id) VALUES($1,$2,$3,$4,ST_SetSRID(ST_MakePoint($6,$5),4326)::geography,$7) RETURNING id`, *uc.BranchID, customer.Name, customer.Address, customer.Phone, customer.Latitude, customer.Longitude, customer.PhotoFileID).Scan(&customerID); err != nil {
			httpx.Fail(w, http.StatusConflict, "CUSTOMER_SYNC_FAILED", err.Error(), nil)
			return
		}
		appliedResult = map[string]any{"id": customerID}
		appliedAction, appliedEntityType = "customer.offline_applied", "customer"
	} else if body.EntityType == "photo" && !late {
		var photo struct {
			PhotoFileID uuid.UUID `json:"photoFileId"`
		}
		payloadJSON, marshalErr := json.Marshal(body.Payload)
		if marshalErr != nil || json.Unmarshal(payloadJSON, &photo) != nil || photo.PhotoFileID == uuid.Nil {
			httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "foto offline belum diunggah", nil)
			return
		}
		var photoOK bool
		if err := tx.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM files WHERE id=$1 AND uploaded_by=$2 AND mime_type LIKE 'image/%')`, photo.PhotoFileID, uc.UserID).Scan(&photoOK); err != nil || !photoOK {
			httpx.Fail(w, http.StatusBadRequest, "PHOTO_INVALID", "foto offline harus diunggah oleh pengguna ini", nil)
			return
		}
		appliedResult = map[string]any{"fileId": photo.PhotoFileID}
		appliedAction, appliedEntityType = "photo.offline_applied", "file"
	} else if body.EntityType == "manifest" && !late {
		if !isSalesOperator(uc) || uc.BranchID == nil {
			httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "manifest offline hanya dapat dibuat Sales pada cabangnya", nil)
			return
		}
		var manifest struct {
			Items []struct {
				ProductID uuid.UUID `json:"productId"`
				CarryPCS  int       `json:"carryQtyPcs"`
			} `json:"items"`
		}
		payloadJSON, marshalErr := json.Marshal(body.Payload)
		if marshalErr != nil || json.Unmarshal(payloadJSON, &manifest) != nil || len(manifest.Items) == 0 {
			httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "manifest offline memerlukan item produk", nil)
			return
		}
		var employeeID uuid.UUID
		if err := tx.QueryRow(r.Context(), `SELECT id FROM employees WHERE user_id=$1 AND branch_id=$2 AND is_active`, uc.UserID, *uc.BranchID).Scan(&employeeID); err != nil {
			httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "Sales aktif pada cabang tidak ditemukan", nil)
			return
		}
		manifestNumber := fmt.Sprintf("MF-%d", time.Now().UnixNano())
		var manifestID uuid.UUID
		if err := tx.QueryRow(r.Context(), `INSERT INTO sales_manifests(manifest_number,branch_id,sales_employee_id,manifest_date,status) VALUES($1,$2,$3,CURRENT_DATE,'open') RETURNING id`, manifestNumber, *uc.BranchID, employeeID).Scan(&manifestID); err != nil {
			httpx.Fail(w, http.StatusConflict, "MANIFEST_SYNC_FAILED", err.Error(), nil)
			return
		}
		seen := make(map[uuid.UUID]bool, len(manifest.Items))
		for _, item := range manifest.Items {
			if item.ProductID == uuid.Nil || item.CarryPCS < 0 || seen[item.ProductID] {
				httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "item manifest offline tidak valid", nil)
				return
			}
			seen[item.ProductID] = true
			var active bool
			if err := tx.QueryRow(r.Context(), `SELECT is_active FROM products WHERE id=$1`, item.ProductID).Scan(&active); err != nil || !active {
				httpx.Fail(w, http.StatusBadRequest, "PRODUCT_UNAVAILABLE", "produk manifest tidak ditemukan atau tidak aktif", nil)
				return
			}
			if _, err := tx.Exec(r.Context(), `INSERT INTO sales_manifest_items(manifest_id,product_id,carry_qty_pcs,remaining_qty_pcs) VALUES($1,$2,$3,$3)`, manifestID, item.ProductID, item.CarryPCS); err != nil {
				httpx.Fail(w, http.StatusConflict, "MANIFEST_SYNC_FAILED", err.Error(), nil)
				return
			}
		}
		appliedResult = map[string]any{"id": manifestID, "manifestNumber": manifestNumber}
		appliedAction, appliedEntityType = "sales_manifest.offline_applied", "sales_manifest"
	} else if body.EntityType == "biop" && !late {
		if uc.BranchID == nil {
			httpx.Fail(w, http.StatusBadRequest, "BRANCH_REQUIRED", "cabang wajib untuk sinkronisasi BIOP", nil)
			return
		}
		if err := requireRole(uc, "BRANCH_OWNER", "BRANCH_ADMIN", "SALES"); err != nil {
			httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "tidak diizinkan", nil)
			return
		}
		var expense struct {
			CategoryID  uuid.UUID  `json:"categoryId"`
			AmountIDR   int64      `json:"amountIdr"`
			Description string     `json:"description"`
			Date        string     `json:"expenseDate"`
			PhotoFileID *uuid.UUID `json:"photoFileId"`
		}
		payloadJSON, marshalErr := json.Marshal(body.Payload)
		if marshalErr != nil || json.Unmarshal(payloadJSON, &expense) != nil || expense.CategoryID == uuid.Nil || expense.AmountIDR <= 0 {
			httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "payload BIOP offline tidak valid", nil)
			return
		}
		if expense.Date != "" {
			if _, err := time.Parse("2006-01-02", expense.Date); err != nil {
				httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "tanggal BIOP tidak valid", nil)
				return
			}
		}
		var categoryActive bool
		if err := tx.QueryRow(r.Context(), `SELECT is_active FROM expense_categories WHERE id=$1`, expense.CategoryID).Scan(&categoryActive); err != nil || !categoryActive {
			httpx.Fail(w, http.StatusBadRequest, "BIOP_CATEGORY_UNAVAILABLE", "kategori BIOP tidak ditemukan atau tidak aktif", nil)
			return
		}
		if expense.PhotoFileID != nil {
			var photoOK bool
			if err := tx.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM files WHERE id=$1 AND uploaded_by=$2 AND mime_type LIKE 'image/%')`, *expense.PhotoFileID, uc.UserID).Scan(&photoOK); err != nil || !photoOK {
				httpx.Fail(w, http.StatusBadRequest, "PHOTO_INVALID", "bukti BIOP harus berupa foto yang diunggah oleh pengguna ini", nil)
				return
			}
		}
		var expenseID uuid.UUID
		if err := tx.QueryRow(r.Context(), `INSERT INTO biop_expenses(branch_id,category_id,amount_idr,description,expense_date,photo_file_id,recorded_by,status) VALUES($1,$2,$3,$4,COALESCE(NULLIF($5,'')::date,CURRENT_DATE),$6,$7,'pending') RETURNING id`, *uc.BranchID, expense.CategoryID, expense.AmountIDR, expense.Description, expense.Date, expense.PhotoFileID, uc.UserID).Scan(&expenseID); err != nil {
			httpx.Fail(w, http.StatusBadRequest, "BIOP_SYNC_FAILED", err.Error(), nil)
			return
		}
		appliedResult = map[string]any{"id": expenseID, "status": "pending"}
		appliedAction, appliedEntityType = "biop.offline_applied", "biop_expense"
	} else if body.EntityType == "return" && !late {
		var request struct {
			CustomerID uuid.UUID `json:"customerId"`
			Items      []struct {
				ProductID         uuid.UUID `json:"productId"`
				QtyPCS            int       `json:"qtyPcs"`
				ExchangeProductID uuid.UUID `json:"exchangeProductId"`
				ExchangeQtyPCS    int       `json:"exchangeQtyPcs"`
			} `json:"items"`
		}
		payloadJSON, marshalErr := json.Marshal(body.Payload)
		if marshalErr != nil || json.Unmarshal(payloadJSON, &request) != nil || request.CustomerID == uuid.Nil || len(request.Items) == 0 {
			httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "payload retur offline tidak valid", nil)
			return
		}
		var branchID uuid.UUID
		if err := tx.QueryRow(r.Context(), `SELECT branch_id FROM customers WHERE id=$1 AND is_active`, request.CustomerID).Scan(&branchID); err != nil {
			httpx.Fail(w, http.StatusNotFound, "NOT_FOUND", "pelanggan retur tidak ditemukan", nil)
			return
		}
		if uc.RoleCode != "CENTRAL" && (uc.BranchID == nil || *uc.BranchID != branchID) {
			httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "pelanggan di luar cabang", nil)
			return
		}
		if uc.RoleCode == "PARTNER" {
			var owns bool
			if err := tx.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM partner_accounts WHERE user_id=$1 AND customer_id=$2)`, uc.UserID, request.CustomerID).Scan(&owns); err != nil || !owns {
				httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "retur hanya dapat dibuat untuk toko sendiri", nil)
				return
			}
		}
		seen := make(map[uuid.UUID]bool, len(request.Items))
		for _, item := range request.Items {
			if item.ProductID == uuid.Nil || item.QtyPCS <= 0 || item.ExchangeProductID == uuid.Nil || item.ExchangeQtyPCS <= 0 || seen[item.ProductID] {
				httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "item retur offline tidak valid", nil)
				return
			}
			seen[item.ProductID] = true
		}
		var returnID uuid.UUID
		if err := tx.QueryRow(r.Context(), `INSERT INTO return_requests(branch_id,customer_id,status) VALUES($1,$2,'requested') RETURNING id`, branchID, request.CustomerID).Scan(&returnID); err != nil {
			httpx.Fail(w, http.StatusConflict, "RETURN_SYNC_FAILED", err.Error(), nil)
			return
		}
		for _, item := range request.Items {
			if _, err := tx.Exec(r.Context(), `INSERT INTO return_request_items(return_id,product_id,qty_pcs,exchange_product_id,exchange_qty_pcs) VALUES($1,$2,$3,$4,$5)`, returnID, item.ProductID, item.QtyPCS, item.ExchangeProductID, item.ExchangeQtyPCS); err != nil {
				httpx.Fail(w, http.StatusBadRequest, "RETURN_SYNC_FAILED", err.Error(), nil)
				return
			}
		}
		appliedResult = map[string]any{"id": returnID, "status": "requested"}
		appliedAction, appliedEntityType = "return.offline_applied", "return"
	}
	if appliedResult != nil {
		if _, err := tx.Exec(r.Context(), `UPDATE sync_outbox SET status='applied' WHERE id=$1`, outboxID); err != nil {
			httpx.Fail(w, http.StatusInternalServerError, "SYNC_WRITE_FAILED", err.Error(), nil)
			return
		}
		status = "applied"
	}
	if body.EntityType == "sale" && !late && status != "applied" {
		// A stock conflict must remain visible to Admin and must never apply a
		// partial sale or stock movement. Keep the original payload in the outbox
		// and attach the observed stock balances for review.
		var sale salePayload
		payloadJSON, marshalErr := json.Marshal(body.Payload)
		if marshalErr != nil || json.Unmarshal(payloadJSON, &sale) != nil {
			httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "payload penjualan offline tidak valid", nil)
			return
		}
		requestedByProduct := make(map[uuid.UUID]int, len(sale.Items))
		productOrder := make([]uuid.UUID, 0, len(sale.Items))
		for _, item := range sale.Items {
			if _, exists := requestedByProduct[item.ProductID]; !exists {
				productOrder = append(productOrder, item.ProductID)
			}
			requestedByProduct[item.ProductID] += item.QtyPCS
		}
		stockSnapshot := make([]map[string]any, 0, len(productOrder))
		for _, productID := range productOrder {
			var available int
			if err := tx.QueryRow(r.Context(), `SELECT COALESCE((SELECT qty_pcs FROM inventory_balances WHERE branch_id=$1 AND product_id=$2),0)`, *uc.BranchID, productID).Scan(&available); err != nil {
				httpx.Fail(w, 500, "SYNC_CONFLICT_WRITE_FAILED", err.Error(), nil)
				return
			}
			requested := requestedByProduct[productID]
			stockSnapshot = append(stockSnapshot, map[string]any{"productId": productID, "requestedQtyPcs": requested, "availableQtyPcs": available, "sufficient": available >= requested})
		}
		allSufficient := true
		for _, item := range stockSnapshot {
			if item["sufficient"] != true {
				allSufficient = false
				break
			}
		}
		if !allSufficient {
			status = "conflict"
			if _, err := tx.Exec(r.Context(), `UPDATE sync_outbox SET status='conflict' WHERE id=$1`, outboxID); err != nil {
				httpx.Fail(w, 500, "SYNC_CONFLICT_WRITE_FAILED", err.Error(), nil)
				return
			}
			if _, err := tx.Exec(r.Context(), `INSERT INTO sync_conflicts(device_id,sync_outbox_id,entity_type,client_payload,server_payload,status) VALUES($1,$2,$3,$4::jsonb,$5::jsonb,'open') ON CONFLICT(sync_outbox_id) WHERE sync_outbox_id IS NOT NULL DO NOTHING`, body.DeviceID, outboxID, body.EntityType, body.Payload, map[string]any{"reason": "insufficient_stock", "items": stockSnapshot}); err != nil {
				httpx.Fail(w, 500, "SYNC_CONFLICT_WRITE_FAILED", err.Error(), nil)
				return
			}
		} else {
			// Stock was concurrently consumed after the initial snapshot. Store
			// the conflict and accurate current balances; transaction and stock
			// writes from insertSaleTx were rolled back with this savepoint.
			status = "conflict"
			if _, err := tx.Exec(r.Context(), `UPDATE sync_outbox SET status='conflict' WHERE id=$1`, outboxID); err != nil {
				httpx.Fail(w, 500, "SYNC_CONFLICT_WRITE_FAILED", err.Error(), nil)
				return
			}
			if _, err := tx.Exec(r.Context(), `INSERT INTO sync_conflicts(device_id,sync_outbox_id,entity_type,client_payload,server_payload,status) VALUES($1,$2,$3,$4::jsonb,$5::jsonb,'open') ON CONFLICT(sync_outbox_id) WHERE sync_outbox_id IS NOT NULL DO NOTHING`, body.DeviceID, outboxID, body.EntityType, body.Payload, map[string]any{"reason": "concurrent_stock_change", "items": stockSnapshot}); err != nil {
				httpx.Fail(w, 500, "SYNC_CONFLICT_WRITE_FAILED", err.Error(), nil)
				return
			}
		}
	}
	if late {
		lateSnapshot := map[string]any{"reason": "late_after_closing", "message": "Payload dipertahankan dan menunggu mekanisme koreksi historis; tidak diterapkan diam-diam setelah closing."}
		if _, err := tx.Exec(r.Context(), `INSERT INTO sync_conflicts(device_id,sync_outbox_id,entity_type,client_payload,server_payload,status) VALUES($1,$2,$3,$4::jsonb,$5::jsonb,'open') ON CONFLICT(sync_outbox_id) WHERE sync_outbox_id IS NOT NULL DO NOTHING`, body.DeviceID, outboxID, body.EntityType, body.Payload, lateSnapshot); err != nil {
			httpx.Fail(w, 500, "SYNC_CONFLICT_WRITE_FAILED", err.Error(), nil)
			return
		}
	}
	if err := tx.Commit(r.Context()); err != nil {
		httpx.Fail(w, 500, "SYNC_WRITE_FAILED", err.Error(), nil)
		return
	}
	if appliedResult != nil {
		if auditEntityID, ok := syncAppliedAuditEntityID(appliedResult); ok {
			s.audit(r.Context(), uc, appliedAction, appliedEntityType, auditEntityID, map[string]any{"idempotencyKey": body.IdempotencyKey, "result": appliedResult})
		}
		httpx.JSON(w, http.StatusAccepted, map[string]any{"status": status, "result": appliedResult}, nil)
		return
	}
	httpx.JSON(w, 202, map[string]string{"status": status}, nil)
}

func (s *Server) syncRetry(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	tag, err := s.pool.Exec(r.Context(), `
		UPDATE sync_outbox SET status='pending', attempts=attempts+1
		WHERE status='failed' AND attempts < 8
		AND device_id IN (SELECT id FROM sync_devices WHERE user_id=$1)
	`, uc.UserID)
	if err != nil {
		httpx.Fail(w, 500, "RETRY_FAILED", err.Error(), nil)
		return
	}
	httpx.JSON(w, 200, map[string]any{"requeued": tag.RowsAffected()}, nil)
}

func (s *Server) syncStatus(w http.ResponseWriter, r *http.Request) {
	httpx.JSON(w, http.StatusOK, map[string]string{"status": "ok"}, nil)
}

func syncAppliedAuditEntityID(result map[string]any) (string, bool) {
	for _, key := range []string{"id", "fileId"} {
		value, exists := result[key]
		if !exists || value == nil {
			continue
		}
		id := strings.TrimSpace(fmt.Sprint(value))
		if id != "" && id != "<nil>" {
			return id, true
		}
	}
	return "", false
}

func (s *Server) notificationRoutes() http.Handler {
	r := chi.NewRouter()
	r.Get("/", s.listNotifications)
	r.Get("/push-status", s.pushStatus)
	r.Post("/read-all", s.readAllNotifications)
	r.Post("/{id}/read", s.readNotification)
	r.Post("/devices", s.registerPushToken)
	r.Delete("/devices", s.deletePushToken)
	return r
}

func (s *Server) pushStatus(w http.ResponseWriter, r *http.Request) {
	httpx.JSON(w, 200, map[string]any{
		"fcmConfigured":  s.push.Configured("fcm"),
		"apnsConfigured": s.push.Configured("apns"),
		"internal":       true,
	}, nil)
}

func (s *Server) listNotifications(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	limit := 50
	if raw := r.URL.Query().Get("limit"); raw != "" {
		if n, err := strconv.Atoi(raw); err == nil && n > 0 {
			if n > 100 {
				n = 100
			}
			limit = n
		}
	}
	query := `SELECT id,title,body,deep_link,read_at,created_at FROM notifications WHERE user_id=$1`
	args := []any{uc.UserID}
	if r.URL.Query().Get("unread") == "true" {
		query += ` AND read_at IS NULL`
	}
	query += ` ORDER BY created_at DESC LIMIT $2`
	args = append(args, limit)
	rows, err := s.pool.Query(r.Context(), query, args...)
	if err != nil {
		httpx.Fail(w, 500, "NOTIFICATIONS_FAILED", err.Error(), nil)
		return
	}
	defer rows.Close()
	list := []map[string]any{}
	for rows.Next() {
		var id uuid.UUID
		var title, body string
		var deepLink *string
		var readAt *time.Time
		var created time.Time
		if err := rows.Scan(&id, &title, &body, &deepLink, &readAt, &created); err != nil {
			httpx.Fail(w, 500, "NOTIFICATIONS_FAILED", err.Error(), nil)
			return
		}
		list = append(list, map[string]any{"id": id, "title": title, "body": body, "deepLink": deepLink, "readAt": readAt, "createdAt": created})
	}
	if err := rows.Err(); err != nil {
		httpx.Fail(w, 500, "NOTIFICATIONS_FAILED", err.Error(), nil)
		return
	}
	httpx.JSON(w, http.StatusOK, list, nil)
}

func (s *Server) readNotification(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpx.Fail(w, 400, "BAD_REQUEST", "id not valid", nil)
		return
	}
	tag, err := s.pool.Exec(r.Context(), `UPDATE notifications SET read_at=COALESCE(read_at,now()) WHERE id=$1 AND user_id=$2`, id, uc.UserID)
	if err != nil {
		httpx.Fail(w, 500, "NOTIFICATIONS_FAILED", err.Error(), nil)
		return
	}
	if tag.RowsAffected() == 0 {
		httpx.Fail(w, 404, "NOT_FOUND", "notifikasi tidak ditemukan", nil)
		return
	}
	httpx.JSON(w, 200, map[string]string{"status": "read"}, nil)
}

func (s *Server) registerPushToken(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	var body struct {
		Platform string `json:"platform"`
		Token    string `json:"token"`
	}
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 16<<10)).Decode(&body) != nil || (body.Platform != "fcm" && body.Platform != "apns") || len(body.Token) < 16 || len(body.Token) > 4096 {
		httpx.Fail(w, 400, "BAD_REQUEST", "platform fcm/apns dan device token valid wajib", nil)
		return
	}
	_, err := s.pool.Exec(r.Context(), `INSERT INTO device_push_tokens(user_id,platform,token) VALUES($1,$2,$3) ON CONFLICT(user_id,platform,token) DO UPDATE SET updated_at=now()`, uc.UserID, body.Platform, body.Token)
	if err != nil {
		httpx.Fail(w, 500, "PUSH_TOKEN_FAILED", err.Error(), nil)
		return
	}
	httpx.JSON(w, 200, map[string]string{"status": "registered"}, nil)
}

func (s *Server) deletePushToken(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	var body struct {
		Platform string `json:"platform"`
		Token    string `json:"token"`
	}
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 16<<10)).Decode(&body) != nil || (body.Platform != "fcm" && body.Platform != "apns") || body.Token == "" {
		httpx.Fail(w, 400, "BAD_REQUEST", "platform dan token wajib", nil)
		return
	}
	tag, err := s.pool.Exec(r.Context(), `DELETE FROM device_push_tokens WHERE user_id=$1 AND platform=$2 AND token=$3`, uc.UserID, body.Platform, body.Token)
	if err != nil {
		httpx.Fail(w, 500, "PUSH_TOKEN_FAILED", err.Error(), nil)
		return
	}
	httpx.JSON(w, 200, map[string]any{"deleted": tag.RowsAffected()}, nil)
}

func (s *Server) readAllNotifications(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if _, err := s.pool.Exec(r.Context(), `UPDATE notifications SET read_at=now() WHERE user_id=$1 AND read_at IS NULL`, uc.UserID); err != nil {
		httpx.Fail(w, 500, "NOTIFICATIONS_FAILED", err.Error(), nil)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]string{"status": "ok"}, nil)
}

func (s *Server) announcementRoutes() http.Handler {
	r := chi.NewRouter()
	r.Get("/", s.listAnnouncements)
	r.Post("/", s.publishAnnouncement)
	return r
}

func (s *Server) listAnnouncements(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	rows, err := s.pool.Query(r.Context(), `SELECT id,title,body,published_at FROM announcements WHERE ($1='CENTRAL' OR branch_id IS NULL OR branch_id=COALESCE($2::uuid,(SELECT c.branch_id FROM partner_accounts pa JOIN customers c ON c.id=pa.customer_id WHERE pa.user_id=$3))) AND (target_roles IS NULL OR $1=ANY(target_roles)) ORDER BY published_at DESC LIMIT 100`, uc.RoleCode, uc.BranchID, uc.UserID)
	if err != nil {
		httpx.Fail(w, 500, "ANNOUNCEMENTS_FAILED", err.Error(), nil)
		return
	}
	defer rows.Close()
	list := []map[string]any{}
	for rows.Next() {
		var id uuid.UUID
		var title, body string
		var pub time.Time
		_ = rows.Scan(&id, &title, &body, &pub)
		list = append(list, map[string]any{"id": id, "title": title, "body": body, "publishedAt": pub})
	}
	httpx.JSON(w, http.StatusOK, list, nil)
}

func (s *Server) publishAnnouncement(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if uc.RoleCode != "CENTRAL" && uc.RoleCode != "BRANCH_ADMIN" {
		httpx.Fail(w, 403, "FORBIDDEN", "Pusat atau Admin Cabang diperlukan", nil)
		return
	}
	var body struct {
		Title       string     `json:"title"`
		Body        string     `json:"body"`
		BranchID    *uuid.UUID `json:"branchId"`
		TargetRoles []string   `json:"targetRoles"`
		DeepLink    string     `json:"deepLink"`
	}
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 64<<10)).Decode(&body) != nil || strings.TrimSpace(body.Title) == "" || strings.TrimSpace(body.Body) == "" || len(body.Title) > 160 || len(body.Body) > 10000 {
		httpx.Fail(w, 400, "BAD_REQUEST", "title dan body wajib", nil)
		return
	}
	if len(body.TargetRoles) > 0 {
		allowed := map[string]bool{"CENTRAL": true, "BRANCH_OWNER": true, "BRANCH_ADMIN": true, "WAREHOUSE": true, "SALES": true, "SALES_RETAIL": true, "PARTNER": true}
		for _, role := range body.TargetRoles {
			if !allowed[role] {
				httpx.Fail(w, 400, "BAD_REQUEST", "targetRoles berisi role yang tidak dikenal", nil)
				return
			}
		}
	}
	if uc.RoleCode == "BRANCH_ADMIN" {
		if uc.BranchID == nil {
			httpx.Fail(w, 403, "BRANCH_REQUIRED", "branch context required", nil)
			return
		}
		body.BranchID = uc.BranchID
	}
	tx, err := s.pool.Begin(r.Context())
	if err != nil {
		httpx.Fail(w, 500, "ANNOUNCEMENTS_FAILED", err.Error(), nil)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	var id uuid.UUID
	err = tx.QueryRow(r.Context(), `INSERT INTO announcements(title,body,target_roles,branch_id,published_by) VALUES($1,$2,$3,$4,$5) RETURNING id`, strings.TrimSpace(body.Title), strings.TrimSpace(body.Body), body.TargetRoles, body.BranchID, uc.UserID).Scan(&id)
	if err != nil {
		httpx.Fail(w, 500, "ANNOUNCEMENTS_FAILED", err.Error(), nil)
		return
	}
	rows, err := tx.Query(r.Context(), `INSERT INTO notifications(user_id,title,body,deep_link) SELECT DISTINCT u.id,$1,$2,NULLIF($3,'') FROM users u WHERE u.is_active AND EXISTS (SELECT 1 FROM user_roles ur JOIN roles ro ON ro.id=ur.role_id WHERE ur.user_id=u.id AND ($5::text[] IS NULL OR ro.code=ANY($5))) AND ($4::uuid IS NULL OR EXISTS (SELECT 1 FROM employees e WHERE e.user_id=u.id AND e.branch_id=$4) OR EXISTS (SELECT 1 FROM partner_accounts pa JOIN customers c ON c.id=pa.customer_id WHERE pa.user_id=u.id AND c.branch_id=$4)) RETURNING user_id`, body.Title, body.Body, body.DeepLink, body.BranchID, body.TargetRoles)
	if err != nil {
		httpx.Fail(w, 500, "ANNOUNCEMENT_NOTIFY_FAILED", err.Error(), nil)
		return
	}
	recipients := 0
	recipientIDs := make([]uuid.UUID, 0)
	for rows.Next() {
		var uid uuid.UUID
		if err := rows.Scan(&uid); err != nil {
			rows.Close()
			httpx.Fail(w, 500, "ANNOUNCEMENT_NOTIFY_FAILED", err.Error(), nil)
			return
		}
		recipients++
		recipientIDs = append(recipientIDs, uid)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		httpx.Fail(w, 500, "ANNOUNCEMENT_NOTIFY_FAILED", err.Error(), nil)
		return
	}
	rows.Close()
	if err := tx.Commit(r.Context()); err != nil {
		httpx.Fail(w, 500, "ANNOUNCEMENTS_FAILED", err.Error(), nil)
		return
	}
	if len(recipientIDs) > 0 {
		go s.dispatchAnnouncementPush(recipientIDs, body.Title, body.Body, body.DeepLink)
	}
	httpx.JSON(w, 201, map[string]any{"id": id, "recipients": recipients}, nil)
}

func (s *Server) dispatchAnnouncementPush(recipients []uuid.UUID, title, body, deepLink string) {
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	semaphore := make(chan struct{}, 8)
	var wg sync.WaitGroup
	for _, userID := range recipients {
		select {
		case semaphore <- struct{}{}:
		case <-ctx.Done():
			wg.Wait()
			return
		}
		wg.Add(1)
		go func(userID uuid.UUID) {
			defer wg.Done()
			defer func() { <-semaphore }()
			rows, err := s.pool.Query(ctx, `SELECT platform,token FROM device_push_tokens WHERE user_id=$1`, userID)
			if err != nil {
				slog.Warn("announcement push token lookup failed", "user_id", userID, "err", err)
				return
			}
			type device struct{ platform, token string }
			devices := make([]device, 0)
			for rows.Next() {
				var d device
				if err := rows.Scan(&d.platform, &d.token); err != nil {
					slog.Warn("announcement push token scan failed", "user_id", userID, "err", err)
					rows.Close()
					return
				}
				devices = append(devices, d)
			}
			if err := rows.Err(); err != nil {
				slog.Warn("announcement push token read failed", "user_id", userID, "err", err)
				rows.Close()
				return
			}
			rows.Close()
			for _, d := range devices {
				if !s.push.Configured(d.platform) {
					continue
				}
				if err := s.push.Send(ctx, d.platform, d.token, title, body, deepLink); err != nil {
					slog.Warn("announcement push delivery failed", "user_id", userID, "platform", d.platform, "err", err)
				}
			}
		}(userID)
	}
	wg.Wait()
}

func (s *Server) fileRoutes() http.Handler {
	r := chi.NewRouter()
	r.Post("/upload", s.uploadFile)
	r.Get("/{id}/download", s.downloadFile)
	return r
}

func (s *Server) uploadFile(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if err := r.ParseMultipartForm(10 << 20); err != nil {
		httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "multipart required", nil)
		return
	}
	file, header, err := r.FormFile("file")
	if err != nil {
		httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "file required", nil)
		return
	}
	defer file.Close()
	id := uuid.New()
	dest := filepath.Join(s.cfg.StoragePath, id.String())
	_ = os.MkdirAll(s.cfg.StoragePath, 0o755)
	out, err := os.Create(dest)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer out.Close()
	hasher := sha256.New()
	written, _ := io.Copy(io.MultiWriter(out, hasher), file)
	_, _ = s.pool.Exec(r.Context(), `
		INSERT INTO files (id, storage_path, mime_type, size_bytes, uploaded_by, sha256)
		VALUES ($1,$2,$3,$4,$5,$6)
	`, id, dest, header.Header.Get("Content-Type"), written, uc.UserID, hex.EncodeToString(hasher.Sum(nil)))
	httpx.JSON(w, http.StatusCreated, map[string]any{"id": id}, nil)
}

func (s *Server) downloadFile(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	id := chi.URLParam(r, "id")
	var path, mime string
	var uploader *uuid.UUID
	var branchID *uuid.UUID
	if err := s.pool.QueryRow(r.Context(), `
		SELECT f.storage_path,f.mime_type,f.uploaded_by,COALESCE(e.branch_id,c.branch_id)
		FROM files f
		LEFT JOIN employees e ON e.user_id=f.uploaded_by
		LEFT JOIN partner_accounts pa ON pa.user_id=f.uploaded_by
		LEFT JOIN customers c ON c.id=pa.customer_id
		WHERE f.id=$1
	`, id).Scan(&path, &mime, &uploader, &branchID); err != nil {
		httpx.Fail(w, http.StatusNotFound, "NOT_FOUND", "file tidak ditemukan", nil)
		return
	}
	if uc.RoleCode != "CENTRAL" {
		allowed := uploader != nil && *uploader == uc.UserID
		if !allowed && rbac.Require(uc, "product.read") == nil {
			_ = s.pool.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM product_photos pp JOIN products p ON p.id=pp.product_id AND p.is_active WHERE pp.file_id=$1)`, id).Scan(&allowed)
		}
		if !allowed && uc.RoleCode != "PARTNER" && uc.BranchID != nil && branchID != nil {
			allowed = *uc.BranchID == *branchID
		}
		if !allowed {
			httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "file di luar kewenangan", nil)
			return
		}
	}
	w.Header().Set("Content-Type", mime)
	http.ServeFile(w, r, path)
}

func (s *Server) systemRoutes() http.Handler {
	r := chi.NewRouter()
	r.Get("/settings", s.getSettings)
	r.Put("/settings/gps-validation-radius", s.setGPSValidationRadius)
	r.Get("/status", s.systemStatus)
	r.Get("/metrics", s.systemMetrics)
	r.Get("/metrics/prometheus", s.systemPrometheusMetrics)
	r.Get("/backups", s.backupList)
	r.Post("/backups", s.createBackup)
	r.Post("/backups/{id}/verify", s.verifyBackup)
	return r
}

func (s *Server) systemMetrics(w http.ResponseWriter, r *http.Request) {
	start := time.Now()
	dbOK := s.pool.Ping(r.Context()) == nil
	httpx.JSON(w, 200, map[string]any{
		"database": dbOK, "databaseLatencyMs": time.Since(start).Milliseconds(),
		"fcmConfigured": s.push.Configured("fcm"), "apnsConfigured": s.push.Configured("apns"),
		"pushDelivery": map[string]any{
			"scope":     "process_since_startup",
			"providers": s.push.DeliveryMetrics(),
		},
	}, nil)
}

func (s *Server) systemPrometheusMetrics(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "text/plain; version=0.0.4; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write([]byte(push.PrometheusDeliveryMetrics(s.push.DeliveryMetrics())))
}

func (s *Server) setGPSValidationRadius(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if uc.RoleCode != "CENTRAL" {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "radius GPS hanya dapat dikonfigurasi Pusat", nil)
		return
	}
	var body struct {
		RadiusMeters float64 `json:"radiusMeters"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&body); err != nil || body.RadiusMeters <= 0 {
		httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "radiusMeters harus lebih besar dari nol", nil)
		return
	}
	_, err := s.pool.Exec(r.Context(), `INSERT INTO system_settings(key,value,updated_at) VALUES('gps_validation_radius',jsonb_build_object('radiusMeters',$1::float8),now()) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value,updated_at=now()`, body.RadiusMeters)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SETTING_UPDATE_FAILED", err.Error(), nil)
		return
	}
	s.audit(r.Context(), uc, "system.gps_validation_radius.update", "system_setting", nil, map[string]any{"radiusMeters": body.RadiusMeters})
	httpx.JSON(w, http.StatusOK, map[string]any{"radiusMeters": body.RadiusMeters}, nil)
}

func (s *Server) getSettings(w http.ResponseWriter, r *http.Request) {
	rows, _ := s.pool.Query(r.Context(), `SELECT key, value FROM system_settings`)
	defer rows.Close()
	out := map[string]any{}
	for rows.Next() {
		var k string
		var v []byte
		_ = rows.Scan(&k, &v)
		out[k] = json.RawMessage(v)
	}
	httpx.JSON(w, http.StatusOK, out, nil)
}

func (s *Server) systemStatus(w http.ResponseWriter, r *http.Request) {
	httpx.JSON(w, http.StatusOK, map[string]any{
		"api": "ok", "environment": s.cfg.Env, "version": "0.1.0-imp-exec-001",
	}, nil)
}

func (s *Server) auditRoutes() http.Handler {
	r := chi.NewRouter()
	r.Get("/", s.listAuditLogs)
	return r
}

func (s *Server) listAuditLogs(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	query := `SELECT id, action, entity_type, entity_id, created_at FROM audit_logs ORDER BY created_at DESC LIMIT 100`
	args := []any{}
	if uc.RoleCode != "CENTRAL" {
		if uc.BranchID == nil {
			httpx.Fail(w, http.StatusForbidden, "BRANCH_REQUIRED", "konteks cabang tidak tersedia", nil)
			return
		}
		query = `SELECT a.id, a.action, a.entity_type, a.entity_id, a.created_at FROM audit_logs a
			WHERE a.branch_id=$1
			ORDER BY a.created_at DESC LIMIT 100`
		args = append(args, *uc.BranchID)
	}
	rows, err := s.pool.Query(r.Context(), query, args...)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer rows.Close()
	var list []map[string]any
	for rows.Next() {
		var id uuid.UUID
		var action, etype string
		var eid *uuid.UUID
		var at time.Time
		if err := rows.Scan(&id, &action, &etype, &eid, &at); err != nil {
			httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
			return
		}
		list = append(list, map[string]any{"id": id, "action": action, "entityType": etype, "entityId": eid, "createdAt": at})
	}
	if err := rows.Err(); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	httpx.JSON(w, http.StatusOK, list, nil)
}

func (s *Server) backupList(w http.ResponseWriter, r *http.Request) {
	rows, err := s.pool.Query(r.Context(), `SELECT id, backup_type, storage_path, checksum_sha256, created_at, verified_at FROM backup_records ORDER BY created_at DESC`)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "BACKUP_LIST_FAILED", "backup records could not be read", nil)
		return
	}
	defer rows.Close()
	list := make([]map[string]any, 0)
	for rows.Next() {
		var id uuid.UUID
		var typ, path string
		var sum *string
		var at time.Time
		var verifiedAt *time.Time
		if err := rows.Scan(&id, &typ, &path, &sum, &at, &verifiedAt); err != nil {
			httpx.Fail(w, http.StatusInternalServerError, "BACKUP_LIST_FAILED", "backup records could not be read", nil)
			return
		}
		list = append(list, map[string]any{"id": id, "type": typ, "path": path, "checksum": sum, "createdAt": at, "verifiedAt": verifiedAt})
	}
	if err := rows.Err(); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "BACKUP_LIST_FAILED", "backup records could not be read", nil)
		return
	}
	httpx.JSON(w, http.StatusOK, list, nil)
}

func fmtBackupName() string {
	return fmt.Sprintf("backup-%d.sql", time.Now().Unix())
}
