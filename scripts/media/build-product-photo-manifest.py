#!/usr/bin/env python3
"""Derive one canonical photo record per Ultra Jaya SKU from DEV, not by hand.

Inputs: the products/product_photos/files rows in DEV, the media blobs on the API
volume, ULTRAJAYA-MASTER-STAGING.json provenance fields, and the recorded results of
manual visual inspection of every packshot.

Products can have more than one valid product photo. This manifest intentionally
selects the same first image exposed by the catalog API, so the artifact remains
one row per SKU and does not drop the other valid media links from DEV.

Outputs: NKA-PRODUCT-PHOTO-MANIFEST.csv and .json next to the staging manifest.
"""
import base64
import csv
import json
import pathlib
import subprocess
import sys
from io import BytesIO

from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parents[2]
MASTER = ROOT / "doc/08-IMPLEMENTATION/master-data/NKA-PRODUCT-MASTER-001"
STAGING = MASTER / "ULTRAJAYA-MASTER-STAGING.json"
OUT_CSV = MASTER / "NKA-PRODUCT-PHOTO-MANIFEST.csv"
OUT_JSON = MASTER / "NKA-PRODUCT-PHOTO-MANIFEST.json"

DB_CONTAINER = "docker-postgres-1"
API_CONTAINER = "docker-api-1"

# Manual visual inspection of every packshot rendered from the DEV media volume,
# 2026-12-06. `seen` is what the carton actually prints; `verdict` is whether it
# matches the SKU's brand/product/variant/size.
INSPECTION = {
    "UJ-UM-1000-FULL-CREAM": ("ULTRA MILK FULL CREAM MADE FROM FRESH MILK, 1000 mL, 50th-anniversary badge", "MATCH"),
    "UJ-UM-1000-COKLAT": ("ULTRA MILK Rasa Cokelat, 1 Liter", "MATCH"),
    "UJ-UM-250-FULL-CREAM": ("ULTRA MILK FULL CREAM MADE FROM FRESH MILK, 250 mL", "MATCH"),
    "UJ-UM-250-COKLAT": ("ULTRA MILK Rasa Cokelat, 250 ml", "MATCH"),
    "UJ-UM-250-STROBERI": ("ULTRA MILK Rasa Stroberi, 250 ml", "MATCH"),
    "UJ-UM-200-FULL-CREAM": ("ULTRA MILK Full Cream, 200 ml", "MATCH"),
    "UJ-UM-200-COKLAT": ("ULTRA MILK Rasa Cokelat, 200 ml", "MATCH"),
    "UJ-UM-200-STROBERI": ("ULTRA MILK Rasa Stroberi, 200 ml", "MATCH"),
    "UJ-UM-200-CARAMEL": ("ULTRA MILK Rasa Caramel, 200 ml", "MATCH"),
    "UJ-UM-200-TARO": ("ULTRA MILK Rasa Taro, 200 ml", "MATCH"),
    "UJ-UM-200-BLUEBERRY": ("ULTRA MILK Rasa Blueberry Blast, 200 ml", "MATCH"),
    "UJ-UM-200-BUTTERSCOTCH": ("ULTRA MILK Rasa Butterscotch Groove, 200 ml", "MATCH"),
    "UJ-UM-125-FULL-CREAM": ("ULTRA MILK FULL CREAM MADE FROM FRESH MILK, 125 mL", "MATCH"),
    "UJ-UM-125-COKLAT": ("ULTRA MILK Rasa Coklat, 125 ml", "MATCH"),
    "UJ-UM-125-STROBERI": ("ULTRA MILK Rasa Stroberi, 125 ml", "MATCH"),
    "UJ-MIMI-125-FULL-CREAM": ("ULTRA mimi KIDS MADE FROM FRESH MILK FULL CREAM, 125 ml", "MATCH"),
    "UJ-MIMI-125-COKLAT": ("ULTRA mimi KIDS MADE FROM FRESH MILK RASA COKELAT, 125 ml", "MATCH"),
    "UJ-MIMI-125-STROBERI": ("ULTRA mimi KIDS MADE FROM FRESH MILK RASA STROBERI, 125 ml", "MATCH"),
    "UJ-TK-300-JASMINE": ("teh kotak Teh Melati, Isi Bersih 300 ml (10.14 fl.oz)", "MATCH"),
    "UJ-TK-300-LECI": ("teh kotak Rasa Leci, 300 ml", "MATCH"),
    "UJ-TK-300-MANGGA": ("teh kotak Rasa Mangga, 300 ml", "MATCH"),
    "UJ-TK-300-LEMON": ("teh kotak Rasa Lemon, 300 ml", "MATCH"),
    "UJ-TK-300-APEL": ("teh kotak Rasa Apel, 300 ml", "MATCH"),
    "UJ-TK-300-BLACKCURRANT": ("teh kotak Rasa Blackcurrant, 300 ml", "MATCH"),
    "UJ-SKH-250": ("Ultra Sari Kacang Ijo MINUMAN SARI KACANG HIJAU, 250 ml", "MATCH"),
    "UJ-SAJ-250": ("Ultra Sari Asem Asli Minuman Sari Buah Asam Tamarind Juice, 250 ml", "MATCH"),
}

NAME_NOTES = {
    "UJ-SAJ-250": "packaging reads Ultra Sari Asem Asli, DEV product name reads Sari Asem Jawa",
    "UJ-TK-300-JASMINE": "packaging reads Teh Melati, the Indonesian name for Jasmine",
}

