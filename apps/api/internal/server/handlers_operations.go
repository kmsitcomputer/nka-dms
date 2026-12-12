package server

import (
	"encoding/json"
	"fmt"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/kmsitcomputer/nka-dms/apps/api/internal/auth"
	"github.com/kmsitcomputer/nka-dms/apps/api/internal/httpx"
	"github.com/kmsitcomputer/nka-dms/apps/api/internal/inventory"
	"github.com/kmsitcomputer/nka-dms/apps/api/internal/rbac"
)

func (s *Server) supplierRoutes() http.Handler {
	r := chi.NewRouter()
	r.Get("/", s.listSuppliers)
	r.Post("/", s.createSupplier)
	return r
}

func (s *Server) goodsReceiptRoutes() http.Handler {
	r := chi.NewRouter()
	r.Get("/", s.listGoodsReceipts)
	r.Post("/", s.createGoodsReceipt)
	r.Post("/{id}/confirm", s.confirmGoodsReceipt)
	return r
}

func (s *Server) distributionRoutes() http.Handler {
	r := chi.NewRouter()
	r.Route("/requests", func(rr chi.Router) {
		rr.Get("/", s.listDistRequests)
		rr.Post("/", s.createDistRequest)
	})
	r.Route("/shipments", func(sr chi.Router) {
		sr.Get("/", s.listDistShipments)
		sr.Post("/dispatch", s.dispatchShipment)
		sr.Post("/{id}/receive", s.receiveShipment)
	})
	return r
}

func (s *Server) inventoryRoutes() http.Handler {
	r := chi.NewRouter()
	r.Get("/balances", s.listBalances)
	r.Get("/movements", s.listMovements)
	r.Post("/opening-stock", s.openingStock)
	r.Get("/imports/import-template", s.inventoryImportTemplate)
	r.Get("/import-template", s.inventoryImportTemplate)
	r.Post("/imports/preview", s.inventoryImportPreview)
	r.Post("/imports/confirm", s.inventoryImportConfirm)
	return r
}

func (s *Server) opnameRoutes() http.Handler {
	r := chi.NewRouter()
	r.Get("/", s.listOpnames)
	r.Post("/", s.createOpname)
	r.Post("/{id}/submit", s.submitOpname)
	r.Post("/{id}/confirm", s.confirmOpname)
	return r
}
func (s *Server) adjustmentRoutes() http.Handler {
	r := chi.NewRouter()
	r.Post("/", s.createAdjustment)
	r.Post("/{id}/confirm", s.confirmAdjustment)
	return r
}
func (s *Server) manifestRoutes() http.Handler {
	r := chi.NewRouter()
	r.Get("/", s.listManifests)
	r.Get("/sales-options", s.listManifestSalesOptions)
	r.Get("/{id}", s.getManifest)
	r.Post("/", s.createManifest)
	r.Patch("/{id}/items/{productId}", s.updateManifestItem)
	r.Post("/{id}/verify", s.verifyManifest)
	r.Post("/{id}/confirm-return", s.confirmManifestReturn)
	r.Post("/{id}/close", s.closeManifest)
	return r
}

// listManifestSalesOptions returns the active Sales a manifest can be created for.
//
// createManifest needs a salesEmployeeId for every role except SALES, but the employee
// directory is guarded by user.read, which WAREHOUSE does not hold. Rather than widen
// user.read, this exposes only the projection the manifest form needs, under the same
// inventory.read the manifest list already requires, and scopes it to the actor's branch.
func (s *Server) listManifestSalesOptions(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	query := `SELECT e.id, e.employee_code, COALESCE(u.full_name, e.employee_code), e.branch_id
	          FROM employees e JOIN users u ON u.id = e.user_id
	          WHERE e.is_active AND EXISTS (
	              SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
	              WHERE ur.user_id = e.user_id AND r.code IN ('SALES','SALES_RETAIL'))`
	args := []any{}
	if uc.RoleCode != "CENTRAL" {
		if uc.BranchID == nil {
			httpx.Fail(w, http.StatusForbidden, "BRANCH_REQUIRED", "konteks cabang diperlukan", nil)
			return
		}
		query += ` AND e.branch_id = $1`
		args = append(args, *uc.BranchID)
	}
	rows, err := s.pool.Query(r.Context(), query+" ORDER BY e.employee_code", args...)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer rows.Close()
	list := make([]map[string]any, 0)
	for rows.Next() {
		var id, branchID uuid.UUID
		var code, name string
		if err := rows.Scan(&id, &code, &name, &branchID); err != nil {
			httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
			return
		}
		list = append(list, map[string]any{"id": id, "employeeCode": code, "fullName": name, "branchId": branchID})
	}
	if err := rows.Err(); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	httpx.JSON(w, http.StatusOK, list, nil)
}

func isSalesOperator(uc *auth.UserContext) bool {
	return uc != nil && (uc.RoleCode == "SALES" || uc.RoleCode == "SALES_RETAIL")
}

func (s *Server) listSuppliers(w http.ResponseWriter, r *http.Request) {
	rows, err := s.pool.Query(r.Context(), `SELECT id,code,name,phone,is_active FROM suppliers ORDER BY name`)
	if err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer rows.Close()
	list := make([]map[string]any, 0)
	for rows.Next() {
		var id uuid.UUID
		var code, name string
		var phone *string
		var active bool
		if err := rows.Scan(&id, &code, &name, &phone, &active); err != nil {
			httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
			return
		}
		list = append(list, map[string]any{"id": id, "code": code, "name": name, "phone": phone, "isActive": active})
	}
	if err := rows.Err(); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	httpx.JSON(w, http.StatusOK, list, nil)
}

