#!/usr/bin/env python3
"""Cross-join the checkpoint, plan, gate and finding registers and report contradictions.

Precedence, as set by the Owner: doc/13-AUDIT-VERIFICATION/EXECUTION-CHECKPOINT-STATUS.csv
is the single source of truth for checkpoint status. Every other register must agree with
it or state why it does not. Three rules follow from that, and they are deliberately not
symmetric:

  1. A gate or finding may never claim MORE than its mapped checkpoints support. A PASS
     whose mapped checkpoint is not DONE is a hard contradiction and must be fixed.
  2. A gate or finding may claim LESS than its checkpoints support, but only when the row
     says why. A stricter status with no recorded reason is a contradiction, because the
     reader cannot tell whether the status is stale or the mapping is wrong. The accepted
     reasons are an `Owner-input blocker:` marker or a `Mapping corrected:` note.
  3. A checkpoint marked DONE with a populated `blocker` is not self-contradictory: the
     blocker points at an open finding, it does not negate the checkpoint's own scope. It
     becomes a contradiction only when the finding it names is itself PASS.

The plan file's Status column is derived from the truth register by
scripts/audit/sync-plan-status-from-truth.py; any drift there is reported.

This tool never changes a status. Usage:
  reconcile-registers.py                    # report
  reconcile-registers.py --fill-evidence    # also fill gate evidence cells that are empty
"""
import csv
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
TRUTH = ROOT / "doc/13-AUDIT-VERIFICATION/EXECUTION-CHECKPOINT-STATUS.csv"
PLAN = ROOT / "doc/08-IMPLEMENTATION/162-CHECKPOINTS.csv"
VG_FILE = ROOT / "doc/09-TESTING-ACCEPTANCE/40-VERIFICATION-GATES.csv"
FAV_FILE = ROOT / "doc/13-AUDIT-VERIFICATION/TECHNICAL-FINDING-REGISTER.md"
REPORT = ROOT / "doc/13-AUDIT-VERIFICATION/REGISTER-CONSISTENCY-REPORT.md"

EMPTY_MARKERS = {"", "belum ada bukti", "n/a", "-"}
REASON_MARKERS = ("Owner-input blocker:", "Mapping corrected:")
RANGE_RE = re.compile(r"CP\s*(\d+)\s*[\u2013\u2014-]\s*(\d+)")
FAV_ROW_RE = re.compile(r"^\|\s*(FAV-T\d+)\s*\|(.*)$")
FAV_CP_RE = re.compile(r"\bCP\s+([\d,\u2013\u2014\s\-]+?)(?=\s*\|)")


def cp_ids(mapping):
    """Expand 'CP 016–019,132–134,145' into checkpoint ids.

    Only the first group carries the literal 'CP' label, so the remainder is parsed as bare
    numbers and ranges after the ranges have been removed.
    """
    ids = set()
    for lo, hi in RANGE_RE.findall(mapping or ""):
        ids.update(f"CP-{int(n):03d}" for n in range(int(lo), int(hi) + 1))
    remainder = re.sub(RANGE_RE, "", mapping or "").replace("CP", "")
    for num in re.findall(r"\d+", remainder):
        ids.add(f"CP-{int(num):03d}")
    return sorted(ids)


def split_mapping(mapping):
    return cp_ids(mapping)


