#!/usr/bin/env python3
"""Idempotently import the verified Ultra Jaya staging manifest into DEV only."""

import json
import os
import pathlib
import sys
import urllib.error
import urllib.request


ROOT = pathlib.Path(__file__).resolve().parents[1]
STAGING = ROOT / "doc/08-IMPLEMENTATION/master-data/NKA-PRODUCT-MASTER-001/ULTRAJAYA-MASTER-STAGING.json"
BASE = os.environ.get("NKA_DEV_API_BASE", "https://nkadms.kmsit.localhost").rstrip("/")
TOKEN_PATH = pathlib.Path(os.environ.get("NKA_DEV_TOKEN_FILE", "/tmp/nka-dev-central-token.txt"))


def call(method, path, token, data=None, content_type="application/json"):
    headers = {"Authorization": f"Bearer {token}"}
    body = None
    if data is not None:
        headers["Content-Type"] = content_type
        body = data
    req = urllib.request.Request(BASE + path, data=body, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=30) as response:
            raw = response.read()
            return response.status, json.loads(raw) if raw else {}
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", "replace")
        raise RuntimeError(f"{method} {path}: HTTP {exc.code}: {detail}") from exc


def post_json(path, token, payload):
    return call("POST", path, token, json.dumps(payload).encode())


def ensure_taxonomy(path, token, name):
    _, result = call("GET", path, token)
    rows = result.get("data") or []
    for row in rows:
        if row.get("name", "").casefold() == name.casefold():
            return row["id"]
    _, result = post_json(path, token, {"name": name})
    return result["data"]["id"]


def main():
    if len(sys.argv) < 2 or sys.argv[1] not in {"--dry-run", "--execute"}:
        raise SystemExit("usage: import_ultrajaya_dev.py --dry-run|--execute")
    execute = sys.argv[1] == "--execute"
    if execute and os.environ.get("NKA_DEV_IMPORT_CONFIRM") != "I_CONFIRM_DEV_ONLY":
        raise SystemExit("set NKA_DEV_IMPORT_CONFIRM=I_CONFIRM_DEV_ONLY to write DEV")
    token = TOKEN_PATH.read_text().strip()
    manifest = json.loads(STAGING.read_text())
    records = manifest["records"]
    if len(records) != 26 or len({r["sku"] for r in records}) != 26:
        raise SystemExit("staging must contain exactly 26 unique SKUs")
    for row in records:
        expected, rem = divmod(row["carton_price_idr"], row["pcs_per_carton"])
        if rem * 2 >= row["pcs_per_carton"]:
            expected += 1
        if row["pcs_price_idr"] != expected or row.get("barcode") is not None:
            raise SystemExit(f"price/barcode invariant failed: {row['sku']}")

    if not execute:
        print(json.dumps({"mode": "dry-run", "skuCount": len(records), "readyPhotos": sum(bool(r.get("photo_asset_path")) for r in records)}, indent=2))
        return

    _, me = call("GET", "/api/v1/auth/me", token)
    if me.get("data", {}).get("roleCode") != "CENTRAL":
        raise SystemExit("DEV token must belong to CENTRAL role")
    brand_id = ensure_taxonomy("/api/v1/products/brands", token, "Ultra Jaya")
    category_names = {
        "Susu Ultra UHT": "Susu UHT",
        "Ultra Mimi UHT": "Susu UHT Anak",
        "Teh Kotak UHT": "Teh UHT",
        "Sari Kacang Hijau": "Minuman Kacang Hijau",
        "Sari Asem Jawa": "Minuman Asam Jawa",
    }
    category_ids = {name: ensure_taxonomy("/api/v1/products/categories", token, name) for name in set(category_names.values())}
    _, listing = call("GET", "/api/v1/products", token)
    by_sku = {p["sku"]: p for p in listing.get("data") or []}
    created = attached = activated = deactivated = 0
    results = []
    for row in records:
        product = by_sku.get(row["sku"])
        if product:
            expected_name = f"{row['product']} {row['size']}" + (f" — {row['variant']}" if row.get("variant") else "")
            expected_fields = {
                "name": expected_name,
                "pcsPerCarton": row["pcs_per_carton"],
                "pricePcs": row["pcs_price_idr"],
                "priceCarton": row["carton_price_idr"],
                "barcode": None,
                "brand": "Ultra Jaya",
                "category": category_names[row["product"]],
            }
            mismatches = {key: (product.get(key), value) for key, value in expected_fields.items() if product.get(key) != value}
            if mismatches:
                raise RuntimeError(f"existing SKU conflicts with Owner staging ({row['sku']}): {mismatches}")
            pid = product["id"]
        else:
            variant = f" — {row['variant']}" if row.get("variant") else ""
            name = f"{row['product']} {row['size']}{variant}"
            category = category_names[row["product"]]
            payload = {
                "sku": row["sku"], "name": name, "brandId": brand_id,
                "categoryId": category_ids[category], "barcode": "",
                "pcsPerCarton": row["pcs_per_carton"],
                "pricePcs": row["pcs_price_idr"], "priceCarton": row["carton_price_idr"],
                "isActive": False,
            }
            _, result = post_json("/api/v1/products", token, payload)
            pid = result["data"]["id"]
            created += 1
        photos_status, photos = call("GET", f"/api/v1/products/{pid}/photos", token)
        if not photos.get("data") and row.get("photo_asset_path"):
            photo_path = ROOT / "doc/08-IMPLEMENTATION/master-data/NKA-PRODUCT-MASTER-001" / row["photo_asset_path"]
            boundary = "----NKADevImportBoundary7MA4YWxkTrZu0gW"
            content = photo_path.read_bytes()
            ext = photo_path.suffix.lower()
            mime = "image/png" if ext == ".png" else "image/jpeg"
            parts = [
                f"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"{photo_path.name}\"\r\nContent-Type: {mime}\r\n\r\n".encode(),
                content,
                f"\r\n--{boundary}--\r\n".encode(),
            ]
            call("POST", f"/api/v1/products/{pid}/photos", token, b"".join(parts), f"multipart/form-data; boundary={boundary}")
            attached += 1
            photos_status, photos = call("GET", f"/api/v1/products/{pid}/photos", token)
        has_photo = bool(photos.get("data"))
        _, product_data = call("GET", f"/api/v1/products/{pid}", token)
        current_active = bool(product_data.get("data", {}).get("isActive"))
        if has_photo and not current_active:
            call("POST", f"/api/v1/products/{pid}/activate", token)
            activated += 1
            current_active = True
        elif not has_photo and current_active:
            call("POST", f"/api/v1/products/{pid}/deactivate", token)
            deactivated += 1
            current_active = False
        results.append({"sku": row["sku"], "id": pid, "photoLinked": has_photo, "active": current_active})
    print(json.dumps({"mode": "execute-dev", "created": created, "photosAttached": attached, "activated": activated, "deactivated": deactivated, "products": results}, indent=2))


if __name__ == "__main__":
    main()
