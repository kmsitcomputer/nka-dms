package server

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/kmsitcomputer/nka-dms/apps/api/internal/business"
	"github.com/kmsitcomputer/nka-dms/apps/api/internal/httpx"
	"github.com/kmsitcomputer/nka-dms/apps/api/internal/rbac"
)

func productUnitPrice(priceCarton int64, pcsPerCarton int) int64 {
	if priceCarton <= 0 || pcsPerCarton <= 0 {
		return 0
	}
	divisor := int64(pcsPerCarton)
	quotient, remainder := priceCarton/divisor, priceCarton%divisor
	if remainder*2 >= divisor {
		quotient++
	}
	return quotient
}

func (s *Server) productRoutes() http.Handler {
	r := chi.NewRouter()
	r.Get("/", s.listProducts)
	r.Post("/", s.createProduct)
	r.Get("/search", s.searchProducts)
	r.Route("/brands", func(br chi.Router) {
		br.Get("/", s.listBrands)
		br.Post("/", s.createBrand)
		br.Patch("/{id}", s.updateBrand)
	})
	r.Route("/categories", func(cr chi.Router) {
		cr.Get("/", s.listCategories)
		cr.Post("/", s.createCategory)
		cr.Patch("/{id}", s.updateCategory)
	})
	r.Get("/{id}", s.getProduct)
	r.Patch("/{id}", s.updateProduct)
	r.Get("/{id}/photos", s.listProductPhotos)
	r.Post("/{id}/photos", s.uploadProductPhoto)
	r.Delete("/{id}/photos/{photoId}", s.deleteProductPhoto)
	r.Post("/{id}/activate", s.setProductActive(true))
	r.Post("/{id}/deactivate", s.setProductActive(false))
	return r
}

func (s *Server) pricingRoutes() http.Handler {
	r := chi.NewRouter()
	r.Get("/catalog", s.pricingCatalog)
	r.Get("/versions", s.listPriceVersionHistory)
	r.Post("/versions", s.createPriceVersion)
	return r
}

func (s *Server) listPriceVersionHistory(w http.ResponseWriter, r *http.Request) {
	if err := rbac.Require(s.user(r), "product.read"); err != nil {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "tidak diizinkan", nil)
		return
	}
	productID, err := uuid.Parse(r.URL.Query().Get("productId"))
	if err != nil {
		httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "productId UUID wajib", nil)
		return
	}
	rows, err := s.pool.Query(r.Context(), `
		SELECT pv.id, pv.version_code, pv.effective_at, pv.created_at,
		       pp.price_pcs, pp.price_carton, p.pcs_per_carton
		FROM product_prices pp
		JOIN price_versions pv ON pv.id=pp.price_version_id
		JOIN products p ON p.id=pp.product_id
		WHERE pp.product_id=$1
		ORDER BY pv.effective_at DESC, pv.created_at DESC, pv.id DESC
		LIMIT 200`, productID)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer rows.Close()
	type priceHistoryItem struct {
		ID           uuid.UUID `json:"id"`
		VersionCode  string    `json:"versionCode"`
		EffectiveAt  time.Time `json:"effectiveAt"`
		CreatedAt    time.Time `json:"createdAt"`
		PricePCS     int64     `json:"pricePcs"`
		PriceCarton  int64     `json:"priceCarton"`
		PCSPerCarton int       `json:"pcsPerCarton"`
	}
	items := make([]priceHistoryItem, 0)
	for rows.Next() {
		var item priceHistoryItem
		if err := rows.Scan(&item.ID, &item.VersionCode, &item.EffectiveAt, &item.CreatedAt, &item.PricePCS, &item.PriceCarton, &item.PCSPerCarton); err != nil {
			httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
			return
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	httpx.JSON(w, http.StatusOK, items, nil)
}

func (s *Server) listProducts(w http.ResponseWriter, r *http.Request) {
	if err := rbac.Require(s.user(r), "product.read"); err != nil {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "tidak diizinkan", nil)
		return
	}
	rows, err := s.pool.Query(r.Context(), `
		SELECT p.id, p.sku, p.name, p.pcs_per_carton, p.is_active, b.id, b.name, c.id, c.name, p.barcode, price.price_pcs, price.price_carton, thumb.file_id
		FROM products p
		LEFT JOIN brands b ON b.id = p.brand_id
		LEFT JOIN categories c ON c.id = p.category_id
		LEFT JOIN LATERAL (SELECT pp.price_pcs, pp.price_carton FROM product_prices pp JOIN price_versions pv ON pv.id=pp.price_version_id WHERE pp.product_id=p.id AND pv.effective_at<=now() ORDER BY pv.effective_at DESC,pv.created_at DESC,pv.id DESC LIMIT 1) price ON true
		LEFT JOIN LATERAL (SELECT pp.file_id FROM product_photos pp WHERE pp.product_id=p.id ORDER BY pp.sort_order,pp.id LIMIT 1) thumb ON true
		ORDER BY p.name`)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer rows.Close()
	list := make([]map[string]any, 0)
	for rows.Next() {
		var id uuid.UUID
		var sku, name string
		var ppc int
		var active bool
		var brandID, categoryID *uuid.UUID
		var brand, cat, barcode *string
		var pricePCS, priceCarton *int64
		var photoFileID *uuid.UUID
		if err := rows.Scan(&id, &sku, &name, &ppc, &active, &brandID, &brand, &categoryID, &cat, &barcode, &pricePCS, &priceCarton, &photoFileID); err != nil {
			httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
			return
		}
		cartons, pcs := business.FormatQtyDisplay(0, ppc)
		_ = cartons
		list = append(list, map[string]any{"id": id, "sku": sku, "name": name, "pcsPerCarton": ppc, "isActive": active, "brandId": brandID, "brand": brand, "categoryId": categoryID, "category": cat, "barcode": barcode, "pricePcs": pricePCS, "priceCarton": priceCarton, "photoFileId": photoFileID, "displayUnit": map[string]int{"cartons": cartons, "pcs": pcs}})
	}
	httpx.JSON(w, http.StatusOK, list, nil)
}

