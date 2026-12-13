package server

import (
	"context"
	"log/slog"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	chimw "github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/cors"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/kmsitcomputer/nka-dms/apps/api/internal/auth"
	"github.com/kmsitcomputer/nka-dms/apps/api/internal/config"
	"github.com/kmsitcomputer/nka-dms/apps/api/internal/httpx"
	"github.com/kmsitcomputer/nka-dms/apps/api/internal/middleware"
	"github.com/kmsitcomputer/nka-dms/apps/api/internal/push"
	"github.com/kmsitcomputer/nka-dms/apps/api/internal/rbac"
)

type Server struct {
	cfg  config.Config
	pool *pgxpool.Pool
	push *push.Sender
}

func New(cfg config.Config, pool *pgxpool.Pool) *Server {
	return &Server{cfg: cfg, pool: pool, push: push.New(push.Config{FCMServiceAccountJSON: cfg.FCMServiceAccountJSON, FCMServiceAccountFile: cfg.FCMServiceAccountFile, APNSKeyFile: cfg.APNSKeyFile, APNSKeyID: cfg.APNSKeyID, APNSTeamID: cfg.APNSTeamID, APNSTopic: cfg.APNSTopic, APNSProduction: cfg.APNSProduction})}
}

func (s *Server) Router() http.Handler {
	r := chi.NewRouter()
	r.Use(chimw.RealIP, chimw.Recoverer, middleware.RequestID, middleware.Logger, middleware.SecurityHeaders)
	r.Use(cors.Handler(cors.Options{
		AllowedOrigins:   s.cfg.CORSOrigins,
		AllowedMethods:   []string{"GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"},
		AllowedHeaders:   []string{"Accept", "Authorization", "Content-Type", "X-Request-ID", "Idempotency-Key"},
		AllowCredentials: true,
		MaxAge:           300,
	}))

	r.Get("/healthz", s.healthz)
	r.Get("/readyz", s.readyz)

	r.Route("/api/v1", func(api chi.Router) {
		api.Mount("/auth", s.authRoutes())
		api.Mount("/public", s.publicRoutes())
		api.Group(func(priv chi.Router) {
			priv.Use(s.authenticate)
			priv.Mount("/company", permissionMethods(s.companyRoutes(), []string{"company.read"}, []string{"company.write"}))
			priv.Mount("/branches", permissionMethods(s.branchRoutes(), []string{"branch.read"}, []string{"branch.write"}))
			priv.Mount("/employees", permissionMethods(s.employeeRoutes(), []string{"user.read"}, []string{"user.write"}))
			priv.Mount("/partner-accounts", permissionMethods(s.partnerAccountRoutes(), []string{"user.read"}, []string{"user.write"}))
			priv.Mount("/roles", permissionMethods(s.roleRoutes(), []string{"user.read"}, []string{"user.write"}))
			priv.Mount("/products", permissionMethods(s.productRoutes(), []string{"product.read"}, []string{"product.write"}))
			priv.Mount("/pricing", permissionMethods(s.pricingRoutes(), []string{"product.read"}, []string{"pricing.write"}))
			priv.Mount("/suppliers", permissionMethods(s.supplierRoutes(), []string{"inventory.read"}, []string{"inventory.write"}))
			priv.Mount("/goods-receipts", permissionMethods(s.goodsReceiptRoutes(), []string{"inventory.read"}, []string{"inventory.write"}))
			priv.Mount("/distribution", permissionMethods(s.distributionRoutes(), []string{"inventory.read"}, []string{"inventory.write"}))
			priv.Mount("/inventory", permissionMethods(s.inventoryRoutes(), []string{"inventory.read"}, []string{"inventory.write"}))
			priv.Mount("/stock-opnames", permissionMethods(s.opnameRoutes(), []string{"inventory.read"}, []string{"inventory.write"}))
			priv.Mount("/stock-adjustments", permissionMethods(s.adjustmentRoutes(), []string{"inventory.read"}, []string{"inventory.write"}))
			priv.Mount("/sales-manifests", manifestPermissionMethods(s.manifestRoutes()))
			priv.Mount("/customers", denyRoles(permissionMethods(s.customerRoutes(), []string{"customer.read"}, []string{"customer.write"}), "SALES_RETAIL"))
			priv.Mount("/customer-reassignments", s.customerTransferRoutes())
			priv.Mount("/routing", denyRoles(permissionMethods(s.routingRoutes(), []string{"sales.read", "sales.own"}, []string{"sales.write", "sales.own"}), "SALES_RETAIL"))
			priv.Mount("/sales-routes", denyRoles(permissionMethods(s.routeVisitRoutes(), []string{"sales.read", "sales.own"}, []string{"sales.write", "sales.own"}), "SALES_RETAIL"))
			// Sales owns its visit log; the additional read permission keeps the
			// role's dashboard and history view available without granting writes.
			priv.Mount("/visits", denyRoles(permissionMethods(s.visitRoutes(), []string{"sales.read", "sales.own"}, []string{"sales.own", "sales.write"}), "SALES_RETAIL"))
			priv.Mount("/sales-transactions", permissionMethods(s.salesRoutes(), []string{"sales.read", "sales.own"}, []string{"sales.write"}))
			priv.Mount("/partner-orders", permissionMethods(s.mitraRoutes(), []string{"mitra.order"}, []string{"mitra.order"}))
			priv.Mount("/sales-verifications", permissionMethods(s.verificationRoutes(), []string{"verify.transactions"}, []string{"verify.transactions"}))
			priv.Mount("/daily-closings", permissionMethods(s.closingRoutes(), []string{"closing.finalize"}, []string{"closing.finalize"}))
			priv.Mount("/fee-policies", permissionMethods(s.feeRoutes(), []string{"fee.configure"}, []string{"fee.configure"}))
			priv.Mount("/fees", denyRoles(permissionMethods(s.feeCalcRoutes(), []string{"sales.own", "fee.configure"}, []string{"fee.configure"}), "SALES_RETAIL"))
			priv.Mount("/fee-payouts", permissionMethods(s.feePayoutRoutes(), []string{"fee.payout"}, []string{"fee.payout"}))
			priv.Mount("/branch-fee-payouts", permissionMethods(s.branchFeePayoutRoutes(), []string{"fee.payout"}, []string{"fee.payout"}))
			priv.Mount("/expense-categories", permissionMethods(s.biopCategoryRoutes(), []string{"biop.read"}, []string{"biop.write"}))
			priv.Mount("/expenses", denyRoles(biopPermissionMethods(s.biopRoutes()), "SALES_RETAIL"))
			priv.Mount("/financial", permissionMethods(s.financeRoutes(), []string{"finance.read"}, []string{"finance.write"}))
			priv.Mount("/sales-remittances", permissionMethods(s.salesRemittanceRoutes(), []string{"finance.read", "sales.own"}, []string{"sales.own", "finance.write"}))
			priv.Mount("/branch-remittances", permissionMethods(s.branchRemittanceRoutes(), []string{"finance.read"}, []string{"finance.write"}))
			priv.Mount("/returns", denyRoles(permissionMethods(s.returnRoutes(), []string{"sales.own", "inventory.read", "mitra.order"}, []string{"sales.own", "inventory.write", "mitra.order"}), "SALES_RETAIL"))
			priv.Mount("/dashboard", permissionMethods(s.dashboardRoutes(), []string{"report.read"}, []string{"report.read"}))
			priv.Mount("/reports", permissionMethods(s.reportRoutes(), []string{"report.read"}, []string{"report.read"}))
			priv.Mount("/sync", syncPermissionMethods(s.syncRoutes()))
			priv.Mount("/notifications", s.notificationRoutes())
			priv.Mount("/announcements", s.announcementRoutes())
			priv.Mount("/files", s.fileRoutes())
			priv.Mount("/system", permissionMethods(s.systemRoutes(), []string{"system.admin"}, []string{"system.admin"}))
			priv.Mount("/audit-logs", permissionMethods(s.auditRoutes(), []string{"system.admin"}, []string{"system.admin"}))
		})
	})
	return r
}

