package server

import (
	"context"
	"fmt"
	"math"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/kmsitcomputer/nka-dms/apps/api/internal/auth"
	"github.com/kmsitcomputer/nka-dms/apps/api/internal/inventory"
)

type saleItem struct {
	ProductID         uuid.UUID `json:"productId"`
	QtyPCS            int       `json:"qtyPcs"`
	QtyCartons        int       `json:"qtyCartons"`
	LineTotalOverride int64     `json:"-"`
}

type salePayment struct {
	Method           string     `json:"method"`
	Amount           int64      `json:"amount"`
	AttachmentFileID *uuid.UUID `json:"attachmentFileId"`
}

type salePayload struct {
	CustomerID      uuid.UUID     `json:"customerId"`
	ManifestID      *uuid.UUID    `json:"manifestId"`
	TransactionType string        `json:"transactionType"`
	TransactionAt   *time.Time    `json:"transactionAt,omitempty"`
	Items           []saleItem    `json:"items"`
	Payments        []salePayment `json:"payments"`
}

func (s *Server) insertSale(ctx context.Context, uc *auth.UserContext, branchID uuid.UUID, body salePayload, idem string) (map[string]any, error) {
	var result map[string]any
	err := inventory.WithTx(ctx, s.pool, func(tx pgx.Tx) error {
		var err error
		result, err = s.insertSaleTx(ctx, tx, uc, branchID, body, idem)
		return err
	})
	if err != nil {
		if idem != "" {
			var existing uuid.UUID
			if e := s.pool.QueryRow(ctx, `SELECT id FROM sales_transactions WHERE idempotency_key=$1 AND sales_employee_id IN (SELECT id FROM employees WHERE user_id=$2)`, idem, uc.UserID).Scan(&existing); e == nil {
				return map[string]any{"id": existing.String(), "deduplicated": true}, nil
			}
		}
		return nil, err
	}
	return result, nil
}