func (s *Server) searchProducts(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query().Get("q")
	rows, err := s.pool.Query(r.Context(), `
		SELECT id, sku, name, pcs_per_carton FROM products
		WHERE is_active AND (name ILIKE $1 OR sku ILIKE $1 OR barcode ILIKE $1)
		ORDER BY name LIMIT 50`, "%"+q+"%")
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer rows.Close()
	list := make([]map[string]any, 0)
	for rows.Next() {
		var id uuid.UUID
		var sku, name string
		var ppc int
		if err := rows.Scan(&id, &sku, &name, &ppc); err != nil {
			httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
			return
		}
		list = append(list, map[string]any{"id": id, "sku": sku, "name": name, "pcsPerCarton": ppc})
	}
	httpx.JSON(w, http.StatusOK, list, nil)
}

func (s *Server) createProduct(w http.ResponseWriter, r *http.Request) {
	if err := rbac.Require(s.user(r), "product.write"); err != nil {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "hanya Pusat", nil)
		return
	}
	var body struct {
		SKU          string     `json:"sku"`
		Name         string     `json:"name"`
		BrandID      *uuid.UUID `json:"brandId"`
		CategoryID   *uuid.UUID `json:"categoryId"`
		Barcode      string     `json:"barcode"`
		PCSPerCarton int        `json:"pcsPerCarton"`
		PricePCS     int64      `json:"pricePcs"`
		PriceCarton  int64      `json:"priceCarton"`
		IsActive     *bool      `json:"isActive"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.SKU == "" || body.Name == "" || body.PCSPerCarton < 1 || body.PricePCS <= 0 || body.PriceCarton <= 0 || body.PricePCS != productUnitPrice(body.PriceCarton, body.PCSPerCarton) {
		httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "data produk tidak valid", nil)
		return
	}
	tx, err := s.pool.Begin(r.Context())
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	var pid uuid.UUID
	active := false
	if body.IsActive != nil {
		active = *body.IsActive
	}
	if active {
		httpx.Fail(w, http.StatusConflict, "PHOTO_REQUIRED", "unggah foto produk sebelum mengaktifkan produk", nil)
		return
	}
	if err := tx.QueryRow(r.Context(), `
		INSERT INTO products (sku, name, brand_id, category_id, barcode, pcs_per_carton, is_active)
		VALUES ($1,$2,$3,$4,NULLIF($5,''),$6,$7) RETURNING id`, body.SKU, body.Name, body.BrandID, body.CategoryID, body.Barcode, body.PCSPerCarton, active).Scan(&pid); err != nil {
		httpx.Fail(w, http.StatusConflict, "CONFLICT", err.Error(), nil)
		return
	}
	var vid uuid.UUID
	if err := tx.QueryRow(r.Context(), `
		INSERT INTO price_versions (version_code, effective_at, created_by)
		VALUES ($1, now(), $2) RETURNING id
	`, fmt.Sprintf("INIT-%s", body.SKU), s.user(r).UserID).Scan(&vid); err != nil {
		httpx.Fail(w, 500, "PRICE_CREATE_FAILED", err.Error(), nil)
		return
	}
	if _, err := tx.Exec(r.Context(), `INSERT INTO product_prices(product_id,price_version_id,price_pcs,price_carton) VALUES($1,$2,$3,$4)`, pid, vid, body.PricePCS, body.PriceCarton); err != nil {
		httpx.Fail(w, 500, "PRICE_CREATE_FAILED", err.Error(), nil)
		return
	}
	if err := tx.Commit(r.Context()); err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]any{"id": pid}, nil)
}

func (s *Server) getProduct(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	var pid uuid.UUID
	var sku, name string
	var ppc int
	var active bool
	var brandID, categoryID *uuid.UUID
	var barcode *string
	err := s.pool.QueryRow(r.Context(), `SELECT id, sku, name, pcs_per_carton, is_active, brand_id, category_id, barcode FROM products WHERE id = $1`, id).
		Scan(&pid, &sku, &name, &ppc, &active, &brandID, &categoryID, &barcode)
	if err != nil {
		httpx.Fail(w, http.StatusNotFound, "NOT_FOUND", "produk tidak ditemukan", nil)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"id": pid, "sku": sku, "name": name, "pcsPerCarton": ppc, "isActive": active, "brandId": brandID, "categoryId": categoryID, "barcode": barcode}, nil)
}

func (s *Server) updateProduct(w http.ResponseWriter, r *http.Request) {
	if err := rbac.Require(s.user(r), "product.write"); err != nil {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "hanya Pusat", nil)
		return
	}
	id := chi.URLParam(r, "id")
	var body struct {
		Name         *string    `json:"name"`
		PCSPerCarton *int       `json:"pcsPerCarton"`
		BrandID      *uuid.UUID `json:"brandId"`
		CategoryID   *uuid.UUID `json:"categoryId"`
		Barcode      *string    `json:"barcode"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || (body.Name == nil && body.PCSPerCarton == nil && body.BrandID == nil && body.CategoryID == nil && body.Barcode == nil) || (body.PCSPerCarton != nil && *body.PCSPerCarton < 1) {
		httpx.Fail(w, 400, "BAD_REQUEST", "product fields invalid", nil)
		return
	}
	tag, err := s.pool.Exec(r.Context(), `UPDATE products SET name=COALESCE($2,name),pcs_per_carton=COALESCE($3,pcs_per_carton),brand_id=COALESCE($4,brand_id),category_id=COALESCE($5,category_id),barcode=COALESCE($6,barcode),updated_at=now() WHERE id=$1`, id, body.Name, body.PCSPerCarton, body.BrandID, body.CategoryID, body.Barcode)
	if err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	if tag.RowsAffected() == 0 {
		httpx.Fail(w, 404, "NOT_FOUND", "product not found", nil)
		return
	}
	s.getProduct(w, r)
}

