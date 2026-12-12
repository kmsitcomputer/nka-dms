#!/usr/bin/env bash
# DEV backup: PostgreSQL custom-format dump + media tarball + checksums (does not touch production).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
BACKUP_DIR="${NKA_BACKUP_DIR:-$ROOT/data/backups}"
STAMP="$(date +%Y%m%d-%H%M%S)"
mkdir -p "$BACKUP_DIR"

DUMP="$BACKUP_DIR/nka_dms_${STAMP}.dump"
if command -v pg_dump >/dev/null 2>&1; then
  DB_URL="${NKA_DATABASE_URL:-postgres://nka:nka_dev_password@127.0.0.1:5432/nka_dms?sslmode=disable}"
  pg_dump -Fc "$DB_URL" -f "$DUMP"
else
  PG_CONTAINER="${NKA_PG_CONTAINER:-docker-postgres-1}"
  docker exec "$PG_CONTAINER" pg_dump -U nka -Fc nka_dms > "$DUMP"
fi
sha256sum "$DUMP" | tee "$DUMP.sha256"

MEDIA_VOL="${NKA_MEDIA_VOLUME:-docker_nka_media}"
MEDIA_ARCHIVE="$BACKUP_DIR/nka_media_${STAMP}.tar.gz"
if docker volume inspect "$MEDIA_VOL" >/dev/null 2>&1; then
  docker run --rm -v "${MEDIA_VOL}:/data:ro" -v "$BACKUP_DIR:/backup" alpine:3.20 \
    tar czf "/backup/$(basename "$MEDIA_ARCHIVE")" -C /data .
  sha256sum "$MEDIA_ARCHIVE" | tee "$MEDIA_ARCHIVE.sha256"
  echo "Media backup: $MEDIA_ARCHIVE"
else
  echo "WARN: volume $MEDIA_VOL not found; media backup skipped"
fi

echo "Database backup: $DUMP"