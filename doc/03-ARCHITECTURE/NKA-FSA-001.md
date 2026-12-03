# NKA-FSA-001 — Final System Architecture V1.0
**Status:** baseline desain LOCKED; bukan implementasi atau audit teknis. Register SA001–030 asli tidak tersedia lengkap.

| Lapisan | Baseline |
|---|---|
| Backend | Go modular monolith, Chi, pgx, sqlc, Goose, slog, Asynq, Excelize, Argon2id |
| Web | React TypeScript Vite, React Router, TanStack Query, Zustand, RHF/Zod, Tailwind, shadcn, TanStack Table, ECharts, MapLibre GL JS, Lucide |
| Mobile | React Native Expo, Expo Router, MapLibre Native, Expo Location, Camera, ImagePicker, LocalAuthentication, SecureStore; development build, bukan Expo Go; Gradle/Xcode lokal |
| Data | PostgreSQL + PostGIS, Redis, SQLite offline |
| Integrasi | REST/OpenAPI, KMSITRouting, OpenStreetMap, FCM/APNs |
| Infrastruktur | Nginx, Docker Compose, Debian 13, GitHub, single VPS, local persistent storage dan backup internal |

## Arsitektur logis
Web dan mobile → HTTPS Nginx → Go API modular → PostgreSQL/PostGIS. Redis untuk cache dan antrean Asynq; Go worker untuk pekerjaan latar belakang. Mobile SQLite menyimpan cache dan local outbox; backend canonical. KMSITRouting dan FCM/APNs adalah integrasi backend. Web memakai sesi cookie HttpOnly; mobile token rotation/revocation. RBAC dan branch scope pada backend. File lokal terproteksi, kompresi foto, backup harian. Semua perubahan persediaan dan keuangan harus atomik, idempotent dan dapat diaudit.

## Struktur monorepo baseline
```
nka-dms/
  apps/{api,worker,web,mobile}/
  packages/{api-client,shared-types,validation,business-utils,design-tokens}/
  database/{migrations,queries,seeds}/
  contracts/openapi/
  deploy/{docker,nginx,backup}/
  docs/{business,architecture,database,api,uiux,operations,testing}/
  scripts/{development,deployment,maintenance}/
```
Struktur adalah rencana, bukan repository yang sudah ada. Tidak ada microservices, Kubernetes, storage eksternal, AI atau backup eksternal.
