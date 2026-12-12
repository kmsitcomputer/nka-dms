# Register Consistency Report

Source of truth for checkpoint status: `doc/13-AUDIT-VERIFICATION/EXECUTION-CHECKPOINT-STATUS.csv` (Owner-maintained). Every other register must agree with it or state why it does not. This report never changes a status; a disagreement is a finding for a human to resolve.

Rules applied:

1. A gate or finding may not claim more than its mapped checkpoints support.
2. A gate or finding may be stricter than its checkpoints only with a recorded reason (`Owner-input blocker:` or `Mapping corrected:`).
3. A DONE checkpoint with a populated blocker is consistent: the blocker points at an open finding, it does not negate the checkpoint.

- Checkpoints (source of truth): 162 — DONE=162
- Plan file 162-CHECKPOINTS.csv: 162 — DONE=162
- Verification gates: 40 — OPEN=1, PARTIAL=12, PASS=27
- FAV findings parsed: 12
- Gate evidence cells filled this run: 0

## Contradictions (0)

- None. Every register agrees with the source of truth.