func (s *Server) setProductActive(active bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if err := rbac.Require(s.user(r), "product.write"); err != nil {
			httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "hanya Pusat", nil)
			return
		}
		tx, err := s.pool.Begin(r.Context())
		if err != nil {
			httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
			return
		}
		defer func() { _ = tx.Rollback(r.Context()) }()
		var productID uuid.UUID
		if err := tx.QueryRow(r.Context(), `SELECT id FROM products WHERE id=$1 FOR UPDATE`, chi.URLParam(r, "id")).Scan(&productID); err != nil {
			httpx.Fail(w, 404, "NOT_FOUND", "product not found", nil)
			return
		}
		if active {
			var hasPhoto bool
			if err := tx.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM product_photos WHERE product_id=$1)`, chi.URLParam(r, "id")).Scan(&hasPhoto); err != nil {
				httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
				return
			}
			if !hasPhoto {
				httpx.Fail(w, http.StatusConflict, "PHOTO_REQUIRED", "unggah foto produk sebelum mengaktifkan produk", nil)
				return
			}
		}
		tag, err := tx.Exec(r.Context(), `UPDATE products SET is_active=$2 WHERE id=$1`, chi.URLParam(r, "id"), active)
		if err != nil {
			httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
			return
		}
		if tag.RowsAffected() == 0 {
			httpx.Fail(w, 404, "NOT_FOUND", "product not found", nil)
			return
		}
		if err := tx.Commit(r.Context()); err != nil {
			httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
			return
		}
		httpx.JSON(w, 200, map[string]bool{"isActive": active}, nil)
	}
}

func (s *Server) listBrands(w http.ResponseWriter, r *http.Request) {
	rows, err := s.pool.Query(r.Context(), `SELECT id,name,is_active FROM brands ORDER BY name`)
	if err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer rows.Close()
	var list []map[string]any
	for rows.Next() {
		var id uuid.UUID
		var name string
		var active bool
		if err := rows.Scan(&id, &name, &active); err != nil {
			httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
			return
		}
		list = append(list, map[string]any{"id": id, "name": name, "isActive": active})
	}
	if err := rows.Err(); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	httpx.JSON(w, http.StatusOK, list, nil)
}

func (s *Server) createBrand(w http.ResponseWriter, r *http.Request) {
	if err := rbac.Require(s.user(r), "product.write"); err != nil {
		httpx.Fail(w, 403, "FORBIDDEN", "tidak diizinkan", nil)
		return
	}
	var body struct {
		Name string `json:"name"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.Name == "" {
		httpx.Fail(w, 400, "BAD_REQUEST", "name wajib", nil)
		return
	}
	var id uuid.UUID
	if err := s.pool.QueryRow(r.Context(), `INSERT INTO brands(name) VALUES($1) RETURNING id`, body.Name).Scan(&id); err != nil {
		httpx.Fail(w, 409, "CREATE_FAILED", err.Error(), nil)
		return
	}
	httpx.JSON(w, 201, map[string]any{"id": id}, nil)
}

