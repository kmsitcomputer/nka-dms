# NKA-DMS — Niaga Kita Abadi Distribution Management System

Canonical backend for Web, Android, and iOS. Baseline documentation lives in `doc/`.

## Structure

| Path | Purpose |
|------|---------|
| `apps/api` | Go REST API (Chi, pgx, sqlc-ready) |
| `apps/worker` | Asynq background worker |
| `apps/web` | React + Vite + TypeScript |
| `apps/mobile` | Expo Router (development build) |
| `packages/*` | Shared types, validation, design tokens |
| `database/migrations` | Goose PostgreSQL migrations |
| `contracts/openapi` | OpenAPI 3.1 contract |
| `deploy/docker` | Development and production compose |

## Development (Docker)

```bash
cp deploy/docker/.env.example deploy/docker/.env
docker compose -f deploy/docker/docker-compose.dev.yml up -d
```

API (DEV): `http://localhost:19080` (port 8080 host sering bentrok) · Web: https://nkadms.kmsit.localhost (via ingress)

Akun uji enam role: lihat [`docs/DEV-LOGIN-ACCOUNTS.md`](docs/DEV-LOGIN-ACCOUNTS.md). Password development dikelola di luar Git.

## Documentation

See `doc/README.md` and `doc/MANIFEST.json` for the locked baseline.
