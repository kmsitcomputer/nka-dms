package server

import (
	"encoding/json"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/kmsitcomputer/nka-dms/apps/api/internal/auth"
	"github.com/kmsitcomputer/nka-dms/apps/api/internal/httpx"
)

func (s *Server) authRoutes() http.Handler {
	r := chi.NewRouter()
	r.Post("/login", s.login)
	r.Group(func(pr chi.Router) {
		pr.Use(s.authenticate)
		pr.Post("/password/change", s.changeOwnPassword)
	})
	r.Group(func(pr chi.Router) {
		pr.Use(s.authenticate)
		pr.Post("/logout", s.logout)
		pr.Get("/me", s.authMe)
		pr.Get("/contexts", s.authContexts)
		pr.Post("/context", s.authSetContext)
		pr.Get("/sessions", s.listSessions)
	})
	return r
}

type loginReq struct {
	Username string `json:"username"`
	Password string `json:"password"`
}

func (s *Server) login(w http.ResponseWriter, r *http.Request) {
	var req loginReq
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "invalid json", nil)
		return
	}
	var userID uuid.UUID
	var hash string
	var active bool
	err := s.pool.QueryRow(r.Context(), `
		SELECT id, password_hash, is_active FROM users WHERE username = $1 OR email = $1 OR phone = $1
	`, req.Username).Scan(&userID, &hash, &active)
	if err != nil || !active {
		httpx.Fail(w, http.StatusUnauthorized, "INVALID_CREDENTIALS", "username atau password salah", nil)
		return
	}
	ok, err := auth.VerifyPassword(hash, req.Password)
	if err != nil || !ok {
		httpx.Fail(w, http.StatusUnauthorized, "INVALID_CREDENTIALS", "username atau password salah", nil)
		return
	}
	sess, err := auth.NewSession(r.Context(), s.pool, userID, r.UserAgent(), r.RemoteAddr, 24*time.Hour)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", "gagal membuat sesi", nil)
		return
	}
	uc, _ := auth.ResolveBearer(r.Context(), s.pool, sess.Token)
	s.audit(r.Context(), uc, "auth.login", "session", sess.ID, nil)
	httpx.JSON(w, http.StatusOK, map[string]any{
		"accessToken":  sess.Token,
		"refreshToken": sess.Refresh,
		"expiresAt":    sess.Expires,
	}, nil)
}