func (s *Server) updateBrand(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if err := rbac.Require(uc, "product.write"); err != nil {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "tidak diizinkan", nil)
		return
	}
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "id merek tidak valid", nil)
		return
	}
	var body struct {
		Name     *string `json:"name"`
		IsActive *bool   `json:"isActive"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || (body.Name == nil && body.IsActive == nil) {
		httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "name atau isActive wajib", nil)
		return
	}
	if body.Name != nil {
		name := strings.TrimSpace(*body.Name)
		if name == "" {
			httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "name tidak boleh kosong", nil)
			return
		}
		body.Name = &name
	}
	if body.IsActive != nil && !*body.IsActive {
		var used bool
		if err := s.pool.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM products WHERE brand_id=$1 AND is_active)`, id).Scan(&used); err != nil {
			httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
			return
		}
		if used {
			httpx.Fail(w, http.StatusConflict, "BRAND_IN_USE", "merek masih digunakan produk aktif", nil)
			return
		}
	}
	var name string
	var active bool
	err = s.pool.QueryRow(r.Context(), `UPDATE brands SET name=COALESCE($2,name),is_active=COALESCE($3,is_active) WHERE id=$1 RETURNING name,is_active`, id, body.Name, body.IsActive).Scan(&name, &active)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			httpx.Fail(w, http.StatusNotFound, "NOT_FOUND", "merek tidak ditemukan", nil)
		} else {
			httpx.Fail(w, http.StatusConflict, "UPDATE_FAILED", err.Error(), nil)
		}
		return
	}
	s.audit(r.Context(), uc, "product.brand.update", "brand", &id, map[string]any{"name": name, "isActive": active})
	httpx.JSON(w, http.StatusOK, map[string]any{"id": id, "name": name, "isActive": active}, nil)
}

