#!/usr/bin/env python3
"""Backfill files.sha256 from the media volume and drop duplicate catalog photos.

Migration 00019 added files.sha256 but cannot compute it: the bytes live on the media
volume, not in the database. This tool hashes each blob through the running API
container, writes the hash back, then removes product_photos links that duplicate a
byte-identical image already attached to the same product.

Dry-run by default. --execute writes.
"""
import argparse
import json
import re
import subprocess
import sys

API_CONTAINER = "docker-api-1"
DB_CONTAINER = "docker-postgres-1"
DB_USER = "nka"
DB_NAME = "nka_dms"
HEX64 = re.compile(r"^[0-9a-f]{64}$")


def psql(sql):
    out = subprocess.run(
        ["docker", "exec", DB_CONTAINER, "psql", "-U", DB_USER, "-d", DB_NAME,
         "-At", "-F", "|", "-c", sql],
        capture_output=True, text=True, check=True)
    return [line for line in out.stdout.splitlines() if line.strip()]


def psql_exec(sql):
    subprocess.run(
        ["docker", "exec", DB_CONTAINER, "psql", "-U", DB_USER, "-d", DB_NAME,
         "-v", "ON_ERROR_STOP=1", "-c", sql],
        check=True, capture_output=True, text=True)


def sha256_of(storage_path):
    out = subprocess.run(
        ["docker", "exec", API_CONTAINER, "sha256sum", storage_path],
        capture_output=True, text=True)
    if out.returncode != 0:
        return None
    fields = out.stdout.split()
    if not fields or not HEX64.match(fields[0]):
        return None
    return fields[0]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--execute", action="store_true", help="write changes")
    args = ap.parse_args()

    rows = []
    for line in psql("SELECT id, storage_path, COALESCE(sha256,'') FROM files ORDER BY created_at, id;"):
        fid, path, existing = line.split("|", 2)
        rows.append({"id": fid, "path": path, "sha256": existing})

    missing_file_on_disk = []
    hashed = 0
    for row in rows:
        if row["sha256"]:
            hashed += 1
            continue
        digest = sha256_of(row["path"])
        if digest is None:
            missing_file_on_disk.append(row)
            continue
        row["sha256"] = digest
        hashed += 1
        if args.execute:
            psql_exec(f"UPDATE files SET sha256='{digest}' WHERE id='{row['id']}' AND sha256 IS NULL;")

    by_id = {r["id"]: r for r in rows}

    # Group in memory rather than by querying files.sha256: on a first dry-run the
    # column is still empty, so a DB-side filter would report no duplicates at all.
    links = []
    for line in psql("""
        SELECT pp.id, pp.product_id, pp.file_id, pp.sort_order
        FROM product_photos pp ORDER BY pp.product_id, pp.sort_order, pp.id;"""):
        pid, product, fid, order = line.split("|", 3)
        links.append({"photoId": pid, "productId": product, "fileId": fid, "order": int(order)})

    groups = {}
    for link in links:
        digest = by_id.get(link["fileId"], {}).get("sha256")
        if digest:
            groups.setdefault((link["productId"], digest), []).append(link)

    dup_groups = []
    for (product, digest), members in sorted(groups.items()):
        if len(members) < 2:
            continue
        members.sort(key=lambda m: (m["order"], m["photoId"]))
        keep, dropped = members[0], members[1:]
        dup_groups.append({
            "productId": product, "sha256": digest,
            "keepPhotoId": keep["photoId"], "keepFileId": keep["fileId"],
            "dropPhotoIds": [m["photoId"] for m in dropped],
            "dropFileIds": [m["fileId"] for m in dropped],
            "dropStoragePaths": [by_id.get(m["fileId"], {}).get("path") for m in dropped],
        })

    if args.execute:
        for g in dup_groups:
            if not g["dropPhotoIds"]:
                continue
            photos = ",".join(f"'{p}'" for p in g["dropPhotoIds"])
            files = ",".join(f"'{f}'" for f in g["dropFileIds"])
            psql_exec(f"DELETE FROM product_photos WHERE id IN ({photos});")
            psql_exec(f"DELETE FROM files WHERE id IN ({files});")
            for path in g["dropStoragePaths"]:
                if path:
                    subprocess.run(["docker", "exec", API_CONTAINER, "rm", "-f", path],
                                   capture_output=True)

    known = set(r["id"] for r in rows)
    on_disk = [l.strip() for l in subprocess.run(
        ["docker", "exec", API_CONTAINER, "sh", "-c", "ls /data/media"],
        capture_output=True, text=True, check=True).stdout.splitlines() if l.strip()]
    orphan_blobs = sorted(set(on_disk) - known)

    print(json.dumps({
        "mode": "execute" if args.execute else "dry-run",
        "filesRows": len(rows),
        "hashedAfterRun": sum(1 for r in rows if r["sha256"]),
        "blobsMissingOnDisk": [r["id"] for r in missing_file_on_disk],
        "duplicatePhotoGroups": dup_groups,
        "orphanBlobsOnDisk": orphan_blobs,
    }, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