func (s *Server) changeOwnPassword(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	var body struct {
		CurrentPassword string `json:"currentPassword"`
		NewPassword     string `json:"newPassword"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.CurrentPassword == "" || body.NewPassword == "" {
		httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "password saat ini dan password baru wajib diisi", nil)
		return
	}
	var currentHash string
	if err := s.pool.QueryRow(r.Context(), `SELECT password_hash FROM users WHERE id=$1`, uc.UserID).Scan(&currentHash); err != nil {
		httpx.Fail(w, http.StatusUnauthorized, "UNAUTHORIZED", "akun tidak tersedia", nil)
		return
	}
	ok, err := auth.VerifyPassword(currentHash, body.CurrentPassword)
	if err != nil || !ok {
		httpx.Fail(w, http.StatusUnauthorized, "INVALID_CREDENTIALS", "password saat ini salah", nil)
		return
	}
	hash, err := auth.HashPassword(body.NewPassword)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", "gagal menyimpan password", nil)
		return
	}
	if _, err := s.pool.Exec(r.Context(), `UPDATE users SET password_hash=$2,must_change_password=false,updated_at=now() WHERE id=$1`, uc.UserID, hash); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", "gagal menyimpan password", nil)
		return
	}
	s.audit(r.Context(), uc, "auth.password.change", "user", uc.UserID, nil)
	httpx.JSON(w, http.StatusOK, map[string]string{"status": "ok"}, nil)
}

func (s *Server) logout(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	h := r.Header.Get("Authorization")
	if token, ok := middlewareBearer(h); ok {
		if err := auth.RevokeSession(r.Context(), s.pool, token); err == nil && uc != nil {
			s.audit(r.Context(), uc, "auth.logout", "session", uuid.Nil, nil)
		}
	}
	w.WriteHeader(http.StatusNoContent)
}

func middlewareBearer(h string) (string, bool) {
	const p = "Bearer "
	if len(h) < len(p) || h[:len(p)] != p {
		return "", false
	}
	return h[len(p):], true
}

func (s *Server) authMe(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if uc == nil {
		httpx.Fail(w, http.StatusUnauthorized, "UNAUTHORIZED", "unauthenticated", nil)
		return
	}
	httpx.JSON(w, http.StatusOK, uc, nil)
}

func (s *Server) authContexts(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if uc == nil {
		httpx.Fail(w, http.StatusUnauthorized, "UNAUTHORIZED", "unauthenticated", nil)
		return
	}
	rows, err := s.pool.Query(r.Context(), `
		SELECT r.code, r.name, ur.branch_id, COALESCE(b.code,''), COALESCE(b.name,''), ur.is_primary
		FROM user_roles ur JOIN roles r ON r.id = ur.role_id
		LEFT JOIN branches b ON b.id = ur.branch_id
		WHERE ur.user_id = $1
	`, uc.UserID)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer rows.Close()
	var list []map[string]any
	for rows.Next() {
		var roleCode, roleName, branchCode, branchName string
		var branchID *uuid.UUID
		var primary bool
		_ = rows.Scan(&roleCode, &roleName, &branchID, &branchCode, &branchName, &primary)
		list = append(list, map[string]any{
			"roleCode": roleCode, "roleName": roleName, "branchId": branchID,
			"branchCode": branchCode, "branchName": branchName, "isPrimary": primary,
		})
	}
	httpx.JSON(w, http.StatusOK, list, nil)
}

type ctxReq struct {
	RoleCode string     `json:"roleCode"`
	BranchID *uuid.UUID `json:"branchId"`
}

func (s *Server) authSetContext(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	var req ctxReq
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "invalid json", nil)
		return
	}
	tx, err := s.pool.Begin(r.Context())
	if err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	_, err = tx.Exec(r.Context(), `UPDATE user_roles SET is_primary = false WHERE user_id = $1`, uc.UserID)
	if err != nil {
		httpx.Fail(w, http.StatusBadRequest, "INVALID_CONTEXT", "gagal set konteks", nil)
		return
	}
	tag, err := tx.Exec(r.Context(), `
		UPDATE user_roles ur SET is_primary = true
		FROM roles r
		WHERE ur.role_id = r.id AND ur.user_id = $1 AND r.code = $2
		AND (ur.branch_id IS NOT DISTINCT FROM $3)
	`, uc.UserID, req.RoleCode, req.BranchID)
	if err != nil || tag.RowsAffected() != 1 {
		httpx.Fail(w, 400, "INVALID_CONTEXT", "konteks tidak valid", nil)
		return
	}
	if err := tx.Commit(r.Context()); err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	s.audit(r.Context(), uc, "auth.context.set", "user", uc.UserID, map[string]any{"roleCode": req.RoleCode, "branchId": req.BranchID})
	httpx.JSON(w, 200, map[string]string{"status": "ok"}, nil)
}

func (s *Server) listSessions(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	rows, err := s.pool.Query(r.Context(), `
		SELECT id, created_at, expires_at, revoked_at, user_agent FROM sessions WHERE user_id = $1 ORDER BY created_at DESC
	`, uc.UserID)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer rows.Close()
	var list []map[string]any
	for rows.Next() {
		var id uuid.UUID
		var created, expires time.Time
		var revoked *time.Time
		var ua *string
		_ = rows.Scan(&id, &created, &expires, &revoked, &ua)
		list = append(list, map[string]any{"id": id, "createdAt": created, "expiresAt": expires, "revokedAt": revoked, "userAgent": ua})
	}
	httpx.JSON(w, http.StatusOK, list, nil)
}