func (s *Server) listCategories(w http.ResponseWriter, r *http.Request) {
	rows, err := s.pool.Query(r.Context(), `SELECT id,name,parent_id,is_active FROM categories ORDER BY name`)
	if err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer rows.Close()
	list := make([]map[string]any, 0)
	for rows.Next() {
		var id uuid.UUID
		var name string
		var parent *uuid.UUID
		var active bool
		if err := rows.Scan(&id, &name, &parent, &active); err != nil {
			httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
			return
		}
		list = append(list, map[string]any{"id": id, "name": name, "parentId": parent, "isActive": active})
	}
	if err := rows.Err(); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	httpx.JSON(w, http.StatusOK, list, nil)
}

func (s *Server) createCategory(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Name     string     `json:"name"`
		ParentID *uuid.UUID `json:"parentId"`
	}
	if err := rbac.Require(s.user(r), "product.write"); err != nil {
		httpx.Fail(w, 403, "FORBIDDEN", "tidak diizinkan", nil)
		return
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.Name == "" {
		httpx.Fail(w, 400, "BAD_REQUEST", "name wajib", nil)
		return
	}
	var id uuid.UUID
	if err := s.pool.QueryRow(r.Context(), `INSERT INTO categories(name,parent_id) VALUES($1,$2) RETURNING id`, body.Name, body.ParentID).Scan(&id); err != nil {
		httpx.Fail(w, 400, "CREATE_FAILED", err.Error(), nil)
		return
	}
	httpx.JSON(w, 201, map[string]any{"id": id}, nil)
}

func (s *Server) updateCategory(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if err := rbac.Require(uc, "product.write"); err != nil {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "tidak diizinkan", nil)
		return
	}
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "id kategori tidak valid", nil)
		return
	}
	var body struct {
		Name     *string `json:"name"`
		IsActive *bool   `json:"isActive"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || (body.Name == nil && body.IsActive == nil) {
		httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "name atau isActive wajib", nil)
		return
	}
	if body.Name != nil {
		name := strings.TrimSpace(*body.Name)
		if name == "" {
			httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "name tidak boleh kosong", nil)
			return
		}
		body.Name = &name
	}
	if body.IsActive != nil && !*body.IsActive {
		var used bool
		if err := s.pool.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM products WHERE category_id=$1 AND is_active)`, id).Scan(&used); err != nil {
			httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
			return
		}
		if used {
			httpx.Fail(w, http.StatusConflict, "CATEGORY_IN_USE", "kategori masih digunakan produk aktif", nil)
			return
		}
	}
	var name string
	var active bool
	err = s.pool.QueryRow(r.Context(), `UPDATE categories SET name=COALESCE($2,name),is_active=COALESCE($3,is_active) WHERE id=$1 RETURNING name,is_active`, id, body.Name, body.IsActive).Scan(&name, &active)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			httpx.Fail(w, http.StatusNotFound, "NOT_FOUND", "kategori tidak ditemukan", nil)
		} else {
			httpx.Fail(w, http.StatusConflict, "UPDATE_FAILED", err.Error(), nil)
		}
		return
	}
	s.audit(r.Context(), uc, "product.category.update", "category", &id, map[string]any{"name": name, "isActive": active})
	httpx.JSON(w, http.StatusOK, map[string]any{"id": id, "name": name, "isActive": active}, nil)
}

