package inventory

import (
	"context"
	"errors"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var ErrInsufficientStock = errors.New("insufficient stock")

func ApplyMovement(ctx context.Context, tx pgx.Tx, branchID, productID uuid.UUID, deltaPcs int, movementType, refType string, refID *uuid.UUID, actor *uuid.UUID) error {
	if deltaPcs == 0 {
		return fmt.Errorf("zero movement")
	}
	var current int
	err := tx.QueryRow(ctx, `
		SELECT qty_pcs FROM inventory_balances WHERE branch_id = $1 AND product_id = $2 FOR UPDATE
	`, branchID, productID).Scan(&current)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return err
	}
	next := current + deltaPcs
	if next < 0 {
		return ErrInsufficientStock
	}
	_, err = tx.Exec(ctx, `
		INSERT INTO inventory_balances (branch_id, product_id, qty_pcs, updated_at)
		VALUES ($1,$2,$3, now())
		ON CONFLICT (branch_id, product_id) DO UPDATE SET qty_pcs = EXCLUDED.qty_pcs, updated_at = now()
	`, branchID, productID, next)
	if err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `
		INSERT INTO stock_movements (branch_id, product_id, qty_pcs, movement_type, reference_type, reference_id, created_by)
		VALUES ($1,$2,$3,$4,$5,$6,$7)
	`, branchID, productID, deltaPcs, movementType, refType, refID, actor)
	return err
}

func WithTx(ctx context.Context, pool *pgxpool.Pool, fn func(pgx.Tx) error) error {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := fn(tx); err != nil {
		return err
	}
	return tx.Commit(ctx)
}