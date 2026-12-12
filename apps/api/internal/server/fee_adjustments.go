package server

import (
	"context"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/kmsitcomputer/nka-dms/apps/api/internal/business"
)

type dailyFeeScope struct {
	name       string
	employeeID *uuid.UUID
}

type dailyFeeValue struct {
	amount   int64
	policyID *uuid.UUID
}

// calculateHistoricalDailyFee recalculates one fee scope for the original sale day
// using the effective fee version and the canonical PCS quantities in finalized sales.
func calculateHistoricalDailyFee(ctx context.Context, tx pgx.Tx, branchID uuid.UUID, feeDate time.Time, scope dailyFeeScope) (dailyFeeValue, error) {
	var result dailyFeeValue
	var policyID uuid.UUID
	err := tx.QueryRow(ctx, `
		SELECT fv.id
		FROM fee_policies fp
		JOIN LATERAL (
			SELECT id,effective_at FROM fee_policy_versions
			WHERE policy_id=fp.id AND effective_at < (($3::date + INTERVAL '1 day')::timestamp AT TIME ZONE 'Asia/Jakarta')
			ORDER BY effective_at DESC, created_at DESC, id DESC LIMIT 1
		) fv ON true
		WHERE fp.scope=$1 AND fp.is_active AND (fp.branch_id=$2 OR fp.branch_id IS NULL)
		  AND (fp.employee_id IS NULL OR fp.employee_id=$4)
		ORDER BY CASE WHEN $4::uuid IS NOT NULL AND fp.employee_id=$4 THEN 1 ELSE 0 END DESC, COALESCE(fp.branch_id=$2,false) DESC, fv.effective_at DESC, fp.id
		LIMIT 1`, scope.name, branchID, feeDate, scope.employeeID).Scan(&policyID)
	if err != nil && err != pgx.ErrNoRows {
		return result, err
	}
	if err == pgx.ErrNoRows {
		return result, nil
	}
	result.policyID = &policyID

	tierRows, err := tx.Query(ctx, `SELECT min_carton_equivalent,max_carton_equivalent,rate_idr FROM fee_tiers WHERE version_id=$1 ORDER BY min_carton_equivalent`, policyID)
	if err != nil {
		return result, err
	}
	tiers := make([]business.FeeTier, 0)
	for tierRows.Next() {
		var min float64
		var max *float64
		var rate int64
		if err = tierRows.Scan(&min, &max, &rate); err != nil {
			tierRows.Close()
			return result, err
		}
		t := business.FeeTier{Min: min, RateIDR: rate}
		if max != nil {
			t.Max = *max
		}
		tiers = append(tiers, t)
	}
	if err = tierRows.Err(); err != nil {
		tierRows.Close()
		return result, err
	}
	tierRows.Close()

	query := `SELECT sti.qty_pcs,p.pcs_per_carton
		FROM sales_transactions st
		JOIN sales_transaction_items sti ON sti.transaction_id=st.id
		JOIN products p ON p.id=sti.product_id
		WHERE st.branch_id=$1 AND st.status='finalized' AND (st.transaction_at AT TIME ZONE 'Asia/Jakarta')::date=$2::date`
	args := []any{branchID, feeDate}
	if scope.name == "SALES" {
		query += ` AND st.sales_source <> 'retail'`
	}
	if scope.employeeID != nil {
		query += ` AND st.sales_employee_id=$3`
		args = append(args, *scope.employeeID)
	}
	rows, err := tx.Query(ctx, query, args...)
	if err != nil {
		return result, err
	}
	var volume float64
	for rows.Next() {
		var qty, pcsPerCarton int
		if err = rows.Scan(&qty, &pcsPerCarton); err != nil {
			rows.Close()
			return result, err
		}
		volume += business.PcsToCartonEquivalent(qty, pcsPerCarton)
	}
	if err = rows.Err(); err != nil {
		rows.Close()
		return result, err
	}
	rows.Close()
	result.amount = business.ProgressiveFee(tiers, volume)
	return result, nil
}