# Provenance classes the Owner settled on 2026-12-06. Owner-provided photos are final and
# are not an implementation blocker; they are simply not claimed as producer photography.
PROVENANCE_BY_STATUS = {
    "LINKED_AND_HASH_VERIFIED_IN_DEV": "OFFICIAL_PRODUCER_CROP_HASH_VERIFIED",
    "OWNER_PROVIDED_FINAL_ASSET": "OWNER_PROVIDED_FINAL_ASSET",
}


def psql(sql):
    out = subprocess.run(
        ["docker", "exec", DB_CONTAINER, "psql", "-U", "nka", "-d", "nka_dms",
         "-At", "-F", "|", "-c", sql],
        capture_output=True, text=True, check=True)
    return [l for l in out.stdout.splitlines() if l.strip()]


def image_dims(file_id):
    proc = subprocess.run(["docker", "exec", API_CONTAINER, "sh", "-c",
                           f"base64 /data/media/{file_id}"],
                          capture_output=True, text=True)
    if proc.returncode != 0:
        return None, None, "BLOB_MISSING"
    try:
        im = Image.open(BytesIO(base64.b64decode(proc.stdout)))
        return im.width, im.height, im.format
    except Exception as exc:  # noqa: BLE001 - record the failure instead of crashing
        return None, None, f"UNREADABLE:{type(exc).__name__}"


def main():
    staging = {r["sku"]: r for r in json.loads(STAGING.read_text())["records"]}
    rows = psql("""
        SELECT p.sku, p.name, pp.file_id, f.mime_type, f.size_bytes,
               COALESCE(f.sha256,''), pp.sort_order
        FROM products p
        LEFT JOIN LATERAL (
            -- Catalog products may have multiple photos. The manifest has one row
            -- per SKU, so record the canonical first photo shown by listProducts;
            -- keep a stable tie-breaker when older rows share sort_order.
            SELECT product_photo.file_id, product_photo.sort_order
            FROM product_photos product_photo
            WHERE product_photo.product_id = p.id
            ORDER BY product_photo.sort_order, product_photo.file_id
            LIMIT 1
        ) pp ON true
        LEFT JOIN files f ON f.id = pp.file_id
        ORDER BY p.sku;""")

    records, problems = [], []
    for line in rows:
        parts = (line.split("|", 6) + [""] * 7)[:7]
        sku, name, file_id, mime, size, sha = parts[0], parts[1], parts[2], parts[3], parts[4], parts[5]
        st = staging.get(sku, {})
        seen, verdict = INSPECTION.get(sku, ("NOT_INSPECTED", "MISSING"))
        width, height, fmt = (None, None, "NO_FILE")
        if file_id:
            width, height, fmt = image_dims(file_id)
        provenance = PROVENANCE_BY_STATUS.get(
            st.get("photo_status"), "OWNER_PROVIDED_FINAL_ASSET" if file_id else "NO_MEDIA")
        records.append({
            "sku_id": sku,
            "product_name": name,
            "variant": st.get("variant", ""),
            "size": st.get("size", ""),
            # photo_asset_path is the file the linked media actually came from. It is
            # empty for the 22 packshots whose origin was never recorded; the Owner's
            # assets-reference crop is a low-resolution listing cut-out, kept in its own
            # column so it is never mistaken for the source of the linked media.
            "source_file": st.get("photo_asset_path") or "",
            "owner_reference_asset": st.get("owner_reference_asset") or "",
            "owner_reference_retired": bool(st.get("owner_reference_retired")),
            "owner_reference_sha256": st.get("owner_reference_sha256") or "",
            "source_url": st.get("official_photo_url") or "",
            "media_id": file_id or "",
            "sha256": sha,
            "mime_type": mime or "",
            "bytes": size or "",
            "pixels": f"{width}x{height}" if width else "",
            "image_format": fmt or "",
            "provenance": provenance,
            "visual_inspection": seen,
            "visual_verdict": verdict,
            "usage_status": "IN_USE" if file_id and verdict == "MATCH" else "REVIEW",
            "notes": NAME_NOTES.get(sku, ""),
        })
        if not file_id:
            problems.append(f"{sku}: no media linked")
        elif verdict != "MATCH":
            problems.append(f"{sku}: visual verdict {verdict}")
        elif not sha:
            problems.append(f"{sku}: media has no sha256")

    if len(records) != 26:
        problems.append(f"expected 26 SKUs, got {len(records)}")

    fields = list(records[0].keys())
    with OUT_CSV.open("w", newline="") as fh:
        writer = csv.DictWriter(fh, fieldnames=fields)
        writer.writeheader()
        writer.writerows(records)
    OUT_JSON.write_text(json.dumps({
        "schema": "NKA-PRODUCT-PHOTO-MANIFEST/v1",
        "generatedBy": "scripts/media/build-product-photo-manifest.py",
        "skuCount": len(records),
        "matchCount": sum(1 for r in records if r["visual_verdict"] == "MATCH"),
        "hashVerifiedCount": sum(1 for r in records
                                  if r["provenance"] == "OFFICIAL_PRODUCER_CROP_HASH_VERIFIED"),
        "ownerProvidedCount": sum(1 for r in records
                                   if r["provenance"] == "OWNER_PROVIDED_FINAL_ASSET"),
        "problems": problems,
        "records": records,
    }, indent=2) + "\n")
    print(json.dumps({
        "csv": str(OUT_CSV.relative_to(ROOT)),
        "json": str(OUT_JSON.relative_to(ROOT)),
        "skuCount": len(records),
        "matchCount": sum(1 for r in records if r["visual_verdict"] == "MATCH"),
        "problems": problems,
    }, indent=2))
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
