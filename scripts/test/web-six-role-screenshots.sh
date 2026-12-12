#!/usr/bin/env bash
# Helper: emits login URLs and credentials for manual/browser capture (six roles).
set -euo pipefail
BASE="${NKA_WEB_BASE:-https://nkadms.kmsit.localhost}"
EVIDENCE="doc/13-AUDIT-VERIFICATION/evidence/cursor-final/web-roles-manifest.txt"
mkdir -p "$(dirname "$EVIDENCE")"
cat >"$EVIDENCE" <<EOF
# Web six-role capture manifest $(date -Iseconds)
# Login at $BASE then hard-refresh after deploy.
# Password must be supplied locally by the Owner; this manifest never stores it.

CENTRAL|admin@niagakitaabadi.com|Executive Command Center|/
BRANCH_OWNER|cabang1@niagakitaabadi.com|Business Performance|/
BRANCH_ADMIN|adm1@niagakitaabadi.com|Financial Operations|/
WAREHOUSE|warehouse@niagakitaabadi.com|Smart Inventory|/
SALES|sales@niagakitaabadi.com|Field Sales|/
PARTNER|toko@niagakitaabadi.com|Premium B2B|/

Save screenshots as:
  web-role-<ROLE>-dashboard-light.png
  web-role-<ROLE>-dashboard-dark.png (toggle theme)
EOF
echo "Wrote $EVIDENCE"