def main():
    fill = "--fill-evidence" in sys.argv
    checkpoints = {r["checkpoint_id"]: r for r in csv.DictReader(TRUTH.open(encoding="utf-8-sig"))}
    gates = list(csv.DictReader(VG_FILE.open(encoding="utf-8-sig")))
    gate_fields = list(gates[0].keys())
    map_col = next(f for f in gate_fields if "pemetaan" in f.lower())
    status_col = next(f for f in gate_fields if f.strip().lower() == "status")
    evidence_col = next(f for f in gate_fields if f.strip().lower() == "evidence")

    contradictions = []

    # Rule: the plan file's Status column must equal the truth register.
    plan = list(csv.DictReader(PLAN.open(encoding="utf-8-sig")))
    plan_cp = next(f for f in plan[0] if f.strip() == "CP")
    plan_status = next(f for f in plan[0] if f.strip() == "Status")
    for row in plan:
        cid = row[plan_cp].strip()
        if cid in checkpoints and row[plan_status] != checkpoints[cid]["status"]:
            contradictions.append(
                f"{cid}: plan file says {row[plan_status]} but the source of truth says "
                f"{checkpoints[cid]['status']} — run scripts/audit/sync-plan-status-from-truth.py")

    def reason_present(text):
        return any(marker in (text or "") for marker in REASON_MARKERS)

    for gate in gates:
        vg, status = gate["VG"], gate[status_col]
        ids = split_mapping(gate[map_col])
        missing = [c for c in ids if c not in checkpoints]
        if missing:
            contradictions.append(f"{vg}: mapped checkpoint not in register: {', '.join(missing)}")
        statuses = {c: checkpoints[c]["status"] for c in ids if c in checkpoints}
        not_done = sorted(c for c, s in statuses.items() if s != "DONE")

        if status == "PASS" and not_done:
            contradictions.append(f"{vg} is PASS but mapped checkpoints are not DONE: {', '.join(not_done)}")
        elif status != "PASS" and statuses and not not_done and not reason_present(gate[evidence_col]):
            contradictions.append(
                f"{vg} is {status} while every mapped checkpoint is DONE and no reason is recorded "
                "— re-test the gate, extend its mapping, or state the Owner-input blocker")

        evidence = (gate[evidence_col] or "").strip()
        if evidence.lower() in EMPTY_MARKERS and vg != "VG-040":
            if statuses:
                derived = ("Derived from checkpoints " + ", ".join(ids) +
                           "; see their evidence rows in EXECUTION-CHECKPOINT-STATUS.csv. "
                           "Not independently re-tested at gate level.")
                if fill:
                    gate[evidence_col] = derived
                contradictions.append(
                    f"{vg} is {status} with no gate-level evidence file "
                    "(checkpoint rows are a pointer, not a gate test)")

    fav_rows = []
    for line in FAV_FILE.read_text().splitlines():
        match = FAV_ROW_RE.match(line)
        if not match:
            continue
        cells = match.group(2).split("|")
        if len(cells) < 4:
            continue
        cp_match = FAV_CP_RE.search(line)
        fav_rows.append({"fav": match.group(1),
                         "cp": cp_match.group(1) if cp_match else "",
                         "status": cells[3].strip(),
                         "detail": " ".join(cells[4:])})

    for fav in fav_rows:
        ids = split_mapping("CP " + fav["cp"])
        statuses = {c: checkpoints[c]["status"] for c in ids if c in checkpoints}
        not_done = sorted(c for c, s in statuses.items() if s != "DONE")
        if fav["status"].startswith("PASS") and not_done:
            contradictions.append(
                f"{fav['fav']} is PASS but mapped checkpoints are not DONE: {', '.join(not_done)}")
        elif not fav["status"].startswith("PASS") and statuses and not not_done \
                and not reason_present(fav["detail"]):
            contradictions.append(
                f"{fav['fav']} is {fav['status']} while every mapped checkpoint is DONE and no "
                "reason is recorded — extend its mapping or state the Owner-input blocker")

    # A DONE checkpoint whose blocker names a finding that is itself closed.
    fav_status = {f["fav"]: f["status"] for f in fav_rows}
    for cid, row in checkpoints.items():
        blocker = row.get("blocker", "")
        if row["status"] != "DONE" or not blocker.strip():
            continue
        for fav in set(re.findall(r"FAV-T\d+", blocker)):
            if fav_status.get(fav, "").startswith("PASS"):
                contradictions.append(
                    f"{cid} is DONE but still blocked on {fav}, which the finding register marks PASS")

    if fill:
        with VG_FILE.open("w", newline="", encoding="utf-8-sig") as fh:
            writer = csv.DictWriter(fh, fieldnames=gate_fields)
            writer.writeheader()
            writer.writerows(gates)

    def counts(rows, key):
        out = {}
        for row in rows:
            out[row[key]] = out.get(row[key], 0) + 1
        return out

    cp_counts = counts(list(checkpoints.values()), "status")
    vg_counts = counts(gates, status_col)
    plan_counts = counts(plan, plan_status)

    lines = [
        "# Register Consistency Report",
        "",
        "Source of truth for checkpoint status: "
        "`doc/13-AUDIT-VERIFICATION/EXECUTION-CHECKPOINT-STATUS.csv` (Owner-maintained). "
        "Every other register must agree with it or state why it does not. This report never "
        "changes a status; a disagreement is a finding for a human to resolve.",
        "",
        "Rules applied:",
        "",
        "1. A gate or finding may not claim more than its mapped checkpoints support.",
        "2. A gate or finding may be stricter than its checkpoints only with a recorded reason "
        "(`Owner-input blocker:` or `Mapping corrected:`).",
        "3. A DONE checkpoint with a populated blocker is consistent: the blocker points at an "
        "open finding, it does not negate the checkpoint.",
        "",
        f"- Checkpoints (source of truth): {len(checkpoints)} — "
        + ", ".join(f"{k}={v}" for k, v in sorted(cp_counts.items())),
        f"- Plan file 162-CHECKPOINTS.csv: {len(plan)} — "
        + ", ".join(f"{k}={v}" for k, v in sorted(plan_counts.items())),
        f"- Verification gates: {len(gates)} — "
        + ", ".join(f"{k}={v}" for k, v in sorted(vg_counts.items())),
        f"- FAV findings parsed: {len(fav_rows)}",
        f"- Gate evidence cells filled this run: {len([1 for g in gates if fill]) if fill else 0}",
        "",
        f"## Contradictions ({len(contradictions)})",
        "",
    ]
    lines += [f"- {c}" for c in contradictions] or ["- None. Every register agrees with the source of truth."]
    REPORT.write_text("\n".join(lines) + "\n")
    print(f"contradictions={len(contradictions)} report={REPORT.relative_to(ROOT)}")
    for c in contradictions:
        print(" -", c)
    return 1 if contradictions else 0


if __name__ == "__main__":
    sys.exit(main())
