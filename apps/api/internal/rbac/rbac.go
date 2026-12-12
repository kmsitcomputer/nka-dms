package rbac

import (
	"errors"

	"github.com/kmsitcomputer/nka-dms/apps/api/internal/auth"
)

var ErrForbidden = errors.New("forbidden")

func Require(uc *auth.UserContext, perm string) error {
	if uc == nil {
		return auth.ErrUnauthorized
	}
	if uc.RoleCode == "CENTRAL" {
		return nil
	}
	if uc.Permissions[perm] || uc.Permissions["*"] {
		return nil
	}
	return ErrForbidden
}

func BranchScope(uc *auth.UserContext, branchID string) error {
	if uc.RoleCode == "CENTRAL" {
		return nil
	}
	if uc.BranchID == nil {
		return ErrForbidden
	}
	if branchID != "" && uc.BranchID.String() != branchID {
		return ErrForbidden
	}
	return nil
}