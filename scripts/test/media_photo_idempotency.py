#!/usr/bin/env python3
"""DEV-only check: re-uploading the same image to one product must not stack media.

Creates a temporary inactive product, posts identical PNG bytes twice, asserts the
second post is answered idempotently and that exactly one files row and one blob
exist for that product, then removes the fixture.

Requires a CENTRAL token at NKA_DEV_TOKEN_FILE and the DEV API reachable.
"""
import hashlib
import json
import os
import pathlib
import subprocess
import sys
import urllib.error
import urllib.request
import uuid

BASE = os.environ.get("NKA_DEV_API_BASE", "https://nkadms.kmsit.localhost").rstrip("/")
TOKEN_PATH = pathlib.Path(os.environ.get("NKA_DEV_TOKEN_FILE", "/tmp/nka-dev-central-token.txt"))
DB_CONTAINER = os.environ.get("NKA_DEV_DB_CONTAINER", "docker-postgres-1")
API_CONTAINER = os.environ.get("NKA_DEV_API_CONTAINER", "docker-api-1")

# Smallest valid PNG (1x1 transparent) so the fixture is reproducible without assets.
PNG_BYTES = bytes.fromhex(
    "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4"
    "890000000d4944415478da6360000002000154a2f8e60000000049454e44ae426082"
)


def call(method, path, token, data=None, content_type=None):
    headers = {"Authorization": f"Bearer {token}"}
    if data is not None:
        headers["Content-Type"] = content_type
    req = urllib.request.Request(BASE + path, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=30) as response:
            raw = response.read()
            return response.status, (json.loads(raw) if raw else {})
    except urllib.error.HTTPError as exc:
        return exc.code, json.loads(exc.read().decode("utf-8", "replace") or "{}")


def psql(sql):
    out = subprocess.run(
        ["docker", "exec", DB_CONTAINER, "psql", "-U", "nka", "-d", "nka_dms",
         "-At", "-c", sql], capture_output=True, text=True, check=True)
    return [l for l in out.stdout.splitlines() if l.strip()]


def multipart(payload, boundary):
    body = b"".join([
        f"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; "
        f"filename=\"fixture.png\"\r\nContent-Type: image/png\r\n\r\n".encode(),
        payload,
        f"\r\n--{boundary}--\r\n".encode(),
    ])
    return body, f"multipart/form-data; boundary={boundary}"


def main():
    token = TOKEN_PATH.read_text().strip()
    sku = f"TST-MEDIA-{uuid.uuid4().hex[:10].upper()}"
    digest = hashlib.sha256(PNG_BYTES).hexdigest()

    status, created = call("POST", "/api/v1/products", token, json.dumps({
        "sku": sku, "name": f"Fixture media dedupe {sku}",
        "pcsPerCarton": 24, "pricePcs": 4104, "priceCarton": 98500,
    }).encode(), "application/json")
    if status != 201:
        raise SystemExit(f"fixture product create failed: HTTP {status} {created}")
    product_id = created["data"]["id"]

    failures, checks = [], []

    def expect(name, condition, detail):
        checks.append({"check": name, "pass": bool(condition), "detail": detail})
        if not condition:
            failures.append(name)

    try:
        body, ctype = multipart(PNG_BYTES, "nkafixture")
        first_status, first = call("POST", f"/api/v1/products/{product_id}/photos", token, body, ctype)
        expect("first upload accepted", first_status == 201, first_status)

        body, ctype = multipart(PNG_BYTES, "nkafixture2")
        second_status, second = call("POST", f"/api/v1/products/{product_id}/photos", token, body, ctype)
        expect("second identical upload answered 200", second_status == 200, second_status)
        expect("second upload flagged deduplicated", bool(second.get("data", {}).get("deduplicated")),
               second.get("data"))
        expect("second upload reused the same file",
               second.get("data", {}).get("fileId") == first.get("data", {}).get("fileId"),
               {"first": first.get("data"), "second": second.get("data")})

        _, listing = call("GET", f"/api/v1/products/{product_id}/photos", token)
        photos = listing.get("data") or []
        expect("exactly one photo link", len(photos) == 1, len(photos))
        expect("photo exposes sha256", photos and photos[0].get("sha256") == digest,
               photos[0].get("sha256") if photos else None)

        link_rows = psql(f"SELECT count(*) FROM product_photos WHERE product_id='{product_id}';")
        expect("db has one link row", link_rows == ["1"], link_rows)
        file_rows = psql(f"SELECT count(*) FROM files WHERE sha256='{digest}';")
        expect("db has one files row for the digest", file_rows == ["1"], file_rows)
        blobs = psql(f"SELECT storage_path FROM files WHERE sha256='{digest}';")
        on_disk = subprocess.run(
            ["docker", "exec", API_CONTAINER, "sh", "-c", "ls /data/media"],
            capture_output=True, text=True).stdout.split()
        expect("one blob on disk", len(blobs) == 1 and blobs[0].rsplit("/", 1)[-1] in on_disk, blobs)

        # A different image on the same product is a genuine second photo, not a retry.
        other = PNG_BYTES + b"\x00"
        other_digest = hashlib.sha256(other).hexdigest()
        body, ctype = multipart(other, "nkafixture3")
        third_status, third = call("POST", f"/api/v1/products/{product_id}/photos", token, body, ctype)
        expect("different image still accepted as new photo", third_status == 201, third_status)
        expect("different image has its own digest",
               third.get("data", {}).get("fileId") != first.get("data", {}).get("fileId"),
               third.get("data"))
        if third_status == 201:
            psql(f"DELETE FROM product_photos WHERE product_id='{product_id}' "
                 f"AND file_id='{third['data']['fileId']}';")
            psql(f"DELETE FROM files WHERE id='{third['data']['fileId']}';")
            subprocess.run(["docker", "exec", API_CONTAINER, "rm", "-f",
                            f"/data/media/{third['data']['fileId']}"], capture_output=True)
            _ = other_digest
    finally:
        # Fixture teardown: photos first (frees the blob), then the product and its price rows.
        for fid in psql(f"SELECT file_id FROM product_photos WHERE product_id='{product_id}';"):
            subprocess.run(["docker", "exec", API_CONTAINER, "rm", "-f", f"/data/media/{fid}"],
                           capture_output=True)
        psql(f"DELETE FROM product_photos WHERE product_id='{product_id}';")
        psql(f"DELETE FROM files WHERE id NOT IN (SELECT file_id FROM product_photos) "
             f"AND sha256='{digest}';")
        psql(f"DELETE FROM product_prices WHERE product_id='{product_id}';")
        psql(f"DELETE FROM price_versions WHERE version_code='INIT-{sku}';")
        psql(f"DELETE FROM products WHERE id='{product_id}';")

    remaining = psql(f"SELECT count(*) FROM products WHERE sku='{sku}';")
    checks.append({"check": "fixture removed", "pass": remaining == ["0"], "detail": remaining})
    if remaining != ["0"]:
        failures.append("fixture removed")

    print(json.dumps({"sku": sku, "digest": digest, "checks": checks,
                      "failures": failures, "result": "PASS" if not failures else "FAIL"}, indent=2))
    return 0 if not failures else 1


if __name__ == "__main__":
    sys.exit(main())
