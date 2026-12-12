#!/usr/bin/env python3
"""Idempotently import the Owner-approved Ultra Jaya catalog via production API."""

import csv
import hashlib
import json
import os
import pathlib
import sys
import urllib.error
import urllib.request


ROOT = pathlib.Path(__file__).resolve().parents[1]
MASTER = ROOT / "doc/08-IMPLEMENTATION/master-data/NKA-PRODUCT-MASTER-001"
STAGING = MASTER / "ULTRAJAYA-MASTER-STAGING.json"
PHOTO_MANIFEST = MASTER / "NKA-PRODUCT-PHOTO-MANIFEST.csv"
API_BASE = os.environ.get("NKA_PROD_API_BASE", "https://niagakitaabadi.com").rstrip("/")
CATEGORY_NAMES = {
    "Susu Ultra UHT": "Susu UHT",
    "Ultra Mimi UHT": "Susu UHT Anak",
    "Teh Kotak UHT": "Teh UHT",
    "Sari Kacang Hijau": "Minuman Kacang Hijau",
    "Sari Asem Jawa": "Minuman Asam Jawa",
}


def call(method, path, token=None, data=None, content_type="application/json"):
    headers = {}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    if data is not None:
        headers["Content-Type"] = content_type
    req = urllib.request.Request(API_BASE + path, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=45) as response:
            raw = response.read()
            return response.status, json.loads(raw) if raw else {}
    except urllib.error.HTTPError as exc:
        raise RuntimeError(f"{method} {path}: HTTP {exc.code}") from None


def post_json(path, token, payload):
    return call("POST", path, token, json.dumps(payload).encode())


def load_manifest():
    staging = json.loads(STAGING.read_text())
    photos = {row["sku_id"]: row for row in csv.DictReader(PHOTO_MANIFEST.open())}
    rows = staging.get("records", [])
    if len(rows) != 26 or len({row.get("sku") for row in rows}) != 26:
        raise SystemExit("Owner staging manifest must contain 26 unique SKUs")
    if len(photos) != 26:
        raise SystemExit("Owner photo manifest must contain 26 SKU assets")
    for row in rows:
        sku = row["sku"]
        photo = photos.get(sku)
        if not photo or photo.get("usage_status") != "IN_USE" or photo.get("visual_verdict") != "MATCH":
            raise SystemExit(f"Owner photo manifest is not approved for {sku}")
        relative = row.get("owner_reference_asset", "")
        asset = ROOT / "NKA-Product-Master-UltraJaya" / relative
        if not relative or not asset.is_file():
            raise SystemExit(f"Owner photo asset is missing for {sku}")
        digest = hashlib.sha256(asset.read_bytes()).hexdigest()
        if digest != row.get("owner_reference_sha256") or digest != photo.get("owner_reference_sha256"):
            raise SystemExit(f"Owner photo SHA-256 does not match the approved manifest for {sku}")
        expected, remainder = divmod(row["carton_price_idr"], row["pcs_per_carton"])
        if remainder * 2 >= row["pcs_per_carton"]:
            expected += 1
        if expected != row["pcs_price_idr"] or row.get("barcode") is not None:
            raise SystemExit(f"Owner price/conversion/barcode invariant failed for {sku}")
    return rows


