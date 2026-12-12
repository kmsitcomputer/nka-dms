#!/usr/bin/env bash
# Scoped six-role DEV acceptance: login + dashboard + push-status per Owner test accounts.
set -euo pipefail
API="${NKA_API_BASE:-https://nkadms.kmsit.localhost}"
: "${NKA_DEV_PASSWORD:?Set NKA_DEV_PASSWORD locally; never store credentials in Git}"
PASS="$NKA_DEV_PASSWORD"
EVIDENCE_DIR="${NKA_EVIDENCE_DIR:-doc/13-AUDIT-VERIFICATION/evidence/cursor-final}"
mkdir -p "$EVIDENCE_DIR"
LOG="$EVIDENCE_DIR/six-role-api-$(date +%Y%m%d-%H%M%S).log"
exec > >(tee -a "$LOG") 2>&1

accounts=(
  "CENTRAL|admin@niagakitaabadi.com|central"
  "BRANCH_OWNER|cabang1@niagakitaabadi.com|branch"
  "BRANCH_ADMIN|adm1@niagakitaabadi.com|admin"
  "WAREHOUSE|warehouse@niagakitaabadi.com|warehouse"
  "SALES|sales@niagakitaabadi.com|sales"
  "PARTNER|toko@niagakitaabadi.com|partner"
)

echo "API base: $API"
FAIL=0
for entry in "${accounts[@]}"; do
  IFS='|' read -r role user dash <<<"$entry"
  echo "--- $role ($user) ---"
  resp=$(curl -sk -X POST "$API/api/v1/auth/login" -H 'Content-Type: application/json' -d "{\"username\":\"$user\",\"password\":\"$PASS\"}")
  token=$(printf '%s' "$resp" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('data',{}).get('accessToken',''))" 2>/dev/null || true)
  if [[ -z "$token" ]]; then
    echo "LOGIN FAIL: $resp"
    FAIL=1
    continue
  fi
  me=$(curl -sk -H "Authorization: Bearer $token" "$API/api/v1/auth/me")
  rc=$(printf '%s' "$me" | python3 -c "import sys,json; print(json.load(sys.stdin)['data']['roleCode'])")
  dash_code=$(curl -sk -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $token" "$API/api/v1/dashboard/$dash")
  push_code=$(curl -sk -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $token" "$API/api/v1/notifications/push-status")
  echo "roleCode=$rc dashboard/$dash=$dash_code push-status=$push_code"
  if [[ "$rc" != "$role" ]] || [[ "$dash_code" != "200" ]] || [[ "$push_code" != "200" ]]; then
    FAIL=1
  fi
done
if [[ "$FAIL" -eq 0 ]]; then echo "SIX-ROLE API: PASS"; else echo "SIX-ROLE API: FAIL"; exit 1; fi