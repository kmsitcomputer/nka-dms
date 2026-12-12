#!/usr/bin/env python3
"""DEV-only: prove WAREHOUSE can actually complete a manifest, not just avoid the 403.

Reads the Sales picker the way the Web form does, creates a manifest for the first returned
Sales, verifies it appears in the list, then removes the fixture rows. Nothing in the
permission registry is changed for this.
"""
import json
import os
import subprocess
import sys
import urllib.error
import urllib.request

BASE = os.environ.get("NKA_DEV_API_BASE", "http://localhost:19080").rstrip("/")
DB = os.environ.get("NKA_DEV_DB_CONTAINER", "docker-postgres-1")


def login(email, password):
    req = urllib.request.Request(
        f"{BASE}/api/v1/auth/login",
        data=json.dumps({"username": email, "password": password}).encode(),
        headers={"Content-Type": "application/json"}, method="POST")
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read())["data"]["accessToken"]


def call(method, path, token, body=None):
    data = json.dumps(body).encode() if body is not None else None
    headers = {"Authorization": f"Bearer {token}"}
    if data:
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(BASE + path, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            return resp.status, json.loads(resp.read() or b"{}")
    except urllib.error.HTTPError as exc:
        return exc.code, json.loads(exc.read().decode("utf-8", "replace") or "{}")


def psql(sql):
    out = subprocess.run(["docker", "exec", DB, "psql", "-U", "nka", "-d", "nka_dms",
                          "-At", "-c", sql], capture_output=True, text=True, check=True)
    return [l for l in out.stdout.splitlines() if l.strip()]


def main():
    password = os.environ.get("NKA_DEV_PASSWORD")
    if not password:
        raise SystemExit("Set NKA_DEV_PASSWORD locally; never store credentials in Git.")
    token = login("warehouse@niagakitaabadi.com", password)
    checks, failures = [], []

    def expect(name, ok, detail):
        checks.append({"check": name, "pass": bool(ok), "detail": detail})
        if not ok:
            failures.append(name)

    status, picker = call("GET", "/api/v1/sales-manifests/sales-options", token)
    sales = picker.get("data") or []
    expect("picker returns 200", status == 200, status)
    expect("picker returns at least one Sales", len(sales) > 0, len(sales))
    expect("picker rows carry an id and code", all(s.get("id") and s.get("employeeCode") for s in sales),
           [list(s.keys()) for s in sales[:1]])

    before = int(psql("SELECT count(*) FROM sales_manifests;")[0] or 0)
    manifest_id = None
    if sales:
        status, created = call("POST", "/api/v1/sales-manifests", token, {
            "salesEmployeeId": sales[0]["id"],
            "items": [{"productId": psql("SELECT id FROM products WHERE sku='UJ-UM-200-FULL-CREAM';")[0],
                       "carryQtyCartons": 1, "carryLooseQtyPcs": 0}],
        })
        expect("WAREHOUSE manifest create accepted", status in (200, 201),
               {"status": status, "body": created})
        manifest_id = (created.get("data") or {}).get("id")
        expect("created manifest has an id", bool(manifest_id), manifest_id)

        if manifest_id:
            status, listing = call("GET", "/api/v1/sales-manifests", token)
            ids = [m.get("id") for m in (listing.get("data") or [])]
            expect("new manifest visible to WAREHOUSE", manifest_id in ids, ids[:5])
            status, detail = call("GET", f"/api/v1/sales-manifests/{manifest_id}", token)
            items = (detail.get("data") or {}).get("items") or []
            expect("detail returns items", status == 200 and len(items) == 1,
                   {"status": status, "items": len(items)})
            expect("carry qty converted to PCS",
                   items and items[0].get("carryQtyPcs") == 24,
                   items[0].get("carryQtyPcs") if items else None)

    after = int(psql("SELECT count(*) FROM sales_manifests;")[0] or 0)
    if manifest_id:
        psql(f"DELETE FROM sales_manifest_items WHERE manifest_id='{manifest_id}';")
        psql(f"DELETE FROM sales_manifests WHERE id='{manifest_id}';")
        rest = int(psql("SELECT count(*) FROM sales_manifests;")[0] or 0)
        expect("fixture removed, count back to baseline", rest == before, {"before": before, "now": rest})

    print(json.dumps({"checks": checks, "failures": failures,
                      "result": "PASS" if not failures else "FAIL"}, indent=2))
    return 0 if not failures else 1


if __name__ == "__main__":
    sys.exit(main())