def main():
    if len(sys.argv) != 2 or sys.argv[1] not in {"--dry-run", "--execute"}:
        raise SystemExit("usage: import_ultrajaya_production.py --dry-run|--execute")
    execute = sys.argv[1] == "--execute"
    if API_BASE not in {"https://niagakitaabadi.com", "https://www.niagakitaabadi.com", "http://127.0.0.1:18087"}:
        raise SystemExit("production API base must be the Owner domain or its local production vhost")
    if execute and os.environ.get("NKA_PROD_IMPORT_CONFIRM") != "I_CONFIRM_NKA_PRODUCTION_MASTER_DATA":
        raise SystemExit("production write requires the explicit NKA_PROD_IMPORT_CONFIRM guard")
    rows = load_manifest()
    if not execute:
        print(json.dumps({"mode": "dry-run", "skuCount": len(rows), "verifiedOwnerPhotos": len(rows), "writes": 0}))
        return

    password_file = pathlib.Path(os.environ.get("NKA_PROD_ADMIN_PASSWORD_FILE", "/root/nka-dms-initial-admin.txt"))
    password = password_file.read_text().strip()
    if len(password) < 24:
        raise SystemExit("initial production admin password file must contain a generated strong secret")
    _, login = post_json("/api/v1/auth/login", None, {"username": "admin@niagakitaabadi.com", "password": password})
    token = login.get("data", {}).get("accessToken")
    if not token:
        raise SystemExit("production central administrator authentication failed")
    _, me = call("GET", "/api/v1/auth/me", token)
    if me.get("data", {}).get("roleCode") != "CENTRAL":
        raise SystemExit("production import account must have CENTRAL role")

    _, listing = call("GET", "/api/v1/products", token)
    by_sku = {product["sku"]: product for product in listing.get("data") or []}
    for row in rows:
        name = f"{row['product']} {row['size']}" + (f" — {row['variant']}" if row.get("variant") else "")
        product = by_sku.get(row["sku"])
        if product:
            expected = {"name": name, "pcsPerCarton": row["pcs_per_carton"], "pricePcs": row["pcs_price_idr"], "priceCarton": row["carton_price_idr"], "barcode": None, "brand": "Ultra Jaya", "category": CATEGORY_NAMES[row["product"]]}
            mismatch = {key: (product.get(key), value) for key, value in expected.items() if product.get(key) != value}
            if mismatch:
                raise RuntimeError(f"existing production SKU conflicts with Owner-approved master data: {row['sku']}")

    _, brands = call("GET", "/api/v1/products/brands", token)
    brand_id = next((item["id"] for item in (brands.get("data") or []) if item["name"].casefold() == "ultra jaya"), None)
    if not brand_id:
        _, created = post_json("/api/v1/products/brands", token, {"name": "Ultra Jaya"})
        brand_id = created["data"]["id"]
    _, categories = call("GET", "/api/v1/products/categories", token)
    category_ids = {item["name"]: item["id"] for item in (categories.get("data") or [])}
    for name in set(CATEGORY_NAMES.values()):
        if name not in category_ids:
            _, created = post_json("/api/v1/products/categories", token, {"name": name})
            category_ids[name] = created["data"]["id"]

    created_count = attached_count = activated_count = 0
    manifest = json.loads(STAGING.read_text())
    for row in rows:
        product = by_sku.get(row["sku"])
        if not product:
            variant = f" — {row['variant']}" if row.get("variant") else ""
            payload = {
                "sku": row["sku"], "name": f"{row['product']} {row['size']}{variant}",
                "brandId": brand_id, "categoryId": category_ids[CATEGORY_NAMES[row["product"]]],
                "barcode": "", "pcsPerCarton": row["pcs_per_carton"],
                "pricePcs": row["pcs_price_idr"], "priceCarton": row["carton_price_idr"], "isActive": False,
            }
            _, result = post_json("/api/v1/products", token, payload)
            product = {"id": result["data"]["id"], "isActive": False}
            created_count += 1
        product_id = product["id"]
        _, photos = call("GET", f"/api/v1/products/{product_id}/photos", token)
        approved_hash = row["owner_reference_sha256"]
        if photos.get("data"):
            if not any(photo.get("sha256") == approved_hash for photo in photos["data"]):
                raise RuntimeError(f"existing production product photo conflicts with Owner-approved asset: {row['sku']}")
        else:
            asset = ROOT / "NKA-Product-Master-UltraJaya" / row["owner_reference_asset"]
            boundary = "----NKAProductionImportBoundary7MA4YWxkTrZu0gW"
            content = asset.read_bytes()
            parts = [f"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"{asset.name}\"\r\nContent-Type: image/png\r\n\r\n".encode(), content, f"\r\n--{boundary}--\r\n".encode()]
            call("POST", f"/api/v1/products/{product_id}/photos", token, b"".join(parts), f"multipart/form-data; boundary={boundary}")
            attached_count += 1
        _, current = call("GET", f"/api/v1/products/{product_id}", token)
        if not current.get("data", {}).get("isActive"):
            call("POST", f"/api/v1/products/{product_id}/activate", token)
            activated_count += 1
    print(json.dumps({"mode": "execute-production", "created": created_count, "photosAttached": attached_count, "activated": activated_count, "skuCount": len(rows), "stockOrTransactionsImported": 0}))


if __name__ == "__main__":
    main()
