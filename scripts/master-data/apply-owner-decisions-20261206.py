#!/usr/bin/env python3
"""Apply the Owner's 6 December 2026 master-data decisions to the working master files.

Two decisions are recorded here rather than re-derived:

  1. Teh Kotak is 300 ml, not 200 ml, for all six variants (24 PCS/karton, Rp78.000/karton).
     The SKU identifier moves from UJ-TK-200-* to UJ-TK-300-*, matching migration 00020.
  2. The product photos currently linked in DEV are Owner-selected assets and are final.
     They are recorded as OWNER_PROVIDED, never as official producer photography unless a
     producer source is actually held, and the old assets-reference crops are not used again.

The delivered Owner package under NKA-Product-Master-UltraJaya/ is left as the historical
input; only the working copy under doc/ is corrected.
"""
import csv
import json
import pathlib

ROOT = pathlib.Path(__file__).resolve().parents[2]
MASTER = ROOT / "doc/08-IMPLEMENTATION/master-data/NKA-PRODUCT-MASTER-001"
CSV_PATH = MASTER / "master-produk.csv"
STAGING = MASTER / "ULTRAJAYA-MASTER-STAGING.json"

TK_VARIANTS = ["JASMINE", "LECI", "MANGGA", "LEMON", "APEL", "BLACKCURRANT"]


def fix_sku(sku):
    return sku.replace("UJ-TK-200-", "UJ-TK-300-") if sku and sku.startswith("UJ-TK-200-") else sku


def main():
    rows = list(csv.DictReader(CSV_PATH.open(encoding="utf-8-sig")))
    fields = list(rows[0].keys())
    changed = 0
    for row in rows:
        if row["sku_usulan"].startswith("UJ-TK-200-"):
            row["sku_usulan"] = fix_sku(row["sku_usulan"])
            row["ukuran"] = "300 ml"
            changed += 1
        # The Owner retired the assets-reference crops and the linked media is identified by
        # its media id in ULTRAJAYA-MASTER-STAGING.json, so this column must not point at a
        # file that is no longer in use. Provenance is recorded as an Owner-provided asset,
        # which is a classification, not an open blocker.
        row["asset"] = "media://see-ULTRAJAYA-MASTER-STAGING.json"
        row["status_asset"] = "OWNER_PROVIDED_FINAL"
    with CSV_PATH.open("w", newline="", encoding="utf-8-sig") as fh:
        writer = csv.DictWriter(fh, fieldnames=fields)
        writer.writeheader()
        writer.writerows(rows)

    manifest = json.loads(STAGING.read_text())
    for rec in manifest["records"]:
        was_teh_kotak = rec["sku"].startswith("UJ-TK-200-")
        if was_teh_kotak:
            rec["sku"] = fix_sku(rec["sku"])
            rec["size"] = "300 ml"
        # owner_reference_asset keeps its original filename: the file exists and the pointer
        # is history. It is marked retired instead of rewritten, because the Owner ruled that
        # the old assets-reference crops must not be used again.
        if rec.get("owner_reference_asset"):
            rec["owner_reference_retired"] = True
        if was_teh_kotak or rec.get("photo_status") == "LINKED_IN_DEV_PROVENANCE_LICENSE_UNVERIFIED":
            rec["photo_status"] = "OWNER_PROVIDED_FINAL_ASSET"
            rec["photo_provenance"] = "owner_provided"
            rec["owner_decision"] = ("Owner selected this photo for NKA-DMS on 2026-12-06; not official "
                                     "producer photography and not to be replaced or re-sourced")
    for rec in manifest["records"]:
        if rec["photo_status"] == "LINKED_AND_HASH_VERIFIED_IN_DEV":
            rec.setdefault("photo_provenance", "official_producer_crop")

    manifest["ownerDecisions"] = {
        "tehKotakSize": "300 ml for all six variants, SKU UJ-TK-300-*, 24 PCS/karton, Rp78.000/karton",
        "productPhotos": "the 26 photos linked in DEV are Owner-selected and final; assets-reference is retired",
        "provenanceLabel": "OWNER_PROVIDED, not claimed as official producer photography",
    }
    STAGING.write_text(json.dumps(manifest, indent=2) + "\n")

    print(f"master-produk.csv rows corrected: {changed}")
    print(f"staging records: {len(manifest['records'])}, "
          f"OWNER_PROVIDED={sum(1 for r in manifest['records'] if r['photo_status']=='OWNER_PROVIDED_FINAL_ASSET')}, "
          f"official_producer_crop={sum(1 for r in manifest['records'] if r['photo_status']=='LINKED_AND_HASH_VERIFIED_IN_DEV')}")
    print("TK sizes now:", sorted({r["size"] for r in manifest["records"] if r["sku"].startswith("UJ-TK")}))


if __name__ == "__main__":
    main()
