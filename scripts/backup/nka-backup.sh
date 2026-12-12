#!/usr/bin/env bash
# Internal VPS backup script (DEV/STAGING only — not production deployment)
set -euo pipefail
BACKUP_DIR="${NKA_BACKUP_DIR:-./data/backups}"
DB_URL="${NKA_DATABASE_URL:-postgres://nka:nka_dev_password@127.0.0.1:5432/nka_dms?sslmode=disable}"
STAMP="$(date +%Y%m%d-%H%M%S)"
mkdir -p "$BACKUP_DIR"
DUMP="$BACKUP_DIR/nka_dms_${STAMP}.sql"
pg_dump "$DB_URL" > "$DUMP"
sha256sum "$DUMP" | tee "$DUMP.sha256"
echo "Backup written: $DUMP"