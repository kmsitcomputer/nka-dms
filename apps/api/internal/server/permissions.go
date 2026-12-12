package server

import (
	"fmt"
	"github.com/kmsitcomputer/nka-dms/apps/api/internal/auth"
)

func requireRole(uc *auth.UserContext, roles ...string) error {
	if uc == nil {
		return fmt.Errorf("unauthenticated")
	}
	for _, role := range roles {
		if uc.RoleCode == role {
			return nil
		}
	}
	return fmt.Errorf("role not authorized")
}