func denyRoles(next http.Handler, denied ...string) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		uc, _ := r.Context().Value(userCtxKey{}).(*auth.UserContext)
		if uc != nil {
			for _, role := range denied {
				if uc.RoleCode == role {
					httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "fitur tidak tersedia untuk role ini", nil)
					return
				}
			}
		}
		next.ServeHTTP(w, r)
	})
}

func syncPermissionMethods(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		uc, _ := r.Context().Value(userCtxKey{}).(*auth.UserContext)
		if r.Method == http.MethodGet {
			for _, permission := range []string{"customer.read", "sales.read", "sales.own", "inventory.read", "biop.read", "mitra.order", "sync.resolve"} {
				if rbac.Require(uc, permission) == nil {
					next.ServeHTTP(w, r)
					return
				}
			}
			httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "tidak diizinkan", nil)
			return
		}
		for _, permission := range []string{"customer.write", "sales.write", "inventory.write", "biop.write", "mitra.order", "sync.resolve"} {
			if rbac.Require(uc, permission) == nil {
				next.ServeHTTP(w, r)
				return
			}
		}
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "tidak diizinkan", nil)
	})
}

func permissionMethods(next http.Handler, readPermissions, writePermissions []string) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		permissions := writePermissions
		if r.Method == http.MethodGet || r.Method == http.MethodHead {
			permissions = readPermissions
		}
		uc, _ := r.Context().Value(userCtxKey{}).(*auth.UserContext)
		for _, permission := range permissions {
			if rbac.Require(uc, permission) == nil {
				next.ServeHTTP(w, r)
				return
			}
		}
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "tidak diizinkan", nil)
	})
}