// insertSaleTx applies a paid sale inside the caller's transaction. Callers
// that transition related business state (for example partner-order
// realization) can commit both states atomically.
func (s *Server) insertSaleTx(ctx context.Context, tx pgx.Tx, uc *auth.UserContext, branchID uuid.UUID, body salePayload, idem string) (map[string]any, error) {
	if body.TransactionType == "" {
		body.TransactionType = "canvassing"
	}
	if len(body.Items) == 0 {
		return nil, fmt.Errorf("item wajib")
	}
	manifestQty := make(map[uuid.UUID]int, len(body.Items))
	for _, item := range body.Items {
		if item.ProductID == uuid.Nil || item.QtyPCS <= 0 || item.QtyCartons < 0 || manifestQty[item.ProductID] > math.MaxInt-int(item.QtyPCS) {
			return nil, fmt.Errorf("produk dan kuantitas harus valid")
		}
		manifestQty[item.ProductID] += item.QtyPCS
	}
	retail := uc.RoleCode == "SALES_RETAIL"
	if retail && body.CustomerID != uuid.Nil {
		return nil, fmt.Errorf("Sales Retail tidak menggunakan pelanggan toko")
	}
	if !retail && body.CustomerID == uuid.Nil {
		return nil, fmt.Errorf("pelanggan wajib")
	}
	if body.TransactionType != "canvassing" && body.TransactionType != "taking_order" && body.TransactionType != "mitra_realization" {
		return nil, fmt.Errorf("jenis transaksi tidak valid")
	}
	var existing uuid.UUID
	if idem != "" {
		if err := tx.QueryRow(ctx, `SELECT id FROM sales_transactions WHERE idempotency_key=$1 AND sales_employee_id IN (SELECT id FROM employees WHERE user_id=$2)`, idem, uc.UserID).Scan(&existing); err == nil {
			return map[string]any{"id": existing.String(), "deduplicated": true}, nil
		} else if err != pgx.ErrNoRows {
			return nil, err
		}
	}
	var empID uuid.UUID
	if err := tx.QueryRow(ctx, `SELECT id FROM employees WHERE user_id=$1 AND branch_id=$2 AND is_active`, uc.UserID, branchID).Scan(&empID); err != nil {
		return nil, fmt.Errorf("karyawan aktif tidak ditemukan pada cabang")
	}
	if !retail {
		var customerOK bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM customers WHERE id=$1 AND branch_id=$2 AND is_active)`, body.CustomerID, branchID).Scan(&customerOK); err != nil || !customerOK {
			return nil, fmt.Errorf("pelanggan aktif tidak ditemukan pada cabang")
		}
	}
	if body.ManifestID != nil {
		var manifestEmployee uuid.UUID
		var manifestState string
		if err := tx.QueryRow(ctx, `SELECT sales_employee_id,status FROM sales_manifests WHERE id=$1 AND branch_id=$2 FOR UPDATE`, *body.ManifestID, branchID).Scan(&manifestEmployee, &manifestState); err != nil || manifestEmployee != empID || manifestState != "open" {
			return nil, fmt.Errorf("manifest aktif milik Sales pada cabang tidak ditemukan")
		}
		for productID, qty := range manifestQty {
			var available int
			if err := tx.QueryRow(ctx, `SELECT i.carry_qty_pcs+i.addition_qty_pcs-COALESCE((SELECT SUM(sti.qty_pcs)::int FROM sales_transactions st JOIN sales_transaction_items sti ON sti.transaction_id=st.id WHERE st.sales_manifest_id=i.manifest_id AND sti.product_id=i.product_id),0) FROM sales_manifest_items i WHERE i.manifest_id=$1 AND i.product_id=$2 FOR UPDATE OF i`, *body.ManifestID, productID).Scan(&available); err != nil || qty > available {
				return nil, fmt.Errorf("jumlah penjualan melebihi sisa produk pada manifest")
			}
		}
	}
	transactionAt := time.Now().UTC()
	if body.TransactionAt != nil {
		transactionAt = body.TransactionAt.UTC()
	}
	var priceVersionID uuid.UUID
	if err := tx.QueryRow(ctx, `SELECT id FROM price_versions WHERE effective_at<=$1 ORDER BY effective_at DESC,created_at DESC,id DESC LIMIT 1`, transactionAt).Scan(&priceVersionID); err != nil {
		return nil, fmt.Errorf("versi harga transaksi tidak ditemukan pada waktu transaksi")
	}
	num := fmt.Sprintf("TX-%d", time.Now().UnixNano())
	var subtotal int64
	var tid uuid.UUID
	var customerValue any
	if !retail {
		customerValue = body.CustomerID
	}
	salesSource := "store"
	if retail {
		salesSource = "retail"
	}
	if err := tx.QueryRow(ctx, `
		INSERT INTO sales_transactions (transaction_number, branch_id, customer_id, sales_employee_id, transaction_type, status, idempotency_key, sales_manifest_id,transaction_at,price_version_id,sales_source)
			VALUES ($1,$2,$3,$4,$5,'draft',$6,$7,$8,$9,$10) RETURNING id
		`, num, branchID, customerValue, empID, body.TransactionType, nullIfEmpty(idem), body.ManifestID, transactionAt, priceVersionID, salesSource).Scan(&tid); err != nil {
		return nil, err
	}
	for _, it := range body.Items {
		if it.ProductID == uuid.Nil || it.QtyPCS <= 0 {
			return nil, fmt.Errorf("produk dan kuantitas harus valid")
		}
		var pricePCS, priceCarton int64
		var pcsPerCarton int
		// A price version can contain only products whose prices changed in that
		// version. Resolve each SKU's latest effective price independently; using
		// the globally latest version here made every other SKU unsellable after
		// individual product creation or price edits.
		if err := tx.QueryRow(ctx, `
			SELECT pp.price_pcs,pp.price_carton,p.pcs_per_carton
			FROM product_prices pp
			JOIN products p ON p.id=pp.product_id
			JOIN price_versions pv ON pv.id=pp.price_version_id
			WHERE pp.product_id=$1 AND pv.effective_at<=$2
			ORDER BY pv.effective_at DESC,pv.created_at DESC,pv.id DESC
			LIMIT 1`, it.ProductID, transactionAt).Scan(&pricePCS, &priceCarton, &pcsPerCarton); err != nil {
			return nil, fmt.Errorf("harga produk tidak ditemukan: %s", it.ProductID)
		}
		if pricePCS <= 0 {
			return nil, fmt.Errorf("harga produk tidak valid")
		}
		if it.QtyCartons > 0 {
			if int64(it.QtyCartons) > math.MaxInt64/int64(pcsPerCarton) || int64(it.QtyCartons)*int64(pcsPerCarton) != int64(it.QtyPCS) {
				return nil, fmt.Errorf("jumlah karton dan PCS tidak sesuai konversi produk")
			}
		}
		if int64(it.QtyPCS) > math.MaxInt64/pricePCS || (it.QtyCartons > 0 && int64(it.QtyCartons) > math.MaxInt64/priceCarton) {
			return nil, fmt.Errorf("nilai transaksi melampaui batas")
		}
		line := int64(it.QtyPCS) * pricePCS
		if it.QtyCartons > 0 {
			line = int64(it.QtyCartons) * priceCarton
		}
		if it.LineTotalOverride > 0 {
			line = it.LineTotalOverride
		}
		if subtotal > math.MaxInt64-line {
			return nil, fmt.Errorf("nilai transaksi melampaui batas")
		}
		subtotal += line
		if _, err := tx.Exec(ctx, `INSERT INTO sales_transaction_items(transaction_id,product_id,qty_pcs,unit_price_pcs,line_total) VALUES($1,$2,$3,$4,$5)`, tid, it.ProductID, it.QtyPCS, pricePCS, line); err != nil {
			return nil, err
		}
	}
	var paid int64
	for _, p := range body.Payments {
		if p.Amount <= 0 || (p.Method != "cash" && p.Method != "bank_transfer") {
			return nil, fmt.Errorf("pembayaran tidak valid")
		}
		if paid > math.MaxInt64-p.Amount {
			return nil, fmt.Errorf("nilai pembayaran melampaui batas")
		}
		paid += p.Amount
		if p.AttachmentFileID != nil {
			var allowed bool
			if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM files WHERE id=$1 AND uploaded_by=$2 AND mime_type LIKE 'image/%')`, *p.AttachmentFileID, uc.UserID).Scan(&allowed); err != nil || !allowed {
				return nil, fmt.Errorf("bukti pembayaran harus berupa foto yang diunggah oleh pengguna ini")
			}
		}
		if _, err := tx.Exec(ctx, `INSERT INTO sales_transaction_payments(transaction_id,payment_method,amount,attachment_file_id) VALUES($1,$2,$3,$4)`, tid, p.Method, p.Amount, p.AttachmentFileID); err != nil {
			return nil, err
		}
	}
	if paid != subtotal {
		return nil, fmt.Errorf("pembayaran harus sama persis dengan total")
	}
	if _, err := tx.Exec(ctx, `UPDATE sales_transactions SET subtotal=$2,status='pending_verification' WHERE id=$1`, tid, subtotal); err != nil {
		return nil, err
	}
	for _, it := range body.Items {
		tidCopy := tid
		if err := inventory.ApplyMovement(ctx, tx, branchID, it.ProductID, -it.QtyPCS, "sale", "sales_transaction", &tidCopy, &uc.UserID); err != nil {
			return nil, err
		}
	}
	if body.ManifestID != nil {
		if err := reconcileManifestTx(ctx, tx, *body.ManifestID); err != nil {
			return nil, err
		}
	}
	return map[string]any{"id": tid.String(), "transactionNumber": num, "subtotal": subtotal}, nil
}

