# CP-149 route-coverage correction — 2026-12-06 (Asia/Jakarta)

## What the register claimed

`EXECUTION-CHECKPOINT-STATUS.csv` CP-149 and `evidence/codex-final/openapi-route-coverage.json`
recorded: 175 source route-method pairs, 180 OpenAPI operations, **0 handler without
documentation**. That is what VG-031/FAV-T10 relied on.

## What was actually wrong

`scripts/check-openapi-route-coverage.py` built its mount table with:

    re.search(r'priv\.Mount\("([^"]+)",\s*(?:permissionMethods\()?s\.(\w+)\(', line)

The optional group only matches the literal name `permissionMethods(`. Two of the 41
`priv.Mount` calls use differently-named wrappers:

    priv.Mount("/sales-manifests", manifestPermissionMethods(s.manifestRoutes()))
    priv.Mount("/sync", syncPermissionMethods(s.syncRoutes()))

Neither matched, so `manifestRoutes` and `syncRoutes` were never added to the `mounts` map and
their routes were never collected as source routes. A route that is absent from the source set
cannot be reported missing. The checker returned 0 missing while silently excluding 11 real
operations — a false PASS in the verification gate itself.

Measured directly:

    total priv.Mount lines: 41
    caught by regex: 39
    NOT captured: /sales-manifests, /sync

## Re-measured after fixing the regex to `(?:\w*[Pp]ermissionMethods\()?`

    Source route-method pairs: 191
    OpenAPI route-method pairs: 180
    Missing route-method pairs: 11
      GET   /sales-manifests
      GET   /sales-manifests/sales-options
      GET   /sales-manifests/{id}
      PATCH /sales-manifests/{id}/items/{productId}
      POST  /sales-manifests
      POST  /sales-manifests/{id}/close
      POST  /sales-manifests/{id}/verify
      GET   /sync/status
      POST  /sync/retry
      POST  /sync/outbox/{outboxId}/resolve
      POST  /sync/devices/register

(`/sync/bootstrap`, `/sync/changes`, `/sync/push`, `/sync/conflicts` and
`/sync/conflicts/{id}/resolve` were already documented.)

## Remediation

All 11 operations were written into `contracts/openapi/nka-api-v1.yaml` with the request and
response shapes taken from the handlers rather than generic envelopes:

- `ManifestSummary`, `ManifestItem` (the 21 karton/PCS carry, addition, sold, remaining,
  return and difference fields), `ManifestDetail`, `SyncOutboxStatus`
- real status sets per handler: 400 BAD_REQUEST / BRANCH_REQUIRED, 403 FORBIDDEN /
  BRANCH_REQUIRED, 404 NOT_FOUND / MANIFEST_ITEM_NOT_FOUND, 409 MANIFEST_STATE,
  500 MANIFEST_READ_FAILED for a non-positive pcsPerCarton

Result:

    Source route-method pairs: 191
    OpenAPI route-method pairs: 191
    Missing route-method pairs: 0
    YAML parse: OK

## Caveat that remains open

The checker verifies route and method presence only — by its own docstring, "It does not
validate that request and response schemas are complete or semantically accurate." 191/191
therefore closes the coverage gap, not the schema-depth gap. Response schemas for the
operations written before this change are still partly generic. CP-149 stays PARTIAL.

## New endpoint documented here

`GET /api/v1/sales-manifests/sales-options` was added in this takeover to fix a dead-end in
the manifest create form (see `web-six-role-acceptance/report.json`: WAREHOUSE logging 403 on
`GET /api/v1/employees`). It is scoped to the actor branch and reuses the manifest read
permission instead of widening `user.read`.
