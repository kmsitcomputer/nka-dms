# NKA Landing Page — Production Deployment Report

**Production:** `https://niagakitaabadi.com` and `https://www.niagakitaabadi.com`
**Current source commit:** `569a81b175dbc1756cabd667bb32f0bce7953f42`
**Initial landing commit:** `1c98266c72bdc9843518a8a824b07a642965a2a5`
**Deployment:** 13 December 2026 (Asia/Jakarta)
**Owner authorization:** direct instruction to commit, push, and deploy production.

## Release actions

- Committed landing/API/OpenAPI/documentation source as `1c98266` and pushed `main`.
- Production release checkout was clean at `dca04be`; fast-forwarded to `1c98266` then `569a81b`. No force push.
- Reviewed the release range: zero database migrations. Production Compose config validation passed.
- Created database and media backups before first application restart. Both checksums verified; the PostgreSQL custom-format dump lists successfully (484 TOC entries); media archive listing succeeded.
- Built the production API from `1c98266` and Nginx/Web from `569a81b`.
- Restarted only NKA API and Nginx services. No migration service was run. No production DB/media rows were changed by this deploy.
- API health and readiness returned `ok` and `ready`; Compose reports API, PostgreSQL, and Redis healthy. Worker and Nginx are running.

Backup timestamp: `20261213T061400Z`.

- Database dump SHA-256: `9b983443eb08638c0d3719bf714b08006b21fe5641d7755e124fe4951c9fdf62`
- Media archive SHA-256: `6a25d7b5b81a5cf8fc365e1332471d4a3a77b67cb9701c21a020b741d444ee57`

## Production checks

- Apex HTTPS: HTTP 200; certificate verification 0.
- `www` HTTPS: HTTP 200; certificate verification 0.
- Public catalog endpoint: HTTP 200; 26 active catalog rows.
- `robots.txt` and `sitemap.xml`: HTTP 200.
- The four official master photos are served by the production Web image and each downloaded asset SHA-256 matches its source master asset.

A production data check found that the current product-photo records for these four SKUs still serve older PNG illustrations through the public catalog API. The landing page now prefers the four exact, manifest-verified master images for those SKU while continuing to load product names, pack size, and price from the canonical API. The production product media records were not modified. The relevant hashes and runtime status are in `evidence/production-deployment-landing-001/`.

## Limits

No production browser interaction, visual acceptance, login workflow, mobile test, or business transaction was performed. HTTP/build/health checks do not constitute Owner acceptance. Previous production report notes an edge restriction on login POST; this deployment did not change DNS/TLS or edge settings and did not retest login.

The Web build succeeded with existing MapLibre chunk and large-bundle warnings. `npm ci` reports advisories in the existing locked dependency tree; dependencies were not changed as part of this release.