func (s *Server) createSupplier(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Code  string `json:"code"`
		Name  string `json:"name"`
		Phone string `json:"phone"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.Code == "" || body.Name == "" {
		httpx.Fail(w, 400, "BAD_REQUEST", "code dan name wajib", nil)
		return
	}
	var id uuid.UUID
	if err := s.pool.QueryRow(r.Context(), `INSERT INTO suppliers(code,name,phone) VALUES($1,$2,$3) RETURNING id`, body.Code, body.Name, body.Phone).Scan(&id); err != nil {
		httpx.Fail(w, 409, "SUPPLIER_CREATE_FAILED", err.Error(), nil)
		return
	}
	httpx.JSON(w, 201, map[string]any{"id": id}, nil)
}

func (s *Server) createGoodsReceipt(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	var body struct {
		SupplierID uuid.UUID  `json:"supplierId"`
		BranchID   *uuid.UUID `json:"branchId"`
		Items      []struct {
			ProductID uuid.UUID `json:"productId"`
			QtyPCS    int       `json:"qtyPcs"`
		} `json:"items"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	bid := body.BranchID
	if uc.RoleCode != "CENTRAL" {
		if uc.BranchID == nil {
			httpx.Fail(w, 403, "FORBIDDEN", "branch context required", nil)
			return
		}
		bid = uc.BranchID
	} else if bid == nil {
		bid = uc.BranchID
	}
	if bid == nil || body.SupplierID == uuid.Nil || len(body.Items) == 0 {
		httpx.Fail(w, 400, "BAD_REQUEST", "supplier, branch and items required", nil)
		return
	}
	num := fmt.Sprintf("GR-%d", time.Now().UnixNano())
	var gid uuid.UUID
	err := inventory.WithTx(r.Context(), s.pool, func(tx pgx.Tx) error {
		if err := tx.QueryRow(r.Context(), `INSERT INTO goods_receipts(receipt_number,supplier_id,branch_id,created_by) VALUES($1,$2,$3,$4) RETURNING id`, num, body.SupplierID, bid, uc.UserID).Scan(&gid); err != nil {
			return err
		}
		for _, it := range body.Items {
			if it.ProductID == uuid.Nil || it.QtyPCS <= 0 {
				return fmt.Errorf("item tidak valid")
			}
			if _, err := tx.Exec(r.Context(), `INSERT INTO goods_receipt_items(goods_receipt_id,product_id,qty_pcs) VALUES($1,$2,$3)`, gid, it.ProductID, it.QtyPCS); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		httpx.Fail(w, 400, "RECEIPT_CREATE_FAILED", err.Error(), nil)
		return
	}
	httpx.JSON(w, 201, map[string]any{"id": gid, "receiptNumber": num}, nil)
}

func (s *Server) listGoodsReceipts(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	q := `SELECT gr.id,gr.receipt_number,gr.status,gr.received_at,gr.branch_id,b.code,s.id,s.name,
		COALESCE(json_agg(json_build_object('productId',gri.product_id,'qtyPcs',gri.qty_pcs,'sku',p.sku,'name',p.name) ORDER BY p.sku)
		FILTER (WHERE gri.product_id IS NOT NULL),'[]'::json)
		FROM goods_receipts gr JOIN branches b ON b.id=gr.branch_id JOIN suppliers s ON s.id=gr.supplier_id
		LEFT JOIN goods_receipt_items gri ON gri.goods_receipt_id=gr.id LEFT JOIN products p ON p.id=gri.product_id WHERE 1=1`
	args := []any{}
	if uc.RoleCode != "CENTRAL" {
		if uc.BranchID == nil {
			httpx.Fail(w, 403, "FORBIDDEN", "branch required", nil)
			return
		}
		q += ` AND gr.branch_id=$1`
		args = append(args, *uc.BranchID)
	}
	q += ` GROUP BY gr.id,gr.receipt_number,gr.status,gr.received_at,gr.branch_id,b.code,s.id,s.name ORDER BY gr.received_at DESC LIMIT 100`
	rows, err := s.pool.Query(r.Context(), q, args...)
	if err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer rows.Close()
	list := []map[string]any{}
	for rows.Next() {
		var id, branchID, supplierID uuid.UUID
		var num, status, branchCode, supplierName string
		var at time.Time
		var items json.RawMessage
		if err := rows.Scan(&id, &num, &status, &at, &branchID, &branchCode, &supplierID, &supplierName, &items); err != nil {
			httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
			return
		}
		list = append(list, map[string]any{"id": id, "receiptNumber": num, "status": status, "receivedAt": at, "branchId": branchID, "branchCode": branchCode, "supplierId": supplierID, "supplierName": supplierName, "items": items})
	}
	if err := rows.Err(); err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	httpx.JSON(w, 200, list, nil)
}

func (s *Server) confirmGoodsReceipt(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	gid := chi.URLParam(r, "id")
	err := inventory.WithTx(r.Context(), s.pool, func(tx pgx.Tx) error {
		var branchID uuid.UUID
		var status string
		if err := tx.QueryRow(r.Context(), `SELECT branch_id, status FROM goods_receipts WHERE id = $1 FOR UPDATE`, gid).Scan(&branchID, &status); err != nil {
			return err
		}
		if status != "draft" {
			return fmt.Errorf("receipt state invalid")
		}
		if uc.RoleCode != "CENTRAL" && (uc.BranchID == nil || *uc.BranchID != branchID) {
			return fmt.Errorf("branch mismatch")
		}
		rows, err := tx.Query(r.Context(), `SELECT product_id, qty_pcs FROM goods_receipt_items WHERE goods_receipt_id = $1`, gid)
		if err != nil {
			return err
		}
		type receiptItem struct {
			productID uuid.UUID
			qty       int
		}
		items := make([]receiptItem, 0)
		for rows.Next() {
			var item receiptItem
			if err := rows.Scan(&item.productID, &item.qty); err != nil {
				rows.Close()
				return err
			}
			items = append(items, item)
		}
		if err := rows.Err(); err != nil {
			rows.Close()
			return err
		}
		rows.Close()
		gidUUID, _ := uuid.Parse(gid)
		for _, item := range items {
			if err := inventory.ApplyMovement(r.Context(), tx, branchID, item.productID, item.qty, "supplier_receipt", "goods_receipt", &gidUUID, &uc.UserID); err != nil {
				return err
			}
		}
		_, err = tx.Exec(r.Context(), `UPDATE goods_receipts SET status='confirmed', confirmed_at=now() WHERE id=$1`, gid)
		return err
	})
	if err != nil {
		httpx.Fail(w, http.StatusBadRequest, "CONFIRM_FAILED", err.Error(), nil)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]string{"status": "confirmed"}, nil)
}

func (s *Server) listDistRequests(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	q := `SELECT dr.id,dr.request_number,dr.branch_id,dr.status,dr.created_at,
		COALESCE((SELECT json_agg(json_build_object('productId',dri.product_id,'qtyPcs',dri.qty_pcs,'sku',p.sku,'name',p.name) ORDER BY p.sku)
		 FROM distribution_request_items dri JOIN products p ON p.id=dri.product_id WHERE dri.request_id=dr.id),'[]'::json)
		FROM distribution_requests dr WHERE 1=1`
	args := []any{}
	if uc.RoleCode != "CENTRAL" {
		if uc.BranchID == nil {
			httpx.Fail(w, 403, "FORBIDDEN", "branch required", nil)
			return
		}
		q += ` AND dr.branch_id=$1`
		args = append(args, *uc.BranchID)
	}
	q += ` ORDER BY dr.created_at DESC LIMIT 100`
	rows, err := s.pool.Query(r.Context(), q, args...)
	if err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer rows.Close()
	out := []map[string]any{}
	for rows.Next() {
		var id, bid uuid.UUID
		var num, status string
		var at time.Time
		var items json.RawMessage
		if err := rows.Scan(&id, &num, &bid, &status, &at, &items); err != nil {
			httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
			return
		}
		out = append(out, map[string]any{"id": id, "requestNumber": num, "branchId": bid, "status": status, "createdAt": at, "items": items})
	}
	httpx.JSON(w, 200, out, nil)
}

func (s *Server) listDistShipments(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	q := `SELECT ds.id,ds.shipment_number,dr.request_number,dr.branch_id,b.code,ds.status,ds.dispatched_at,
		COALESCE((SELECT json_agg(json_build_object('productId',dsi.product_id,'qtyPcs',dsi.qty_pcs,'sku',p.sku,'name',p.name) ORDER BY p.sku)
		 FROM distribution_shipment_items dsi JOIN products p ON p.id=dsi.product_id WHERE dsi.shipment_id=ds.id),'[]'::json)
		FROM distribution_shipments ds JOIN distribution_requests dr ON dr.id=ds.request_id JOIN branches b ON b.id=dr.branch_id`
	args := []any{}
	if uc.RoleCode != "CENTRAL" {
		if uc.BranchID == nil {
			httpx.Fail(w, http.StatusForbidden, "BRANCH_REQUIRED", "konteks cabang tidak tersedia", nil)
			return
		}
		q += ` WHERE dr.branch_id=$1`
		args = append(args, *uc.BranchID)
	}
	rows, err := s.pool.Query(r.Context(), q+` ORDER BY ds.dispatched_at DESC LIMIT 100`, args...)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer rows.Close()
	out := make([]map[string]any, 0)
	for rows.Next() {
		var id, branchID uuid.UUID
		var shipmentNumber, requestNumber, branchCode, status string
		var dispatchedAt time.Time
		var items json.RawMessage
		if err := rows.Scan(&id, &shipmentNumber, &requestNumber, &branchID, &branchCode, &status, &dispatchedAt, &items); err != nil {
			httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
			return
		}
		out = append(out, map[string]any{"id": id, "shipmentNumber": shipmentNumber, "requestNumber": requestNumber, "branchId": branchID, "branchCode": branchCode, "status": status, "dispatchedAt": dispatchedAt, "items": items})
	}
	if err := rows.Err(); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	httpx.JSON(w, http.StatusOK, out, nil)
}
func (s *Server) createDistRequest(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if uc.BranchID == nil {
		httpx.Fail(w, 400, "BRANCH_REQUIRED", "branch required", nil)
		return
	}
	var body struct {
		Items []struct {
			ProductID uuid.UUID `json:"productId"`
			QtyPCS    int       `json:"qtyPcs"`
		} `json:"items"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || len(body.Items) == 0 {
		httpx.Fail(w, 400, "BAD_REQUEST", "items wajib", nil)
		return
	}
	num := fmt.Sprintf("DR-%d", time.Now().UnixNano())
	var rid uuid.UUID
	err := inventory.WithTx(r.Context(), s.pool, func(tx pgx.Tx) error {
		if err := tx.QueryRow(r.Context(), `INSERT INTO distribution_requests(request_number,branch_id,created_by) VALUES($1,$2,$3) RETURNING id`, num, *uc.BranchID, uc.UserID).Scan(&rid); err != nil {
			return err
		}
		for _, it := range body.Items {
			if it.ProductID == uuid.Nil || it.QtyPCS <= 0 {
				return fmt.Errorf("item tidak valid")
			}
			if _, err := tx.Exec(r.Context(), `INSERT INTO distribution_request_items(request_id,product_id,qty_pcs) VALUES($1,$2,$3)`, rid, it.ProductID, it.QtyPCS); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		httpx.Fail(w, 400, "REQUEST_FAILED", err.Error(), nil)
		return
	}
	httpx.JSON(w, 201, map[string]any{"id": rid, "requestNumber": num}, nil)
}

func (s *Server) dispatchShipment(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if uc.RoleCode != "CENTRAL" {
		httpx.Fail(w, 403, "FORBIDDEN", "dispatch hanya Pusat", nil)
		return
	}
	var body struct {
		RequestID *uuid.UUID `json:"requestId"`
		Items     []struct {
			ProductID uuid.UUID `json:"productId"`
			QtyPCS    int       `json:"qtyPcs"`
		} `json:"items"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.RequestID == nil || len(body.Items) == 0 {
		httpx.Fail(w, 400, "BAD_REQUEST", "requestId dan items wajib", nil)
		return
	}
	// Pusat stock decreases
	var pstBranch uuid.UUID
	if err := s.pool.QueryRow(r.Context(), `SELECT id FROM branches WHERE code='PST' LIMIT 1`).Scan(&pstBranch); err != nil {
		httpx.Fail(w, 500, "CENTRAL_BRANCH_MISSING", err.Error(), nil)
		return
	}
	num := fmt.Sprintf("DS-%d", time.Now().UnixNano())
	err := inventory.WithTx(r.Context(), s.pool, func(tx pgx.Tx) error {
		var reqBranch uuid.UUID
		var reqStatus string
		if err := tx.QueryRow(r.Context(), `SELECT branch_id,status FROM distribution_requests WHERE id=$1 FOR UPDATE`, *body.RequestID).Scan(&reqBranch, &reqStatus); err != nil {
			return err
		}
		if reqStatus != "pending" {
			return fmt.Errorf("request must be pending")
		}
		if reqBranch == pstBranch {
			return fmt.Errorf("Pusat tidak dapat mengajukan distribusi ke dirinya sendiri")
		}
		var sid uuid.UUID
		if err := tx.QueryRow(r.Context(), `
			INSERT INTO distribution_shipments (shipment_number, request_id, status, dispatched_at, created_by)
			VALUES ($1,$2,'dispatched',now(),$3) RETURNING id`, num, body.RequestID, uc.UserID).Scan(&sid); err != nil {
			return err
		}
		requested := map[uuid.UUID]int{}
		rq, err := tx.Query(r.Context(), `SELECT product_id,qty_pcs FROM distribution_request_items WHERE request_id=$1`, *body.RequestID)
		if err != nil {
			return err
		}
		for rq.Next() {
			var pid uuid.UUID
			var q int
			if err := rq.Scan(&pid, &q); err != nil {
				rq.Close()
				return err
			}
			requested[pid] += q
		}
		if err := rq.Err(); err != nil {
			rq.Close()
			return err
		}
		rq.Close()
		sent := map[uuid.UUID]int{}
		for _, it := range body.Items {
			if it.ProductID == uuid.Nil || it.QtyPCS <= 0 {
				return fmt.Errorf("item shipment invalid")
			}
			sent[it.ProductID] += it.QtyPCS
			if _, err := tx.Exec(r.Context(), `INSERT INTO distribution_shipment_items (shipment_id, product_id, qty_pcs) VALUES ($1,$2,$3)`, sid, it.ProductID, it.QtyPCS); err != nil {
				return err
			}
			if err := inventory.ApplyMovement(r.Context(), tx, pstBranch, it.ProductID, -it.QtyPCS, "distribution_dispatch", "shipment", &sid, &uc.UserID); err != nil {
				return err
			}
		}
		if len(sent) != len(requested) {
			return fmt.Errorf("shipment items must match request")
		}
		for pid, q := range sent {
			if requested[pid] != q {
				return fmt.Errorf("shipment quantity must match request")
			}
		}
		if _, err := tx.Exec(r.Context(), `UPDATE distribution_requests SET status='dispatched' WHERE id=$1`, *body.RequestID); err != nil {
			return err
		}
		return nil
	})
	if err != nil {
		httpx.Fail(w, http.StatusBadRequest, "DISPATCH_FAILED", err.Error(), nil)
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]string{"shipmentNumber": num}, nil)
}

func (s *Server) receiveShipment(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	sid := chi.URLParam(r, "id")
	err := inventory.WithTx(r.Context(), s.pool, func(tx pgx.Tx) error {
		if uc.BranchID == nil {
			return fmt.Errorf("branch required")
		}
		var requestID *uuid.UUID
		var status string
		if err := tx.QueryRow(r.Context(), `SELECT request_id,status FROM distribution_shipments WHERE id=$1 FOR UPDATE`, sid).Scan(&requestID, &status); err != nil {
			return err
		}
		if status != "dispatched" {
			return fmt.Errorf("shipment must be dispatched")
		}
		var already bool
		if err := tx.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM branch_goods_receipts WHERE shipment_id=$1)`, sid).Scan(&already); err != nil {
			return err
		}
		if already {
			return fmt.Errorf("shipment already received")
		}
		var branch uuid.UUID
		if err := tx.QueryRow(r.Context(), `SELECT branch_id FROM distribution_requests WHERE id=$1`, requestID).Scan(&branch); err != nil {
			return err
		}
		if branch != *uc.BranchID {
			return fmt.Errorf("shipment belongs to another branch")
		}
		rows, err := tx.Query(r.Context(), `SELECT product_id,qty_pcs FROM distribution_shipment_items WHERE shipment_id=$1`, sid)
		if err != nil {
			return err
		}
		type shipmentItem struct {
			productID uuid.UUID
			qty       int
		}
		items := make([]shipmentItem, 0)
		for rows.Next() {
			var item shipmentItem
			if err := rows.Scan(&item.productID, &item.qty); err != nil {
				rows.Close()
				return err
			}
			items = append(items, item)
		}
		if err := rows.Err(); err != nil {
			rows.Close()
			return err
		}
		rows.Close()
		sidUUID, _ := uuid.Parse(sid)
		for _, item := range items {
			if err := inventory.ApplyMovement(r.Context(), tx, branch, item.productID, item.qty, "branch_receipt", "shipment", &sidUUID, &uc.UserID); err != nil {
				return err
			}
		}
		if _, err := tx.Exec(r.Context(), `INSERT INTO branch_goods_receipts(shipment_id,branch_id,received_at,status,received_by) VALUES($1,$2,now(),'received',$3)`, sid, branch, uc.UserID); err != nil {
			return err
		}
		_, err = tx.Exec(r.Context(), `UPDATE distribution_shipments SET status='received' WHERE id=$1`, sid)
		return err
	})
	if err != nil {
		httpx.Fail(w, 400, "RECEIVE_FAILED", err.Error(), nil)
		return
	}
	httpx.JSON(w, 200, map[string]string{"status": "received"}, nil)
}

func (s *Server) listBalances(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	q := `SELECT ib.branch_id, b.code, ib.product_id, p.sku, p.name, p.pcs_per_carton, ib.qty_pcs
		FROM inventory_balances ib
		JOIN products p ON p.id = ib.product_id
		JOIN branches b ON b.id = ib.branch_id WHERE 1=1`
	args := []any{}
	if uc.RoleCode != "CENTRAL" {
		if uc.BranchID == nil {
			httpx.Fail(w, 403, "FORBIDDEN", "branch required", nil)
			return
		}
		q += ` AND ib.branch_id=$1`
		args = append(args, *uc.BranchID)
	}
	rows, err := s.pool.Query(r.Context(), q, args...)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer rows.Close()
	list := make([]map[string]any, 0)
	for rows.Next() {
		var branchID, productID uuid.UUID
		var bcode, sku, name string
		var ppc, qty int
		if err := rows.Scan(&branchID, &bcode, &productID, &sku, &name, &ppc, &qty); err != nil {
			httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
			return
		}
		cartons := qty / ppc
		pcs := qty % ppc
		list = append(list, map[string]any{
			"branchId": branchID, "branchCode": bcode, "productId": productID, "sku": sku, "name": name,
			"qtyPcs": qty, "display": map[string]int{"cartons": cartons, "pcs": pcs},
		})
	}
	if err := rows.Err(); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	httpx.JSON(w, http.StatusOK, list, nil)
}

func (s *Server) listMovements(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	q := `SELECT id,branch_id,product_id,qty_pcs,movement_type,created_at FROM stock_movements WHERE 1=1`
	args := []any{}
	if uc.RoleCode != "CENTRAL" {
		if uc.BranchID == nil {
			httpx.Fail(w, 403, "FORBIDDEN", "branch required", nil)
			return
		}
		q += ` AND branch_id=$1`
		args = append(args, *uc.BranchID)
	}
	rows, err := s.pool.Query(r.Context(), q+` ORDER BY created_at DESC LIMIT 200`, args...)
	if err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer rows.Close()
	out := []map[string]any{}
	for rows.Next() {
		var id, bid, pid uuid.UUID
		var qty int
		var typ string
		var at time.Time
		if err := rows.Scan(&id, &bid, &pid, &qty, &typ, &at); err != nil {
			httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
			return
		}
		out = append(out, map[string]any{"id": id, "branchId": bid, "productId": pid, "qtyPcs": qty, "movementType": typ, "createdAt": at})
	}
	httpx.JSON(w, 200, out, nil)
}

func (s *Server) openingStock(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if err := rbac.Require(uc, "inventory.write"); err != nil {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "tidak diizinkan", nil)
		return
	}
	var body struct {
		BranchID uuid.UUID `json:"branchId"`
		Items    []struct {
			ProductID uuid.UUID `json:"productId"`
			QtyPCS    int       `json:"qtyPcs"`
		} `json:"items"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || len(body.Items) == 0 {
		httpx.Fail(w, 400, "BAD_REQUEST", "items wajib", nil)
		return
	}
	bid := body.BranchID
	if uc.RoleCode != "CENTRAL" {
		if uc.BranchID == nil {
			httpx.Fail(w, 403, "FORBIDDEN", "branch required", nil)
			return
		}
		bid = *uc.BranchID
	} else if bid == uuid.Nil {
		httpx.Fail(w, 400, "BAD_REQUEST", "branchId wajib", nil)
		return
	}
	err := inventory.WithTx(r.Context(), s.pool, func(tx pgx.Tx) error {
		for _, it := range body.Items {
			if it.ProductID == uuid.Nil || it.QtyPCS <= 0 {
				return fmt.Errorf("item stock tidak valid")
			}
			if err := inventory.ApplyMovement(r.Context(), tx, bid, it.ProductID, it.QtyPCS, "opening_stock", "opening", nil, &uc.UserID); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		httpx.Fail(w, http.StatusBadRequest, "OPENING_STOCK_FAILED", err.Error(), nil)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]string{"status": "ok"}, nil)
}

func (s *Server) createAdjustment(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if uc.BranchID == nil {
		httpx.Fail(w, 400, "BRANCH_REQUIRED", "branch required", nil)
		return
	}
	var body struct {
		ProductID uuid.UUID `json:"productId"`
		QtyPCS    int       `json:"qtyPcs"`
		Reason    string    `json:"reason"`
		Type      string    `json:"adjustmentType"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.ProductID == uuid.Nil || body.QtyPCS == 0 || body.Reason == "" || body.Type == "" {
		httpx.Fail(w, 400, "BAD_REQUEST", "productId, non-zero qtyPcs, reason and type required", nil)
		return
	}
	var id uuid.UUID
	err := s.pool.QueryRow(r.Context(), `INSERT INTO stock_adjustments(branch_id,product_id,qty_pcs,reason,adjustment_type,status) VALUES($1,$2,$3,$4,$5,'pending') RETURNING id`, *uc.BranchID, body.ProductID, body.QtyPCS, body.Reason, body.Type).Scan(&id)
	if err != nil {
		httpx.Fail(w, 400, "ADJUSTMENT_CREATE_FAILED", err.Error(), nil)
		return
	}
	httpx.JSON(w, 201, map[string]any{"id": id}, nil)
}

func (s *Server) confirmAdjustment(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	aid := chi.URLParam(r, "id")
	err := inventory.WithTx(r.Context(), s.pool, func(tx pgx.Tx) error {
		var branchID, productID uuid.UUID
		var qty int
		var status string
		if err := tx.QueryRow(r.Context(), `SELECT branch_id, product_id, qty_pcs, status FROM stock_adjustments WHERE id=$1 FOR UPDATE`, aid).Scan(&branchID, &productID, &qty, &status); err != nil {
			return err
		}
		if status != "pending" {
			return fmt.Errorf("invalid status")
		}
		if uc.RoleCode != "CENTRAL" && (uc.BranchID == nil || *uc.BranchID != branchID) {
			return fmt.Errorf("branch mismatch")
		}
		aidUUID, _ := uuid.Parse(aid)
		if err := inventory.ApplyMovement(r.Context(), tx, branchID, productID, qty, "adjustment", "stock_adjustment", &aidUUID, &uc.UserID); err != nil {
			return err
		}
		_, err := tx.Exec(r.Context(), `UPDATE stock_adjustments SET status='confirmed', confirmed_by=$2, confirmed_at=now() WHERE id=$1`, aid, uc.UserID)
		return err
	})
	if err != nil {
		httpx.Fail(w, http.StatusBadRequest, "ADJUST_FAILED", err.Error(), nil)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]string{"status": "confirmed"}, nil)
}

func (s *Server) listManifests(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	query := `SELECT id, manifest_number, status, manifest_date FROM sales_manifests`
	args := []any{}
	if isSalesOperator(uc) {
		if uc.BranchID == nil {
			httpx.Fail(w, http.StatusForbidden, "BRANCH_REQUIRED", "konteks cabang diperlukan", nil)
			return
		}
		query += ` WHERE branch_id=$1 AND sales_employee_id=(SELECT id FROM employees WHERE user_id=$2)`
		args = append(args, *uc.BranchID, uc.UserID)
	} else if uc.RoleCode != "CENTRAL" {
		if uc.BranchID == nil {
			httpx.Fail(w, http.StatusForbidden, "BRANCH_REQUIRED", "konteks cabang diperlukan", nil)
			return
		}
		query += ` WHERE branch_id=$1`
		args = append(args, *uc.BranchID)
	}
	rows, err := s.pool.Query(r.Context(), query+` ORDER BY manifest_date DESC LIMIT 50`, args...)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer rows.Close()
	list := make([]map[string]any, 0)
	for rows.Next() {
		var id uuid.UUID
		var num, status string
		var dt time.Time
		if err := rows.Scan(&id, &num, &status, &dt); err != nil {
			httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
			return
		}
		list = append(list, map[string]any{"id": id, "manifestNumber": num, "status": status, "manifestDate": dt})
	}
	if err := rows.Err(); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	httpx.JSON(w, http.StatusOK, list, nil)
}

func (s *Server) createManifest(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	var body struct {
		BranchID        uuid.UUID `json:"branchId"`
		SalesEmployeeID uuid.UUID `json:"salesEmployeeId"`
		Items           []struct {
			ProductID    uuid.UUID `json:"productId"`
			CarryPCS     int       `json:"carryQtyPcs"`
			CarryCartons int       `json:"carryQtyCartons"`
		} `json:"items"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || len(body.Items) == 0 {
		httpx.Fail(w, 400, "BAD_REQUEST", "items wajib", nil)
		return
	}
	var branchID, emp uuid.UUID
	if isSalesOperator(uc) {
		if uc.BranchID == nil {
			httpx.Fail(w, 400, "BRANCH_REQUIRED", "branch required", nil)
			return
		}
		branchID = *uc.BranchID
		if err := s.pool.QueryRow(r.Context(), `SELECT id FROM employees WHERE user_id=$1 AND branch_id=$2 AND is_active`, uc.UserID, branchID).Scan(&emp); err != nil {
			httpx.Fail(w, 403, "FORBIDDEN", "employee Sales tidak ditemukan", nil)
			return
		}
	} else {
		if uc.BranchID == nil {
			branchID = body.BranchID
		} else {
			branchID = *uc.BranchID
			if body.BranchID != uuid.Nil && body.BranchID != branchID {
				httpx.Fail(w, 403, "FORBIDDEN", "manifest di luar cabang", nil)
				return
			}
		}
		if branchID == uuid.Nil || body.SalesEmployeeID == uuid.Nil {
			httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "branchId dan salesEmployeeId wajib untuk membuat manifest bagi Sales", nil)
			return
		}
		if err := s.pool.QueryRow(r.Context(), `SELECT id FROM employees WHERE id=$1 AND branch_id=$2 AND is_active`, body.SalesEmployeeID, branchID).Scan(&emp); err != nil {
			httpx.Fail(w, 400, "INVALID_SALES_EMPLOYEE", "Sales aktif pada cabang tidak ditemukan", nil)
			return
		}
	}
	num := fmt.Sprintf("MF-%d", time.Now().UnixNano())
	var id uuid.UUID
	err := inventory.WithTx(r.Context(), s.pool, func(tx pgx.Tx) error {
		if err := tx.QueryRow(r.Context(), `INSERT INTO sales_manifests(manifest_number,branch_id,sales_employee_id,manifest_date,status) VALUES($1,$2,$3,CURRENT_DATE,'open') RETURNING id`, num, branchID, emp).Scan(&id); err != nil {
			return err
		}
		seen := map[uuid.UUID]bool{}
		for _, it := range body.Items {
			if it.ProductID == uuid.Nil || it.CarryPCS < 0 || it.CarryCartons < 0 || seen[it.ProductID] {
				return fmt.Errorf("manifest item invalid")
			}
			seen[it.ProductID] = true
			var active bool
			var pcsPerCarton int
			if err := tx.QueryRow(r.Context(), `SELECT is_active,pcs_per_carton FROM products WHERE id=$1`, it.ProductID).Scan(&active, &pcsPerCarton); err != nil || !active {
				return fmt.Errorf("produk tidak ditemukan atau tidak aktif")
			}
			carryQtyPCS, err := manifestUnitTotal(it.CarryCartons, it.CarryPCS, pcsPerCarton)
			if err != nil {
				return fmt.Errorf("jumlah bawaan %s tidak valid", it.ProductID)
			}
			if _, err := tx.Exec(r.Context(), `INSERT INTO sales_manifest_items(manifest_id,product_id,carry_qty_pcs,remaining_qty_pcs) VALUES($1,$2,$3,$3)`, id, it.ProductID, carryQtyPCS); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		httpx.Fail(w, 400, "MANIFEST_CREATE_FAILED", err.Error(), nil)
		return
	}
	s.audit(r.Context(), uc, "sales_manifest.create", "sales_manifest", id, map[string]any{"branchId": branchID, "salesEmployeeId": emp, "itemCount": len(body.Items)})
	httpx.JSON(w, 201, map[string]any{"id": id, "manifestNumber": num}, nil)
}

func manifestInScope(uc *auth.UserContext, branchID, employeeID uuid.UUID) bool {
	if uc.RoleCode == "CENTRAL" {
		return true
	}
	if uc.BranchID == nil || *uc.BranchID != branchID {
		return false
	}
	if isSalesOperator(uc) {
		return uc.UserID != uuid.Nil && employeeID != uuid.Nil
	}
	return true
}

func (s *Server) getManifest(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	var id, branchID, employeeID uuid.UUID
	var number, status, employeeName string
	var manifestDate time.Time
	var verifiedAt, closedAt *time.Time
	var verifiedBy, closedBy *uuid.UUID
	query := `SELECT m.id,m.branch_id,m.sales_employee_id,m.manifest_number,m.status,m.manifest_date,e.employee_code,m.verified_at,m.closed_at,m.verified_by,m.closed_by
		FROM sales_manifests m JOIN employees e ON e.id=m.sales_employee_id WHERE m.id=$1`
	if uc.RoleCode != "CENTRAL" {
		if uc.BranchID == nil {
			httpx.Fail(w, http.StatusForbidden, "BRANCH_REQUIRED", "konteks cabang diperlukan", nil)
			return
		}
		query += ` AND m.branch_id=$2`
		if isSalesOperator(uc) {
			query += ` AND m.sales_employee_id=(SELECT id FROM employees WHERE user_id=$3)`
			if err := s.pool.QueryRow(r.Context(), query, chi.URLParam(r, "id"), *uc.BranchID, uc.UserID).Scan(&id, &branchID, &employeeID, &number, &status, &manifestDate, &employeeName, &verifiedAt, &closedAt, &verifiedBy, &closedBy); err != nil {
				httpx.Fail(w, http.StatusNotFound, "NOT_FOUND", "manifest tidak ditemukan", nil)
				return
			}
		} else if err := s.pool.QueryRow(r.Context(), query, chi.URLParam(r, "id"), *uc.BranchID).Scan(&id, &branchID, &employeeID, &number, &status, &manifestDate, &employeeName, &verifiedAt, &closedAt, &verifiedBy, &closedBy); err != nil {
			httpx.Fail(w, http.StatusNotFound, "NOT_FOUND", "manifest tidak ditemukan", nil)
			return
		}
	} else if err := s.pool.QueryRow(r.Context(), query, chi.URLParam(r, "id")).Scan(&id, &branchID, &employeeID, &number, &status, &manifestDate, &employeeName, &verifiedAt, &closedAt, &verifiedBy, &closedBy); err != nil {
		httpx.Fail(w, http.StatusNotFound, "NOT_FOUND", "manifest tidak ditemukan", nil)
		return
	}
	if isSalesOperator(uc) {
		var owner uuid.UUID
		if err := s.pool.QueryRow(r.Context(), `SELECT user_id FROM employees WHERE id=$1`, employeeID).Scan(&owner); err != nil || owner != uc.UserID {
			httpx.Fail(w, http.StatusNotFound, "NOT_FOUND", "manifest tidak ditemukan", nil)
			return
		}
	}
	rows, err := s.pool.Query(r.Context(), `SELECT i.product_id,p.sku,p.name,p.pcs_per_carton,i.carry_qty_pcs,i.addition_qty_pcs,
		COALESCE(s.sold,0)::int,i.returned_qty_pcs,i.return_confirmed_at,(i.carry_qty_pcs+i.addition_qty_pcs-COALESCE(s.sold,0))::int AS remaining
		FROM sales_manifest_items i JOIN products p ON p.id=i.product_id
		LEFT JOIN LATERAL (SELECT SUM(sti.qty_pcs) AS sold FROM sales_transactions st JOIN sales_transaction_items sti ON sti.transaction_id=st.id WHERE st.sales_manifest_id=i.manifest_id AND st.branch_id=$2 AND st.sales_employee_id=$3 AND st.status NOT IN ('rejected','cancelled','voided') AND sti.product_id=i.product_id) s ON true
		WHERE i.manifest_id=$1 ORDER BY p.sku`, id, branchID, employeeID)
	if err != nil {
		httpx.Fail(w, 500, "MANIFEST_READ_FAILED", err.Error(), nil)
		return
	}
	defer rows.Close()
	items := []map[string]any{}
	for rows.Next() {
		var productID uuid.UUID
		var sku, name string
		var pcsPerCarton int
		var carry, addition, sold, remaining int
		var returned *int
		var returnConfirmedAt *time.Time
		if err := rows.Scan(&productID, &sku, &name, &pcsPerCarton, &carry, &addition, &sold, &returned, &returnConfirmedAt, &remaining); err != nil {
			httpx.Fail(w, 500, "MANIFEST_READ_FAILED", err.Error(), nil)
			return
		}
		if pcsPerCarton <= 0 {
			httpx.Fail(w, 500, "MANIFEST_READ_FAILED", "konversi produk tidak valid", nil)
			return
		}
		item := map[string]any{
			"productId": productID, "sku": sku, "productName": name,
			"carryQtyCartons": carry / pcsPerCarton, "carryLooseQtyPcs": carry % pcsPerCarton, "carryQtyPcs": carry,
			"additionQtyCartons": addition / pcsPerCarton, "additionLooseQtyPcs": addition % pcsPerCarton, "additionQtyPcs": addition,
			"soldQtyCartons": sold / pcsPerCarton, "soldLooseQtyPcs": sold % pcsPerCarton, "soldQtyPcs": sold,
			"remainingQtyCartons": remaining / pcsPerCarton, "remainingLooseQtyPcs": remaining % pcsPerCarton, "remainingQtyPcs": remaining,
			"systemRemainingQtyCartons": remaining / pcsPerCarton, "systemRemainingLooseQtyPcs": remaining % pcsPerCarton, "systemRemainingQtyPcs": remaining,
			"returnConfirmedAt": returnConfirmedAt,
		}
		if returned != nil {
			difference := carry + addition - sold - *returned
			item["returnConfirmed"] = true
			item["returnQtyCartons"], item["returnLooseQtyPcs"], item["returnQtyPcs"] = *returned/pcsPerCarton, *returned%pcsPerCarton, *returned
			item["differenceQtyCartons"], item["differenceLooseQtyPcs"], item["differenceQtyPcs"] = difference/pcsPerCarton, difference%pcsPerCarton, difference
		} else {
			item["returnConfirmed"] = false
			item["returnQtyPcs"], item["differenceQtyPcs"] = nil, nil
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		httpx.Fail(w, 500, "MANIFEST_READ_FAILED", err.Error(), nil)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"id": id, "manifestNumber": number, "branchId": branchID, "salesEmployeeId": employeeID, "salesEmployeeCode": employeeName, "manifestDate": manifestDate, "status": status, "verifiedAt": verifiedAt, "verifiedBy": verifiedBy, "closedAt": closedAt, "closedBy": closedBy, "items": items}, nil)
}

func (s *Server) updateManifestItem(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	var body struct {
		AdditionQtyPCS     *int `json:"additionQtyPcs"`
		AdditionQtyCartons *int `json:"additionQtyCartons"`
		AdditionLoosePCS   *int `json:"additionLooseQtyPcs"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || (body.AdditionQtyPCS == nil && body.AdditionQtyCartons == nil && body.AdditionLoosePCS == nil) || !validOptionalNonnegative(body.AdditionQtyPCS, body.AdditionQtyCartons, body.AdditionLoosePCS) {
		httpx.Fail(w, 400, "BAD_REQUEST", "tambahan harus berupa bilangan karton/PCS non-negatif; barang kembali dikonfirmasi Gudang", nil)
		return
	}
	id := chi.URLParam(r, "id")
	var branchID, employeeID uuid.UUID
	var state string
	if err := s.pool.QueryRow(r.Context(), `SELECT branch_id,sales_employee_id,status FROM sales_manifests WHERE id=$1`, id).Scan(&branchID, &employeeID, &state); err != nil {
		httpx.Fail(w, 404, "NOT_FOUND", "manifest tidak ditemukan", nil)
		return
	}
	if !manifestInScope(uc, branchID, employeeID) || (isSalesOperator(uc) && !s.isEmployeeOwner(r, employeeID)) {
		httpx.Fail(w, 403, "FORBIDDEN", "manifest di luar kewenangan", nil)
		return
	}
	if state != "open" {
		httpx.Fail(w, 409, "MANIFEST_STATE", "manifest sudah diverifikasi atau ditutup", nil)
		return
	}
	productID := chi.URLParam(r, "productId")
	var pcsPerCarton int
	if err := s.pool.QueryRow(r.Context(), `SELECT p.pcs_per_carton FROM sales_manifest_items i JOIN products p ON p.id=i.product_id WHERE i.manifest_id=$1 AND i.product_id=$2`, id, productID).Scan(&pcsPerCarton); err != nil || pcsPerCarton <= 0 {
		httpx.Fail(w, 404, "MANIFEST_ITEM_NOT_FOUND", "produk tidak ditemukan pada manifest", nil)
		return
	}
	additionTotal := body.AdditionQtyPCS
	if body.AdditionQtyCartons != nil || body.AdditionLoosePCS != nil {
		cartons, pcs := 0, 0
		if body.AdditionQtyCartons != nil {
			cartons = *body.AdditionQtyCartons
		}
		if body.AdditionLoosePCS != nil {
			pcs = *body.AdditionLoosePCS
		}
		total, err := manifestUnitTotal(cartons, pcs, pcsPerCarton)
		if err != nil {
			httpx.Fail(w, 400, "BAD_REQUEST", "jumlah tambahan melampaui batas", nil)
			return
		}
		additionTotal = &total
	}
	tag, err := s.pool.Exec(r.Context(), `UPDATE sales_manifest_items SET addition_qty_pcs=COALESCE($3,addition_qty_pcs) WHERE manifest_id=$1 AND product_id=$2`, id, productID, additionTotal)
	if err != nil || tag.RowsAffected() == 0 {
		httpx.Fail(w, 404, "MANIFEST_ITEM_NOT_FOUND", "produk tidak ditemukan pada manifest", nil)
		return
	}
	s.audit(r.Context(), uc, "sales_manifest.item.update", "sales_manifest", id, map[string]any{"productId": productID, "additionQtyPcs": body.AdditionQtyPCS})
	httpx.JSON(w, http.StatusOK, map[string]string{"status": "updated"}, nil)
}

func validOptionalNonnegative(values ...*int) bool {
	for _, value := range values {
		if value != nil && *value < 0 {
			return false
		}
	}
	return true
}

func (s *Server) confirmManifestReturn(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if uc.RoleCode != "WAREHOUSE" {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "konfirmasi barang kembali dilakukan Gudang", nil)
		return
	}
	var body struct {
		Items []struct {
			ProductID  uuid.UUID `json:"productId"`
			QtyPCS     int       `json:"returnQtyPcs"`
			QtyCartons int       `json:"returnQtyCartons"`
			LoosePCS   int       `json:"returnLooseQtyPcs"`
		} `json:"items"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || len(body.Items) == 0 {
		httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "kuantitas barang kembali per SKU wajib diisi", nil)
		return
	}
	id := chi.URLParam(r, "id")
	tx, err := s.pool.Begin(r.Context())
	if err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	var branchID uuid.UUID
	var status string
	if err := tx.QueryRow(r.Context(), `SELECT branch_id,status FROM sales_manifests WHERE id=$1 FOR UPDATE`, id).Scan(&branchID, &status); err != nil {
		httpx.Fail(w, 404, "NOT_FOUND", "manifest tidak ditemukan", nil)
		return
	}
	if uc.BranchID == nil || *uc.BranchID != branchID {
		httpx.Fail(w, 403, "FORBIDDEN", "manifest di luar cabang", nil)
		return
	}
	if status != "open" && status != "verified" {
		httpx.Fail(w, 409, "MANIFEST_STATE", "manifest tidak menerima konfirmasi pengembalian", nil)
		return
	}
	var itemCount int
	if err := tx.QueryRow(r.Context(), `SELECT count(*) FROM sales_manifest_items WHERE manifest_id=$1`, id).Scan(&itemCount); err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	if itemCount != len(body.Items) {
		httpx.Fail(w, 400, "BAD_REQUEST", "setiap SKU pada manifest harus dikonfirmasi tepat satu kali", nil)
		return
	}
	seen := map[uuid.UUID]bool{}
	for _, item := range body.Items {
		if item.ProductID == uuid.Nil || seen[item.ProductID] || item.QtyPCS < 0 || item.QtyCartons < 0 || item.LoosePCS < 0 {
			httpx.Fail(w, 400, "BAD_REQUEST", "SKU atau kuantitas pengembalian tidak valid", nil)
			return
		}
		seen[item.ProductID] = true
		var pcsPerCarton int
		if err := tx.QueryRow(r.Context(), `SELECT p.pcs_per_carton FROM sales_manifest_items i JOIN products p ON p.id=i.product_id WHERE i.manifest_id=$1 AND i.product_id=$2`, id, item.ProductID).Scan(&pcsPerCarton); err != nil || pcsPerCarton <= 0 {
			httpx.Fail(w, 400, "BAD_REQUEST", "SKU tidak ada dalam manifest", nil)
			return
		}
		qty := item.QtyPCS
		var err error
		if item.QtyCartons != 0 || item.LoosePCS != 0 {
			qty, err = manifestUnitTotal(item.QtyCartons, item.LoosePCS, pcsPerCarton)
		}
		if err != nil {
			httpx.Fail(w, 400, "BAD_REQUEST", "jumlah barang kembali melampaui batas", nil)
			return
		}
		if _, err = tx.Exec(r.Context(), `UPDATE sales_manifest_items SET returned_qty_pcs=$3,return_confirmed_at=now(),return_confirmed_by=$4 WHERE manifest_id=$1 AND product_id=$2`, id, item.ProductID, qty, uc.UserID); err != nil {
			httpx.Fail(w, 500, "RETURN_CONFIRM_FAILED", err.Error(), nil)
			return
		}
	}
	manifestUUID, parseErr := uuid.Parse(id)
	if parseErr != nil || reconcileManifestTx(r.Context(), tx, manifestUUID) != nil {
		httpx.Fail(w, 500, "RETURN_CONFIRM_FAILED", "manifest tidak dapat direkonsiliasi", nil)
		return
	}
	if err := tx.Commit(r.Context()); err != nil {
		httpx.Fail(w, 500, "RETURN_CONFIRM_FAILED", err.Error(), nil)
		return
	}
	s.audit(r.Context(), uc, "sales_manifest.return.confirm", "sales_manifest", id, map[string]any{"itemCount": len(body.Items)})
	httpx.JSON(w, http.StatusOK, map[string]string{"status": "return_confirmed"}, nil)
}

func manifestUnitTotal(cartons, pcs, pcsPerCarton int) (int, error) {
	if cartons < 0 || pcs < 0 || pcsPerCarton <= 0 {
		return 0, fmt.Errorf("invalid manifest quantity")
	}
	maxInt := int(^uint(0) >> 1)
	if cartons > maxInt/pcsPerCarton {
		return 0, fmt.Errorf("carton quantity overflow")
	}
	base := cartons * pcsPerCarton
	if pcs > maxInt-base {
		return 0, fmt.Errorf("pcs quantity overflow")
	}
	return base + pcs, nil
}

func (s *Server) isEmployeeOwner(r *http.Request, employeeID uuid.UUID) bool {
	var owner uuid.UUID
	return s.pool.QueryRow(r.Context(), `SELECT user_id FROM employees WHERE id=$1`, employeeID).Scan(&owner) == nil && owner == s.user(r).UserID
}

func (s *Server) verifyManifest(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	id := chi.URLParam(r, "id")
	tx, err := s.pool.Begin(r.Context())
	if err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	var branchID, employeeID uuid.UUID
	var state string
	if err := tx.QueryRow(r.Context(), `SELECT branch_id,sales_employee_id,status FROM sales_manifests WHERE id=$1 FOR UPDATE`, id).Scan(&branchID, &employeeID, &state); err != nil {
		httpx.Fail(w, 404, "NOT_FOUND", "manifest tidak ditemukan", nil)
		return
	}
	if !manifestInScope(uc, branchID, employeeID) {
		httpx.Fail(w, 403, "FORBIDDEN", "manifest di luar cabang", nil)
		return
	}
	if state != "open" {
		httpx.Fail(w, 409, "MANIFEST_STATE", "manifest harus berstatus open untuk diverifikasi", nil)
		return
	}
	manifestUUID, parseErr := uuid.Parse(id)
	if parseErr != nil {
		httpx.Fail(w, 500, "MANIFEST_RECONCILE_FAILED", parseErr.Error(), nil)
		return
	}
	err = reconcileManifestTx(r.Context(), tx, manifestUUID)
	if err != nil {
		httpx.Fail(w, 500, "MANIFEST_RECONCILE_FAILED", err.Error(), nil)
		return
	}
	tag, err := tx.Exec(r.Context(), `UPDATE sales_manifests SET verified_at=now(),verified_by=$2 WHERE id=$1 AND status='open'`, id, uc.UserID)
	if err != nil || tag.RowsAffected() != 1 {
		httpx.Fail(w, 409, "MANIFEST_STATE", "manifest tidak dapat diverifikasi", nil)
		return
	}
	if err = tx.Commit(r.Context()); err != nil {
		httpx.Fail(w, 500, "MANIFEST_RECONCILE_FAILED", err.Error(), nil)
		return
	}
	s.audit(r.Context(), uc, "sales_manifest.verify", "sales_manifest", id, nil)
	httpx.JSON(w, 200, map[string]string{"status": "verified"}, nil)
}
func (s *Server) closeManifest(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	query := `UPDATE sales_manifests SET status='closed',closed_at=now(),closed_by=$2 WHERE id=$1 AND status='open' AND verified_at IS NOT NULL`
	args := []any{chi.URLParam(r, "id"), uc.UserID}
	if uc.RoleCode != "CENTRAL" {
		if uc.BranchID == nil {
			httpx.Fail(w, 403, "BRANCH_REQUIRED", "cabang wajib", nil)
			return
		}
		query += ` AND branch_id=$3`
		args = append(args, *uc.BranchID)
	}
	tag, err := s.pool.Exec(r.Context(), query, args...)
	if err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	if tag.RowsAffected() == 0 {
		httpx.Fail(w, 409, "MANIFEST_STATE", "manifest harus terverifikasi dan open", nil)
		return
	}
	s.audit(r.Context(), uc, "sales_manifest.close", "sales_manifest", chi.URLParam(r, "id"), nil)
	httpx.JSON(w, 200, map[string]string{"status": "closed"}, nil)
}
