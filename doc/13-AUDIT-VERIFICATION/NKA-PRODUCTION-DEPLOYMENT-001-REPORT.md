# NKA Production Deployment 001 — execution report

**Execution ID:** NKA-PRODUCTION-DEPLOYMENT-001
**Production domain:** `https://niagakitaabadi.com`
**Deployment source commit:** `a73d21808ea0eebf74666122cebaff7e626059c2`
**Report status:** Deployment completed with external access and mobile signing limitations; functional acceptance remains Owner-owned.

## Git release

Repository: `https://github.com/kmsitcomputer/nka-dms`, branch `main`. The source release was committed and pushed as `a73d218` (`fix: handle empty production taxonomy response`). Remote `main` was verified at the same SHA. The production checkout is `/www/wwwroot/nka-dms/release` and runs that source. The documentation commit for this report is tracked separately below after push. No force push was used.

## Production services

Production was isolated in Compose project `nka-dms-prod`; the web container binds only to `127.0.0.1:18087` behind the existing host TLS/vhost. The existing KMSITRouting Docker network is attached. At verification, API, nginx, PostgreSQL/PostGIS, Redis, and worker containers were running; API, PostgreSQL and Redis health checks were healthy. API `/healthz`, `/readyz`, and the local web endpoint returned HTTP 200. Public HTTPS website returned HTTP 200 with TLS verification result 0. Host root filesystem had 59 GiB available; RAM reported 11 GiB total and 6.3 GiB available. No other Compose projects or host vhosts were changed.

The migration level is Goose version 24. The imported production catalog contains 26 products with 26 attached product photos; the database had one company, one Pusat branch and one CENTRAL admin. No inventory or sales rows were created by the catalog import. Backup and restore were verified against an isolated temporary database and media extraction; restored catalog and media counts matched. Daily backup timer `nka-dms-backup.timer` is active. Scheduler: no standalone scheduler container is configured in this production Compose stack; the worker and systemd backup timer are present.

### External API access limitation

During the authorized deployment import, a public POST to `https://niagakitaabadi.com/api/v1/auth/login` returned HTTP 403 at the public edge, while the same API operation via the loopback origin succeeded. This is consistent with an edge/WAF rule, but the exact source was not conclusively identified. The production site and local health/readiness checks are available; public login and mobile API access must be checked by the Owner after the edge permits required `/api/v1/*` requests, especially `POST /api/v1/auth/login`. No Cloudflare credentials or management tool were available, so no edge configuration was changed. The initial admin credential was generated and retained in a root-only file on the server; the account requires a password change at first login. Do not treat deployment as user-login acceptance.

## Web and backend

Web: `https://niagakitaabadi.com/`, HTTPS and SPA availability HTTP 200. API internal health and readiness HTTP 200. API image/container was built from the deployed `a73d218` release; API container was healthy and the worker was running. Production env is server-side at `/www/wwwroot/nka-dms/.env` with restrictive permissions and was not copied to Git or evidence. PostgreSQL and Redis are internal to the isolated Compose network and are not published to the internet.

FCM/APNs credentials were not provisioned; push delivery is not configured. No production functional workflows were exercised.

## Mobile artifacts

Both builds use application name **Niaga Kita**, package/bundle ID `com.niaga.kitaabadi.dms`, version `0.1.0` / build 1, and production API URL `https://niagakitaabadi.com`.

| Platform artifact | Result | Size | SHA-256 | Distribution state |
|---|---|---:|---|---|
| Android APK `app-release-unsigned.apk` | Release build succeeded; ABI arm64-v8a | 54 MiB | `77da646e1ed6ae7ecb26282c542e7e1fab40d81a8798f4e522ccb1302bc31e50` | Unsigned; not Play-ready |
| Android AAB `app-release.aab` | Release bundle build succeeded | 36 MiB | `a20d752ae1245319d5907b1ec73bcbaaf382a2d08f4fef3739275be48869966e` | Unsigned; not Play-ready |
| iOS device `.app` ZIP | iPhoneOS Release build succeeded | See artifact | `78ad5096bf79d8c1da8653549cc6f3de1826e10b39df75c0e0766cdb2dcf36cb` | Unsigned; no archive or IPA |
| iOS Simulator `.app` ZIP | Simulator Release build succeeded | See artifact | `80cfd75f24e93e5d93f4f2e2887733654a0844507645455ff1f4e512433c67a6` | Simulator build only |

Artifacts are stored outside the Git repository at `/Volumes/Data/Developer/Builds/NKA-DMS-Production/artifacts/`. There is no Android release keystore or Apple signing identity on this Mac; an installable signed Android release, signed iOS archive/IPA and store submission cannot be produced until Owner-provided signing material is available. Functional mobile testing was not performed.

## Backup and rollback

Production DB and media backups are stored under `/www/wwwroot/nka-dms/backups/` with mode 0600 and SHA-256 checksums. The 2026-12-12 database dump SHA-256 is `6bd5c16b87bc97ed8287e99954b0c92d0f35bfc171e34160d9e595a70cb56d8a`; media archive SHA-256 is `6e3569e7eea57af646b8401eb0f069061ae73b8e8ff78d7cadc66da40d52c2db`. The backup was checksum-verified and restored into a disposable isolated database; media restoration was verified from the archive. Pre-deployment host maintenance/vhost configuration backups are in the root-only `pre-deploy` directory. Rollback is by restoring the previous NKA release source/image and database/media backup using the documented procedure; no production data was deleted.

## Acceptance status

- Technical implementation: **162/162 checkpoints DONE; 12/12 IMP technically complete**, per the authoritative technical completion report/register.
- Verification Gates: **27 PASS, 12 PARTIAL; VG-040 OPEN**. Deployment does not promote any gate.
- Functional and visual acceptance: not performed; remains with Owner.
- Production functional acceptance: not claimed.
- Git source commit/push, backend, database, web, backup/restore: technically deployed/verified, with the external API edge restriction noted above.
- Mobile production configuration/build: successful; store distribution blocked by unsigned artifacts and absent signing identities.

Evidence and checksums are recorded in [`evidence/production-deployment-001/`](evidence/production-deployment-001/).