func manifestPermissionMethods(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		uc, _ := r.Context().Value(userCtxKey{}).(*auth.UserContext)
		permissions := []string{"inventory.read", "sales.own"}
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			permissions = []string{"inventory.write", "sales.own"}
			if strings.HasSuffix(r.URL.Path, "/verify") || strings.HasSuffix(r.URL.Path, "/close") {
				permissions = []string{"inventory.write"}
			}
		}
		for _, permission := range permissions {
			if rbac.Require(uc, permission) == nil {
				next.ServeHTTP(w, r)
				return
			}
		}
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "tidak diizinkan", nil)
	})
}

// biopPermissionMethods separates entry and verification rights: Sales may
// record branch expenses, while verification is reserved for Central/Admin.
func biopPermissionMethods(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		uc, _ := r.Context().Value(userCtxKey{}).(*auth.UserContext)
		if r.Method == http.MethodGet || r.Method == http.MethodHead {
			if rbac.Require(uc, "biop.read") == nil {
				next.ServeHTTP(w, r)
				return
			}
		} else if strings.HasSuffix(r.URL.Path, "/verify") {
			if rbac.Require(uc, "verify.transactions") == nil {
				next.ServeHTTP(w, r)
				return
			}
		} else if rbac.Require(uc, "biop.write") == nil {
			next.ServeHTTP(w, r)
			return
		}
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "tidak diizinkan", nil)
	})
}

func (s *Server) healthz(w http.ResponseWriter, _ *http.Request) {
	httpx.JSON(w, http.StatusOK, map[string]string{"status": "ok"}, nil)
}

func (s *Server) readyz(w http.ResponseWriter, r *http.Request) {
	if err := s.pool.Ping(r.Context()); err != nil {
		httpx.Fail(w, http.StatusServiceUnavailable, "NOT_READY", "database unavailable", nil)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]string{"status": "ready"}, nil)
}

type userCtxKey struct{}

func (s *Server) authenticate(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := r.Header.Get("Authorization")
		token, ok := middleware.BearerToken(h)
		if !ok {
			httpx.Fail(w, http.StatusUnauthorized, "UNAUTHORIZED", "missing bearer token", nil)
			return
		}
		uc, err := auth.ResolveBearer(r.Context(), s.pool, token)
		if err != nil {
			httpx.Fail(w, http.StatusUnauthorized, "UNAUTHORIZED", "invalid session", nil)
			return
		}
		if uc.MustChangePassword && r.URL.Path != "/api/v1/auth/password/change" && r.URL.Path != "/api/v1/auth/logout" {
			httpx.Fail(w, http.StatusForbidden, "PASSWORD_CHANGE_REQUIRED", "ubah password sementara sebelum melanjutkan", map[string]bool{"mustChangePassword": true})
			return
		}
		ctx := context.WithValue(r.Context(), userCtxKey{}, uc)
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}

