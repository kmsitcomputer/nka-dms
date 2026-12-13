package server

import (
	"net"
	"net/http"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/kmsitcomputer/nka-dms/apps/api/internal/httpx"
)

var publicReadWindows = struct {
	sync.Mutex
	entries map[string]publicReadWindow
	checks  uint64
}{entries: make(map[string]publicReadWindow)}

type publicReadWindow struct {
	started time.Time
	count   int
}

func publicReadRateLimit(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		ip := r.RemoteAddr
		if host, _, err := net.SplitHostPort(ip); err == nil {
			ip = host
		}
		now := time.Now()
		publicReadWindows.Lock()
		publicReadWindows.checks++
		if _, known := publicReadWindows.entries[ip]; !known && len(publicReadWindows.entries) >= 4096 {
			ip = "overflow"
		}
		if publicReadWindows.checks%256 == 0 {
			for key, window := range publicReadWindows.entries {
				if now.Sub(window.started) >= time.Minute {
					delete(publicReadWindows.entries, key)
				}
			}
		}
		window := publicReadWindows.entries[ip]
		if now.Sub(window.started) >= time.Minute {
			window = publicReadWindow{started: now}
		}
		window.count++
		publicReadWindows.entries[ip] = window
		limited := window.count > 120
		publicReadWindows.Unlock()
		if limited {
			w.Header().Set("Retry-After", "60")
			httpx.Fail(w, http.StatusTooManyRequests, "RATE_LIMITED", "terlalu banyak permintaan katalog; coba kembali sebentar lagi", nil)
			return
		}
		next.ServeHTTP(w, r)
	})
}

// publicRoutes exposes only the small, read-only subset needed by the company
// landing page. Operational APIs remain behind authenticate middleware.
func (s *Server) publicRoutes() http.Handler {
	r := chi.NewRouter()
	r.Use(publicReadRateLimit)
	r.Get("/profile", s.publicCompanyProfile)
	r.Get("/branches", s.publicBranches)
	r.Get("/catalog", s.publicCatalog)
	r.Get("/catalog/{productID}/photo", s.publicProductPhoto)
	return r
}

func (s *Server) publicCompanyProfile(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "public, max-age=300, stale-while-revalidate=600")
	var legal, trade, tagline, motto string
	var address, phone *string
	err := s.pool.QueryRow(r.Context(), `
		SELECT legal_name, trade_name, tagline, motto, address, phone
		FROM companies ORDER BY created_at LIMIT 1`).Scan(&legal, &trade, &tagline, &motto, &address, &phone)
	if err != nil {
		httpx.Fail(w, http.StatusNotFound, "NOT_FOUND", "profil perusahaan belum tersedia", nil)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"legalName": legal, "tradeName": trade, "tagline": tagline, "motto": motto, "address": address, "phone": phone}, nil)
}

func (s *Server) publicBranches(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "public, max-age=300, stale-while-revalidate=600")
	rows, err := s.pool.Query(r.Context(), `
		SELECT b.name, COALESCE(NULLIF(bp.display_name,''), b.name), b.address, b.phone,
		       ST_Y(b.location::geometry)::float8, ST_X(b.location::geometry)::float8
		FROM branches b LEFT JOIN branch_profiles bp ON bp.branch_id=b.id
		WHERE b.is_active ORDER BY COALESCE(NULLIF(bp.display_name,''), b.name)`)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", "data cabang tidak tersedia", nil)
		return
	}
	defer rows.Close()
	type branch struct {
		Name        string   `json:"name"`
		DisplayName string   `json:"displayName"`
		Address     *string  `json:"address"`
		Phone       *string  `json:"phone"`
		Latitude    *float64 `json:"latitude"`
		Longitude   *float64 `json:"longitude"`
	}
	items := make([]branch, 0)
	for rows.Next() {
		var item branch
		if err := rows.Scan(&item.Name, &item.DisplayName, &item.Address, &item.Phone, &item.Latitude, &item.Longitude); err != nil {
			httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", "data cabang tidak valid", nil)
			return
		}
		items = append(items, item)
	}
	if rows.Err() != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", "data cabang tidak tersedia", nil)
		return
	}
	httpx.JSON(w, http.StatusOK, items, nil)
}

func (s *Server) publicCatalog(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "public, max-age=180, stale-while-revalidate=300")
	rows, err := s.pool.Query(r.Context(), `
		SELECT p.id, p.sku, p.name, p.pcs_per_carton,
		       COALESCE(b.name,''), COALESCE(c.name,''), price.price_carton, photo.file_id
		FROM products p
		LEFT JOIN brands b ON b.id=p.brand_id
		LEFT JOIN categories c ON c.id=p.category_id
		JOIN LATERAL (
		  SELECT pp.price_carton FROM product_prices pp
		  JOIN price_versions pv ON pv.id=pp.price_version_id
		  WHERE pp.product_id=p.id AND pv.effective_at<=now()
		  ORDER BY pv.effective_at DESC,pv.created_at DESC,pv.id DESC LIMIT 1
		) price ON true
		LEFT JOIN LATERAL (
		  SELECT f.id AS file_id
		  FROM product_photos ph JOIN files f ON f.id=ph.file_id
		  WHERE ph.product_id=p.id AND f.mime_type IN ('image/jpeg','image/png','image/webp','image/gif')
		  ORDER BY ph.sort_order,ph.id LIMIT 1
		) photo ON true
		WHERE p.is_active AND price.price_carton>0
		ORDER BY b.name,c.name,p.name,p.sku`)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", "katalog belum tersedia", nil)
		return
	}
	defer rows.Close()
	type product struct {
		ID           uuid.UUID `json:"id"`
		SKU          string    `json:"sku"`
		Name         string    `json:"name"`
		PCSPerCarton int       `json:"pcsPerCarton"`
		Brand        string    `json:"brand"`
		Category     string    `json:"category"`
		PriceCarton  int64     `json:"priceCarton"`
		PhotoURL     string    `json:"photoUrl,omitempty"`
	}
	items := make([]product, 0)
	for rows.Next() {
		var item product
		var photoFileID *uuid.UUID
		if err := rows.Scan(&item.ID, &item.SKU, &item.Name, &item.PCSPerCarton, &item.Brand, &item.Category, &item.PriceCarton, &photoFileID); err != nil {
			httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", "katalog tidak valid", nil)
			return
		}
		if photoFileID != nil {
			item.PhotoURL = "/api/v1/public/catalog/" + item.ID.String() + "/photo?v=" + photoFileID.String()
		}
		items = append(items, item)
	}
	if rows.Err() != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", "katalog tidak tersedia", nil)
		return
	}
	httpx.JSON(w, http.StatusOK, items, nil)
}

func (s *Server) publicProductPhoto(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "productID"))
	if err != nil {
		http.NotFound(w, r)
		return
	}
	version, err := uuid.Parse(r.URL.Query().Get("v"))
	if err != nil {
		http.NotFound(w, r)
		return
	}
	var path, mime string
	err = s.pool.QueryRow(r.Context(), `
		SELECT f.storage_path, f.mime_type
		FROM products p
		JOIN product_photos pp ON pp.product_id=p.id
		JOIN files f ON f.id=pp.file_id
		WHERE p.id=$1 AND p.is_active AND f.id=$2 AND f.mime_type IN ('image/jpeg','image/png','image/webp','image/gif')
		ORDER BY pp.sort_order,pp.id LIMIT 1`, id, version).Scan(&path, &mime)
	if err != nil || !filepath.IsAbs(path) || strings.Contains(filepath.Clean(path), "..") {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Content-Type", mime)
	http.ServeFile(w, r, path)
}
