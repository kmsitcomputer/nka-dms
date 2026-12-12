#!/usr/bin/env bash
# DEV/STAGING restore only — never against production without Owner authorization
set -euo pipefail
DUMP="${1:?usage: nka-restore.sh path-to.sql}"
DB_URL="${NKA_DATABASE_URL:-postgres://nka:nka_dev_password@127.0.0.1:5432/nka_dms?sslmode=disable}"
psql "$DB_URL" -v ON_ERROR_STOP=1 -f "$DUMP"
echo "Restore completed from $DUMP"