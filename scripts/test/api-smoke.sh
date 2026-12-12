#!/usr/bin/env bash
set -euo pipefail
API="${NKA_API:-http://127.0.0.1:19080}"
: "${NKA_DEV_PASSWORD:?Set NKA_DEV_PASSWORD locally; never store credentials in Git}"
LOGIN_BODY=$(NKA_DEV_PASSWORD="$NKA_DEV_PASSWORD" python3 -c 'import json,os; print(json.dumps({"username":"pusat","password":os.environ["NKA_DEV_PASSWORD"]}))')
echo "healthz..."
curl -sf "$API/healthz" | head -1
echo "login..."
TOKEN=$(curl -sf -X POST "$API/api/v1/auth/login" -H 'Content-Type: application/json' -d "$LOGIN_BODY" | python3 -c 'import sys,json; print(json.load(sys.stdin)["data"]["accessToken"])')
echo "me..."
curl -sf -H "Authorization: Bearer $TOKEN" "$API/api/v1/auth/me" | head -c 200
echo
echo "branches..."
curl -sf -H "Authorization: Bearer $TOKEN" "$API/api/v1/branches" | head -c 200
echo
echo "OK"