// Recompute the manifest ledger from canonical linked sales. This only updates
// manifest figures; inventory changes remain owned by the canonical sale/correction.
func reconcileManifestTx(ctx context.Context, tx pgx.Tx, manifestID uuid.UUID) error {
	_, err := tx.Exec(ctx, `WITH sold AS (
		SELECT i.id,COALESCE((SELECT SUM(sti.qty_pcs) FROM sales_transactions st
			JOIN sales_transaction_items sti ON sti.transaction_id=st.id
			WHERE st.sales_manifest_id=i.manifest_id AND st.status NOT IN ('rejected','cancelled','voided')
			AND st.branch_id=m.branch_id AND st.sales_employee_id=m.sales_employee_id AND sti.product_id=i.product_id),0)::int AS qty
		FROM sales_manifest_items i JOIN sales_manifests m ON m.id=i.manifest_id WHERE i.manifest_id=$1
	)
	UPDATE sales_manifest_items i SET sold_qty_pcs=s.qty,
		remaining_qty_pcs=i.carry_qty_pcs+i.addition_qty_pcs-s.qty,
		difference_qty_pcs=CASE WHEN i.returned_qty_pcs IS NULL THEN 0 ELSE i.carry_qty_pcs+i.addition_qty_pcs-s.qty-i.returned_qty_pcs END
	FROM sold s WHERE i.id=s.id`, manifestID)
	return err
}
