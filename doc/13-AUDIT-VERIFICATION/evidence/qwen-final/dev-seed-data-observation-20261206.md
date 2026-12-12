# DEV seed data observation — 2026-12-06 (Asia/Jakarta)

## First reading, which was wrong

A `code LIKE 'TST%'` / `employee_code LIKE 'TST-%'` scan suggested five leftover test
fixtures. Checked against `created_at`, they are **seed rows created 2026-12-03**, the same
date as the baseline seed, not residue from a test run. Nothing here is a fixture-cleanup
failure and no rows should be deleted on that basis.

    branches:
      PST   Pusat              active   2026-12-03
      TST1  Niaga Kita Abadi   active   2026-12-03

    employees with employee_code LIKE 'TST-%'  (all active, all 2026-12-03, all with no user row):
      TST-ADM-01, TST-CEN-02, TST-OWN-01, TST-SLS-01, TST-WHS-01

## The real, narrower observation

One of those seed employees, `TST-ADM-01` named "Admin Cabang Uji", carries the **SALES**
role. `GET /api/v1/sales-manifests/sales-options` (added in this takeover) returns it to
WAREHOUSE as a manifest recipient, alongside `TST-SLS-01`.

So the picker is not polluted by test residue; it is reflecting seed data whose naming
("Admin Cabang Uji" = "test branch admin") reads like a fixture while being live seed content
that the manifest flow now depends on.

## Recommendation for the Owner, not acted on

Either rename those seed rows to what they actually are, or stop assigning SALES to the
non-Sales seed employees. This session changed no rows here: the naming is Owner seed data,
and deleting or re-purposing it is a data decision rather than an engineering one.

## Also worth noting

Those five seed employees have no `users` row, so `fullName` falls back to `employee_code`
when the user link is absent. The handler uses `COALESCE(u.full_name, e.employee_code)` so the
picker still renders; the underlying rows simply have no person attached.
