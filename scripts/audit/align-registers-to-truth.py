#!/usr/bin/env python3
"""Align the gate and finding registers to the authoritative checkpoint register.

EXECUTION-CHECKPOINT-STATUS.csv is the source of truth for checkpoint status. Two kinds of
disagreement were found between it and the gate/finding registers, and they need opposite
treatments:

  * A wrong checkpoint mapping. A gate listed checkpoints that do not decide it, so the
    registers looked inconsistent even though no status was wrong. Fixed by editing the
    mapping, never the status.
  * A gate or finding that is stricter than its checkpoints because what remains is an
    Owner input (credentials, a production drill, an unlocked business rule). That is not
    a contradiction, but it only stops looking like one once the row says so. These rows
    get an `Owner-input blocker:` marker, which scripts/audit/reconcile-registers.py
    recognises as the explanation.

No status value is changed by this script.
"""
import csv
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
GATES = ROOT / "doc/09-TESTING-ACCEPTANCE/40-VERIFICATION-GATES.csv"
FAVS = ROOT / "doc/13-AUDIT-VERIFICATION/TECHNICAL-FINDING-REGISTER.md"

MARKER = "Owner-input blocker:"

# Mapping corrections, each with the reason recorded in the row so the change is auditable.
GATE_MAPPING = {
    "VG-002": ("CP 002",
               "CP-138 removed from this mapping: it is Visual Design Lock Verification and "
               "belongs to VG-035, which already lists it. VG-002 covers logo and mockup "
               "authenticity only, which is CP-002."),
}
GATE_EXTEND = {
    "VG-028": ("CP 105–112,132,145",
               "Mapping extended: the remaining gap is six-role and cross-platform acceptance "
               "of dashboards and reports, which is CP-132 and CP-145, not CP-105–112."),
}
FAV_MAPPING = {
    # The value replaces only the digits after the "CP " label the regex already captured.
    "FAV-T09": ("016–019,132–134,145",
                "the finding asks for negative tests of every action across six roles, which is "
                "executed by the IMP-011 functional-alignment and cross-platform acceptance "
                "checkpoints"),
}

OWNER_BLOCKERS = {
    "VG-029": "real FCM/APNs delivery needs Owner-provided push credentials; internal "
              "notification centre itself is verified through CP-113–116",
    "VG-037": "a production disaster-recovery drill is Owner-authorised work; DEV backup and "
              "isolated restore are verified through CP-154–156",
}
FAV_OWNER_BLOCKERS = {
    "FAV-T01": "no locked Bandung Raya coverage polygon or required coverage threshold exists "
               "in the decision sources; measuring coverage needs that Owner decision",
    "FAV-T07": "the overpaid / negative-delta reconciliation path is not fixed by any locked "
               "decision and must not be invented",
    "FAV-T08": "behaviour when transferring a customer with active orders is not fixed by any "
               "locked decision; the fail-closed guard is implemented and verified",
}


def main():
    gates = list(csv.DictReader(GATES.open(encoding="utf-8-sig")))
    fields = list(gates[0].keys())
    map_col = next(f for f in fields if "pemetaan" in f.lower())
    log = []

    for gate in gates:
        vg = gate["VG"]
        if vg in GATE_MAPPING or vg in GATE_EXTEND:
            new_map, reason = (GATE_MAPPING if vg in GATE_MAPPING else GATE_EXTEND)[vg]
            log.append(f"{vg}: mapping '{gate[map_col]}' -> '{new_map}' — {reason}")
            gate[map_col] = new_map
        if vg in OWNER_BLOCKERS:
            if MARKER not in gate["Evidence"]:
                gate["Evidence"] = (gate["Evidence"].rstrip() + " " + MARKER + " "
                                    + OWNER_BLOCKERS[vg])
                log.append(f"{vg}: owner-input blocker recorded")

    with GATES.open("w", newline="", encoding="utf-8-sig") as fh:
        writer = csv.DictWriter(fh, fieldnames=fields)
        writer.writeheader()
        writer.writerows(gates)

    text = FAVS.read_text()
    for fav, (new_map, reason) in FAV_MAPPING.items():
        pattern = re.compile(r"^(\| " + fav + r" \|.*?\| CP )([^|]+)(\|[^|]+\|)(.*?)(\|)\s*$", re.M)
        match = pattern.search(text)
        if not match:
            sys.exit(f"{fav}: mapping row not found — refusing to guess")
        old = match.group(2).strip()
        text = pattern.sub(lambda m: m.group(1) + new_map + " " + m.group(3)
                           + m.group(4).rstrip().rstrip(".")
                           + f". Mapping corrected: {reason}. " + m.group(5), text, count=1)
        log.append(f"{fav}: mapping '{old}' -> 'CP {new_map}'")

    for fav, reason in FAV_OWNER_BLOCKERS.items():
        pattern = re.compile(r"^(\| " + fav + r" \|.*?\| PARTIAL \|)(.*?)(\|)\s*$", re.M)
        match = pattern.search(text)
        if not match:
            sys.exit(f"{fav}: PARTIAL row not found — refusing to guess")
        if MARKER in match.group(2):
            continue
        text = pattern.sub(lambda m: m.group(1) + m.group(2).rstrip().rstrip(".")
                           + f". {MARKER} " + reason + ". " + m.group(3), text, count=1)
        log.append(f"{fav}: owner-input blocker recorded")

    FAVS.write_text(text)
    print("\n".join(log))


if __name__ == "__main__":
    main()