func (s *Server) pricingCatalog(w http.ResponseWriter, r *http.Request) {
	rows, err := s.pool.Query(r.Context(), `SELECT p.id,p.sku,p.name,p.pcs_per_carton,price.price_pcs,price.price_carton,price.effective_at,thumb.file_id FROM products p JOIN LATERAL (SELECT pp.price_pcs,pp.price_carton,pv.effective_at FROM product_prices pp JOIN price_versions pv ON pv.id=pp.price_version_id WHERE pp.product_id=p.id AND pv.effective_at<=now() ORDER BY pv.effective_at DESC,pv.created_at DESC,pv.id DESC LIMIT 1) price ON true LEFT JOIN LATERAL (SELECT product_photos.file_id FROM product_photos WHERE product_photos.product_id=p.id ORDER BY sort_order,id LIMIT 1) thumb ON true WHERE p.is_active ORDER BY p.name,p.id`)
	if err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer rows.Close()
	list := []map[string]any{}
	for rows.Next() {
		var id uuid.UUID
		var sku, name string
		var ppc int
		var pcs, carton int64
		var eff time.Time
		var photoFileID *uuid.UUID
		if err := rows.Scan(&id, &sku, &name, &ppc, &pcs, &carton, &eff, &photoFileID); err != nil {
			httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
			return
		}
		list = append(list, map[string]any{"id": id, "sku": sku, "name": name, "pcsPerCarton": ppc, "pricePcs": pcs, "priceCarton": carton, "effectiveAt": eff, "photoFileId": photoFileID})
	}
	httpx.JSON(w, 200, list, nil)
}

func (s *Server) createPriceVersion(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if err := rbac.Require(uc, "pricing.write"); err != nil {
		httpx.Fail(w, 403, "FORBIDDEN", "tidak diizinkan", nil)
		return
	}
	var body struct {
		VersionCode string    `json:"versionCode"`
		EffectiveAt time.Time `json:"effectiveAt"`
		Items       []struct {
			ProductID   uuid.UUID `json:"productId"`
			PricePCS    int64     `json:"pricePcs"`
			PriceCarton int64     `json:"priceCarton"`
		} `json:"items"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.VersionCode == "" || body.EffectiveAt.IsZero() || len(body.Items) == 0 {
		httpx.Fail(w, 400, "BAD_REQUEST", "versionCode, effectiveAt dan items wajib", nil)
		return
	}
	tx, err := s.pool.Begin(r.Context())
	if err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	var vid uuid.UUID
	if err := tx.QueryRow(r.Context(), `INSERT INTO price_versions(version_code,effective_at,created_by) VALUES($1,$2,$3) RETURNING id`, body.VersionCode, body.EffectiveAt, uc.UserID).Scan(&vid); err != nil {
		httpx.Fail(w, 409, "PRICE_VERSION_FAILED", err.Error(), nil)
		return
	}
	seen := map[uuid.UUID]bool{}
	for _, it := range body.Items {
		if it.ProductID == uuid.Nil || it.PricePCS <= 0 || it.PriceCarton <= 0 || seen[it.ProductID] {
			httpx.Fail(w, 400, "BAD_REQUEST", "price item invalid or duplicate", nil)
			return
		}
		seen[it.ProductID] = true
		var pcsPerCarton int
		if err := tx.QueryRow(r.Context(), `SELECT pcs_per_carton FROM products WHERE id=$1`, it.ProductID).Scan(&pcsPerCarton); err != nil {
			httpx.Fail(w, 400, "PRICE_VERSION_FAILED", "produk tidak ditemukan", nil)
			return
		}
		if it.PricePCS != productUnitPrice(it.PriceCarton, pcsPerCarton) {
			httpx.Fail(w, 400, "BAD_REQUEST", "pricePcs harus sama dengan priceCarton dibagi pcsPerCarton dan dibulatkan ke rupiah terdekat", nil)
			return
		}
		if _, err := tx.Exec(r.Context(), `INSERT INTO product_prices(product_id,price_version_id,price_pcs,price_carton) VALUES($1,$2,$3,$4)`, it.ProductID, vid, it.PricePCS, it.PriceCarton); err != nil {
			httpx.Fail(w, 400, "PRICE_VERSION_FAILED", err.Error(), nil)
			return
		}
	}
	if err := tx.Commit(r.Context()); err != nil {
		httpx.Fail(w, 500, "SERVER_ERROR", err.Error(), nil)
		return
	}
	httpx.JSON(w, 201, map[string]any{"id": vid}, nil)
}
