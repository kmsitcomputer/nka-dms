# Documentation and registry consistency audit — 2026-12-11

This audit applies the Owner's technical DoD amendment. It distinguishes technical completion from Owner functional/visual acceptance and preserves historical reports as historical evidence.

## Updated/current documents

- `doc/01-BUSINESS/NKA-LOCKED-DECISION-REGISTER.md` — Owner DoD amendment recorded.
- `doc/08-IMPLEMENTATION/NKA-IMP-001.md` — previous “no coding authorization” statement superseded; current CP status summary synchronized from the execution register.
- `doc/08-IMPLEMENTATION/162-CHECKPOINTS.csv` — statuses synchronized one-to-one with the execution checkpoint register.
- `doc/09-TESTING-ACCEPTANCE/NKA-UAT-001.md` and `doc/13-AUDIT-VERIFICATION/NKA-ACCEPTANCE-PROCEDURE-001.md` — Owner-only test procedures; test results are not inferred from technical checks.
- `doc/13-AUDIT-VERIFICATION/NKA-TECHNICAL-COMPLETION-001.md` and `NKA-TECHNICAL-COMPLETION-001-REPORT.md` — current DoD and current implementation status.
- `doc/13-AUDIT-VERIFICATION/EXECUTION-CHECKPOINT-STATUS.csv` — authoritative 162-row status register; 151 DONE, 11 PARTIAL at this audit revision.
- `doc/13-AUDIT-VERIFICATION/OWNER-ACCEPTANCE-CHECKLIST-001.csv` — separate blank Owner result fields retained.
- `doc/13-AUDIT-VERIFICATION/FUNCTIONAL-UI-ACTION-MAP.md`, `ACTION-LEVEL-PERMISSION-REGISTRY.md`, and `UI-MENU-SOURCE-MAP.csv` — current mapping artifacts; exhaustive CP-161 action-to-API/permission/source mapping is still incomplete and is explicitly PARTIAL.
- Seven role manuals are present under `docs/user-manuals/`: `ROLE-PUSAT.md`, `ROLE-OWNER-CABANG.md`, `ROLE-ADMIN.md`, `ROLE-GUDANG.md`, `ROLE-SALES.md`, `ROLE-SALES-RETAIL.md`, and `ROLE-MITRA.md`.
- Technical references remain at `doc/04-DATABASE/`, `doc/05-API/`, `doc/06-UIUX/`, `doc/10-SECURITY/`, and `doc/11-DEPLOYMENT/`.

## Registry reconciliation

- 162 checkpoints occur exactly once in each CSV registry.
- The status column in `doc/08-IMPLEMENTATION/162-CHECKPOINTS.csv` is synchronized to `EXECUTION-CHECKPOINT-STATUS.csv`.
- Current partials: CP-132, CP-133, CP-134, CP-135, CP-137, CP-138, CP-144, CP-145, CP-149, CP-161, CP-162.
- CP-159 is DONE for the current-documentation and registry reconciliation scope. Archived takeover/audit artifacts retain their original dates and statements; they are not rewritten as if the later DoD existed at the time.
- Verification Gate and FAV states have not been changed by this audit.

## Known documentation gap

CP-161 remains PARTIAL: the menu inventory resolves 191 menu entries to source, but the action map is grouped and does not yet enumerate every role × platform × page × action × API × permission × source relation. This gap is technical traceability; no runtime test is required to identify it.

## Integrity

`doc/MANIFEST.json` and `doc/SHA256SUMS.txt` are generated from the documentation tree by `scripts/audit/sync-doc-manifest.py` after this audit file and the final edits are saved.

## Mobile naming amendment — 2026-12-11

The Owner's official mobile application display-name decision is recorded in section 13 of the Locked Decision Register. Expo and both root/mobile native project paths use `Niaga Kita`; native Android/iOS Debug build results and artifact identifiers are recorded in `mobile-app-name-20261211.json`. No new IMP or CP was added. Remote Play Console and App Store Connect listing metadata could not be changed from this repository; only the app configuration and bundle-facing display metadata were updated.