func (s *Server) user(r *http.Request) *auth.UserContext {
	uc, _ := r.Context().Value(userCtxKey{}).(*auth.UserContext)
	return uc
}

func (s *Server) audit(ctx context.Context, uc *auth.UserContext, action, entityType string, entityID any, meta map[string]any) {
	var branchID any
	if uc != nil && uc.BranchID != nil {
		branchID = *uc.BranchID
	}
	var actor any
	if uc != nil {
		actor = uc.UserID
	}
	// pgx binds a nil map as SQL NULL, while audit_logs.metadata is NOT NULL.
	// Normalize omitted metadata to an empty JSON object so events such as
	// authentication and lifecycle actions are recorded instead of silently lost.
	meta = normalizedAuditMetadata(meta)
	_, err := s.pool.Exec(ctx, `
		INSERT INTO audit_logs (actor_user_id, branch_id, action, entity_type, entity_id, metadata)
		VALUES ($1,$2,$3,$4,$5,$6::jsonb)
	`, actor, branchID, action, entityType, entityID, meta)
	if err != nil {
		slog.Warn("audit failed", "err", err)
	}
}

func normalizedAuditMetadata(meta map[string]any) map[string]any {
	if meta == nil {
		return map[string]any{}
	}
	return meta
}

func (s *Server) BootstrapDev(ctx context.Context) error {
	if s.cfg.Env != "development" {
		return nil
	}
	var n int
	if err := s.pool.QueryRow(ctx, `SELECT COUNT(*) FROM companies`).Scan(&n); err != nil {
		return err
	}
	if n > 0 {
		return nil
	}
	bootstrapPassword := os.Getenv("NKA_DEV_BOOTSTRAP_PASSWORD")
	if bootstrapPassword == "" {
		slog.Warn("development bootstrap skipped: NKA_DEV_BOOTSTRAP_PASSWORD is not configured")
		return nil
	}
	slog.Info("bootstrapping development seed data")
	hash, err := auth.HashPassword(bootstrapPassword)
	if err != nil {
		return err
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var companyID, branchID, userID, empID, centralRole uuid.UUID
	_ = tx.QueryRow(ctx, `
		INSERT INTO companies (legal_name, trade_name) VALUES ('PT Niaga Kita Abadi','NIAGA KITA ABADI') RETURNING id
	`).Scan(&companyID)
	_ = tx.QueryRow(ctx, `
		INSERT INTO branches (company_id, code, name, address)
		VALUES ($1,'PST','Pusat','Bandung') RETURNING id
	`, companyID).Scan(&branchID)
	_ = tx.QueryRow(ctx, `
		INSERT INTO users (username, email, full_name, password_hash)
		VALUES ('pusat','pusat@nka.local','Administrator Pusat',$1) RETURNING id
	`, hash).Scan(&userID)
	_ = tx.QueryRow(ctx, `SELECT id FROM roles WHERE code = 'CENTRAL'`).Scan(&centralRole)
	_, _ = tx.Exec(ctx, `
		INSERT INTO user_roles (user_id, role_id, is_primary) VALUES ($1,$2,true)
	`, userID, centralRole)
	_ = tx.QueryRow(ctx, `
		INSERT INTO employees (user_id, employee_code, branch_id) VALUES ($1,'EMP-PUSAT',$2) RETURNING id
	`, userID, branchID).Scan(&empID)
	_, _ = tx.Exec(ctx, `
		INSERT INTO branch_profiles (branch_id, display_name) VALUES ($1,'Pusat')
	`, branchID)
	return tx.Commit(ctx)
}

func (s *Server) ListenAndServe() error {
	if err := os.MkdirAll(s.cfg.StoragePath, 0o755); err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	if err := s.BootstrapDev(ctx); err != nil {
		slog.Warn("bootstrap", "err", err)
	}
	srv := &http.Server{
		Addr:              s.cfg.HTTPAddr,
		Handler:           s.Router(),
		ReadHeaderTimeout: 10 * time.Second,
	}
	slog.Info("api listening", "addr", s.cfg.HTTPAddr)
	return srv.ListenAndServe()
}
