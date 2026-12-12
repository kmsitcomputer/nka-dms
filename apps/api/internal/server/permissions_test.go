package server

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/kmsitcomputer/nka-dms/apps/api/internal/auth"
)

func TestPermissionMethodsSeparatesReadAndWrite(t *testing.T) {
	handler := permissionMethods(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	}), []string{"sales.read"}, []string{"sales.write"})
	ctx := &auth.UserContext{RoleCode: "SALES", Permissions: map[string]bool{"sales.read": true}}

	for _, tc := range []struct {
		method string
		want   int
	}{
		{http.MethodGet, http.StatusNoContent},
		{http.MethodPost, http.StatusForbidden},
	} {
		t.Run(tc.method, func(t *testing.T) {
			req := httptest.NewRequest(tc.method, "/", nil).WithContext(
				contextWithUser(ctx),
			)
			res := httptest.NewRecorder()
			handler.ServeHTTP(res, req)
			if res.Code != tc.want {
				t.Fatalf("status = %d, want %d", res.Code, tc.want)
			}
		})
	}
}

func TestVisitReadAllowsSalesReadPermission(t *testing.T) {
	handler := permissionMethods(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	}), []string{"sales.read", "sales.own"}, []string{"sales.own", "sales.write"})
	ctx := &auth.UserContext{RoleCode: "SALES", Permissions: map[string]bool{"sales.read": true}}
	for _, method := range []string{http.MethodGet, http.MethodPost} {
		req := httptest.NewRequest(method, "/", nil).WithContext(contextWithUser(ctx))
		res := httptest.NewRecorder()
		handler.ServeHTTP(res, req)
		want := http.StatusNoContent
		if method != http.MethodGet {
			want = http.StatusForbidden
		}
		if res.Code != want {
			t.Fatalf("method %s status = %d, want %d", method, res.Code, want)
		}
	}
}

func TestPermissionMethodsAllowsCentralAndAnyGrantedAction(t *testing.T) {
	handler := permissionMethods(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	}), []string{"report.read"}, []string{"report.read"})

	for _, ctx := range []*auth.UserContext{
		{RoleCode: "CENTRAL"},
		{RoleCode: "BRANCH_ADMIN", Permissions: map[string]bool{"report.read": true}},
	} {
		req := httptest.NewRequest(http.MethodGet, "/", nil).WithContext(contextWithUser(ctx))
		res := httptest.NewRecorder()
		handler.ServeHTTP(res, req)
		if res.Code != http.StatusNoContent {
			t.Fatalf("role %s: status = %d, want %d", ctx.RoleCode, res.Code, http.StatusNoContent)
		}
	}
}

func contextWithUser(user *auth.UserContext) context.Context {
	return context.WithValue(context.Background(), userCtxKey{}, user)
}
