#!/usr/bin/env python3
"""Derive doc/08-IMPLEMENTATION/162-CHECKPOINTS.csv Status from the authoritative register.

EXECUTION-CHECKPOINT-STATUS.csv is the single source of truth for checkpoint status.
The plan file used to carry its own hand-typed Status column, and it drifted until every
one of its 162 rows disagreed with the truth register. This rewrites that column by
lookup so the two can never diverge again, and leaves the plan's own scope columns
(CP, IMP, Pekerjaan) untouched.
"""
import csv
import pathlib

ROOT = pathlib.Path(__file__).resolve().parents[2]
TRUTH = ROOT / "doc/13-AUDIT-VERIFICATION/EXECUTION-CHECKPOINT-STATUS.csv"
PLAN = ROOT / "doc/08-IMPLEMENTATION/162-CHECKPOINTS.csv"


def main():
    truth = {r["checkpoint_id"]: r["status"] for r in csv.DictReader(TRUTH.open(encoding="utf-8-sig"))}
    plan = list(csv.DictReader(PLAN.open(encoding="utf-8-sig")))
    fields = list(plan[0].keys())
    cp_field = next(f for f in fields if f.strip() == "CP")
    status_field = next(f for f in fields if f.strip() == "Status")

    changed, unknown = 0, []
    for row in plan:
        cid = row[cp_field].strip()
        if cid not in truth:
            unknown.append(cid)
            continue
        if row[status_field] != truth[cid]:
            row[status_field] = truth[cid]
            changed += 1

    missing = sorted(set(truth) - {r[cp_field].strip() for r in plan})

    with PLAN.open("w", newline="", encoding="utf-8-sig") as fh:
        writer = csv.DictWriter(fh, fieldnames=fields)
        writer.writeheader()
        writer.writerows(plan)

    print(f"plan rows={len(plan)} status cells rewritten={changed} "
          f"unknown_in_truth={unknown} truth_rows_not_in_plan={missing}")


if __name__ == "__main__":
    main()
