package server

import (
	"crypto/sha256"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/kmsitcomputer/nka-dms/apps/api/internal/httpx"
	"github.com/kmsitcomputer/nka-dms/apps/api/internal/rbac"
)

// mediaDigestHex is the content key used to recognise a re-uploaded image.
func mediaDigestHex(data []byte) string {
	return fmt.Sprintf("%x", sha256.Sum256(data))
}

func (s *Server) listProductPhotos(w http.ResponseWriter, r *http.Request) {
	productID := chi.URLParam(r, "id")
	var exists bool
	if err := s.pool.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM products WHERE id=$1)`, productID).Scan(&exists); err != nil || !exists {
		httpx.Fail(w, http.StatusNotFound, "NOT_FOUND", "produk tidak ditemukan", nil)
		return
	}
	rows, err := s.pool.Query(r.Context(), `
		SELECT pp.id, pp.file_id, pp.sort_order, f.mime_type, f.size_bytes, f.sha256
		FROM product_photos pp LEFT JOIN files f ON f.id=pp.file_id
		WHERE pp.product_id=$1 ORDER BY pp.sort_order, pp.id`, productID)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer rows.Close()
	photos := make([]map[string]any, 0)
	for rows.Next() {
		var id, fileID uuid.UUID
		var order int
		var mime, sha *string
		var size *int64
		if err := rows.Scan(&id, &fileID, &order, &mime, &size, &sha); err != nil {
			httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
			return
		}
		photos = append(photos, map[string]any{"id": id, "fileId": fileID, "sortOrder": order, "mimeType": mime, "sizeBytes": size, "sha256": sha, "downloadUrl": fmt.Sprintf("/api/v1/files/%s/download", fileID)})
	}
	if err := rows.Err(); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	httpx.JSON(w, http.StatusOK, photos, nil)
}

func (s *Server) uploadProductPhoto(w http.ResponseWriter, r *http.Request) {
	uc := s.user(r)
	if err := rbac.Require(uc, "product.write"); err != nil {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "hanya Pusat dapat mengubah foto produk", nil)
		return
	}
	productID := chi.URLParam(r, "id")
	r.Body = http.MaxBytesReader(w, r.Body, 10<<20)
	if err := r.ParseMultipartForm(10 << 20); err != nil {
		httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "gambar maksimal 10 MB diperlukan", nil)
		return
	}
	file, header, err := r.FormFile("file")
	if err != nil {
		httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "field file diperlukan", nil)
		return
	}
	defer file.Close()
	if header.Size > 10<<20 {
		httpx.Fail(w, http.StatusRequestEntityTooLarge, "FILE_TOO_LARGE", "gambar maksimal 10 MB", nil)
		return
	}
	data, err := io.ReadAll(io.LimitReader(file, 10<<20+1))
	if err != nil || len(data) == 0 || len(data) > 10<<20 {
		httpx.Fail(w, http.StatusBadRequest, "BAD_REQUEST", "gambar kosong atau melebihi 10 MB", nil)
		return
	}
	sniffLen := len(data)
	if sniffLen > 512 {
		sniffLen = 512
	}
	mime := http.DetectContentType(data[:sniffLen])
	if mime != "image/jpeg" && mime != "image/png" && mime != "image/webp" {
		httpx.Fail(w, http.StatusUnsupportedMediaType, "UNSUPPORTED_MEDIA_TYPE", "gambar harus JPEG, PNG, atau WebP", nil)
		return
	}
	tx, err := s.pool.Begin(r.Context())
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	var lockedProduct uuid.UUID
	if err := tx.QueryRow(r.Context(), `SELECT id FROM products WHERE id=$1 FOR UPDATE`, productID).Scan(&lockedProduct); err != nil {
		httpx.Fail(w, http.StatusNotFound, "NOT_FOUND", "produk tidak ditemukan", nil)
		return
	}
	sha := mediaDigestHex(data)
	// Re-uploading bytes this product already holds is a retry, not a new photo:
	// return the existing link so a flaky client cannot stack identical media.
	// Safe to read before writing because the product row is locked above.
	var existingPhoto, existingFile uuid.UUID
	var existingOrder int
	err = tx.QueryRow(r.Context(), `
		SELECT pp.id, pp.file_id, pp.sort_order
		FROM product_photos pp JOIN files f ON f.id=pp.file_id
		WHERE pp.product_id=$1 AND f.sha256=$2
		ORDER BY pp.sort_order, pp.id LIMIT 1`, productID, sha).
		Scan(&existingPhoto, &existingFile, &existingOrder)
	if err == nil {
		if err := tx.Commit(r.Context()); err != nil {
			httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
			return
		}
		// No blob was written yet, so there is nothing to clean up on this path.
		httpx.JSON(w, http.StatusOK, map[string]any{"id": existingPhoto, "fileId": existingFile, "sortOrder": existingOrder, "deduplicated": true}, nil)
		return
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	fileID := uuid.New()
	dest := filepath.Join(s.cfg.StoragePath, fileID.String())
	if err := os.MkdirAll(s.cfg.StoragePath, 0o755); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "STORAGE_FAILED", err.Error(), nil)
		return
	}
	if err := os.WriteFile(dest, data, 0o644); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "STORAGE_FAILED", err.Error(), nil)
		return
	}
	keepFile := false
	defer func() {
		if !keepFile {
			_ = os.Remove(dest)
		}
	}()
	// A newly uploaded image becomes the catalog thumbnail consistently across
	// Web, mobile and sales catalogs, which select the lowest sort_order.
	if _, err := tx.Exec(r.Context(), `UPDATE product_photos SET sort_order=sort_order+1 WHERE product_id=$1 AND sort_order>=0`, productID); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	var photoID uuid.UUID
	err = tx.QueryRow(r.Context(), `INSERT INTO files(id,storage_path,mime_type,size_bytes,uploaded_by,sha256) VALUES($1,$2,$3,$4,$5,$6) RETURNING id`, fileID, dest, mime, len(data), uc.UserID, sha).Scan(&fileID)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "FILE_CREATE_FAILED", err.Error(), nil)
		return
	}
	order := 0
	if err := tx.QueryRow(r.Context(), `INSERT INTO product_photos(product_id,file_id,sort_order) VALUES($1,$2,$3) RETURNING id`, productID, fileID, order).Scan(&photoID); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "PHOTO_LINK_FAILED", err.Error(), nil)
		return
	}
	if err := tx.Commit(r.Context()); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	keepFile = true
	httpx.JSON(w, http.StatusCreated, map[string]any{"id": photoID, "fileId": fileID, "sortOrder": order}, nil)
}

func (s *Server) deleteProductPhoto(w http.ResponseWriter, r *http.Request) {
	if err := rbac.Require(s.user(r), "product.write"); err != nil {
		httpx.Fail(w, http.StatusForbidden, "FORBIDDEN", "hanya Pusat dapat mengubah foto produk", nil)
		return
	}
	productID, photoID := chi.URLParam(r, "id"), chi.URLParam(r, "photoId")
	tx, err := s.pool.Begin(r.Context())
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()
	var active bool
	if err := tx.QueryRow(r.Context(), `SELECT is_active FROM products WHERE id=$1 FOR UPDATE`, productID).Scan(&active); err != nil {
		httpx.Fail(w, http.StatusNotFound, "NOT_FOUND", "produk tidak ditemukan", nil)
		return
	}
	if active {
		var photoCount int
		if err := tx.QueryRow(r.Context(), `SELECT count(*) FROM product_photos WHERE product_id=$1`, productID).Scan(&photoCount); err != nil {
			httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
			return
		}
		var removingOnlyPhoto bool
		if err := tx.QueryRow(r.Context(), `SELECT $2=1 AND EXISTS(SELECT 1 FROM product_photos WHERE id=$1 AND product_id=$3)`, photoID, photoCount, productID).Scan(&removingOnlyPhoto); err != nil {
			httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
			return
		}
		if removingOnlyPhoto {
			httpx.Fail(w, http.StatusConflict, "PHOTO_REQUIRED", "nonaktifkan produk sebelum menghapus foto terakhir", nil)
			return
		}
	}
	var fileID uuid.UUID
	if err := tx.QueryRow(r.Context(), `DELETE FROM product_photos WHERE id=$1 AND product_id=$2 RETURNING file_id`, photoID, productID).Scan(&fileID); err != nil {
		if err == pgx.ErrNoRows {
			httpx.Fail(w, http.StatusNotFound, "NOT_FOUND", "foto produk tidak ditemukan", nil)
			return
		}
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	var storagePath string
	if err := tx.QueryRow(r.Context(), `DELETE FROM files WHERE id=$1 RETURNING storage_path`, fileID).Scan(&storagePath); err != nil && err != pgx.ErrNoRows {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	if err := tx.Commit(r.Context()); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "SERVER_ERROR", err.Error(), nil)
		return
	}
	if storagePath != "" {
		_ = os.Remove(storagePath)
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"removed": true, "fileId": fileID}, nil)
}
