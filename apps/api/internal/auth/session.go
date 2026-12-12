package auth

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"net"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

var ErrUnauthorized = errors.New("unauthorized")

type Session struct {
	ID      uuid.UUID
	UserID  uuid.UUID
	Token   string
	Refresh string
	Expires time.Time
}

type UserContext struct {
	UserID             uuid.UUID       `json:"userId"`
	Username           string          `json:"username"`
	FullName           string          `json:"fullName"`
	RoleCode           string          `json:"roleCode"`
	RoleID             uuid.UUID       `json:"roleId"`
	BranchID           *uuid.UUID      `json:"branchId,omitempty"`
	BranchCode         string          `json:"branchCode"`
	Permissions        map[string]bool `json:"permissions"`
	MustChangePassword bool            `json:"mustChangePassword"`
}

func tokenHash(raw string) string {
	h := sha256.Sum256([]byte(raw))
	return hex.EncodeToString(h[:])
}

func NewSession(ctx context.Context, pool *pgxpool.Pool, userID uuid.UUID, ua, ip string, ttl time.Duration) (*Session, error) {
	raw := make([]byte, 32)
	if _, err := rand.Read(raw); err != nil {
		return nil, err
	}
	refresh := make([]byte, 32)
	if _, err := rand.Read(refresh); err != nil {
		return nil, err
	}
	token := hex.EncodeToString(raw)
	refreshStr := hex.EncodeToString(refresh)
	exp := time.Now().Add(ttl)
	var sid uuid.UUID
	var ipVal any
	if host, _, err := net.SplitHostPort(strings.TrimSpace(ip)); err == nil {
		if p := net.ParseIP(host); p != nil {
			ipVal = p.String()
		}
	} else if p := net.ParseIP(strings.TrimSpace(ip)); p != nil {
		ipVal = p.String()
	}
	err := pool.QueryRow(ctx, `
		INSERT INTO sessions (user_id, token_hash, refresh_hash, user_agent, ip_address, expires_at)
		VALUES ($1,$2,$3,$4,$5::inet,$6) RETURNING id
	`, userID, tokenHash(token), tokenHash(refreshStr), ua, ipVal, exp).Scan(&sid)
	if err != nil {
		return nil, err
	}
	return &Session{ID: sid, UserID: userID, Token: token, Refresh: refreshStr, Expires: exp}, nil
}

func ResolveBearer(ctx context.Context, pool *pgxpool.Pool, bearer string) (*UserContext, error) {
	hash := tokenHash(bearer)
	var userID uuid.UUID
	var expires time.Time
	var revoked *time.Time
	err := pool.QueryRow(ctx, `
		SELECT s.user_id, s.expires_at, s.revoked_at FROM sessions s
		WHERE s.token_hash = $1
	`, hash).Scan(&userID, &expires, &revoked)
	if err != nil {
		return nil, ErrUnauthorized
	}
	if revoked != nil || time.Now().After(expires) {
		return nil, ErrUnauthorized
	}
	var uc UserContext
	uc.UserID = userID
	rows, err := pool.Query(ctx, `
        WITH active_context AS (
            SELECT ur.role_id, ur.branch_id
            FROM user_roles ur
            JOIN users u ON u.id=ur.user_id AND u.is_active
            WHERE ur.user_id=$1
            ORDER BY ur.is_primary DESC, ur.role_id, ur.branch_id NULLS FIRST
            LIMIT 1
        )
        SELECT r.code, r.id, ac.branch_id, COALESCE(b.code,''), p.code
        FROM active_context ac
        JOIN roles r ON r.id=ac.role_id
        LEFT JOIN branches b ON b.id=ac.branch_id
        LEFT JOIN role_permissions rp ON rp.role_id=ac.role_id
        LEFT JOIN permissions p ON p.id=rp.permission_id
    `, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	uc.Permissions = map[string]bool{}
	roleChosen := false
	for rows.Next() {
		var role string
		var roleID uuid.UUID
		var branchID *uuid.UUID
		var branchCode string
		var permission *string
		if err := rows.Scan(&role, &roleID, &branchID, &branchCode, &permission); err != nil {
			return nil, err
		}
		if !roleChosen {
			uc.RoleCode, uc.RoleID, uc.BranchID, uc.BranchCode = role, roleID, branchID, branchCode
			roleChosen = true
		}
		if permission != nil {
			uc.Permissions[*permission] = true
		}
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if !roleChosen {
		return nil, ErrUnauthorized
	}
	if err := pool.QueryRow(ctx, `SELECT username,full_name,must_change_password FROM users WHERE id=$1`, userID).Scan(&uc.Username, &uc.FullName, &uc.MustChangePassword); err != nil {
		return nil, ErrUnauthorized
	}
	return &uc, nil
}

func RevokeSession(ctx context.Context, pool *pgxpool.Pool, bearer string) error {
	_, err := pool.Exec(ctx, `UPDATE sessions SET revoked_at = now() WHERE token_hash = $1`, tokenHash(bearer))
	return err
}
