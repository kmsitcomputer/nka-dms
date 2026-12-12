-- +goose Up
-- Media integrity for catalog photos (CP-148 / FAV-T10, IMP-003 photo management).
--
-- product_photos.file_id was an unenforced UUID: a link could point at a deleted
-- files row, and nothing stopped the same image being attached to one product twice.
-- Both happened in DEV (UJ-SAJ-250 carries two links to byte-identical blobs).

ALTER TABLE product_photos
    ADD CONSTRAINT product_photos_file_id_fkey
    FOREIGN KEY (file_id) REFERENCES files(id) ON DELETE CASCADE;

ALTER TABLE product_photos
    ADD CONSTRAINT product_photos_product_id_file_id_key UNIQUE (product_id, file_id);

-- Content hash is filled by scripts/media/backfill-file-sha256.py for rows written
-- before this migration; the handler populates it for every new upload. Nullable so
-- pre-existing rows are not fabricated, but the format is enforced when present.
ALTER TABLE files
    ADD COLUMN sha256 TEXT CHECK (sha256 IS NULL OR sha256 ~ '^[0-9a-f]{64}$');

-- Non-unique: two products may legitimately carry the same artwork, and deleteProductPhoto
-- removes the blob when a link is dropped, so files rows are not shared across products.
-- Duplicate media for the SAME product is prevented in the upload handler, under the
-- product row lock, by matching sha256 against that product's existing links.
CREATE INDEX files_sha256_idx ON files(sha256) WHERE sha256 IS NOT NULL;

-- +goose Down
DROP INDEX IF EXISTS files_sha256_idx;
ALTER TABLE files DROP COLUMN IF EXISTS sha256;
ALTER TABLE product_photos DROP CONSTRAINT IF EXISTS product_photos_product_id_file_id_key;
ALTER TABLE product_photos DROP CONSTRAINT IF EXISTS product_photos_file_id_fkey;
