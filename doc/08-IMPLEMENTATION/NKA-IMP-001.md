# NKA-IMP-001 — Final Implementation Plan V1.0

12 IMP / 162 CP / 40 VG. Satu putaran mencakup seluruh IMP-001–012; bukan satu IMP per putaran, bukan satu prompt/sesi. Verifikasi internal setiap IMP, satu Human Acceptance Gate akhir, blocker kritis dilaporkan; deployment memerlukan otorisasi terpisah. Tidak ada otorisasi coding pada paket ini.

| IMP | Pekerjaan | Dependensi | Modul | Jumlah | Rentang CP |
| --- | --- | --- | --- | --- | --- |
| IMP-001 | Project Foundation | Architecture Lock | Foundation M25/M04 | 10 | CP-001–CP-010 |
| IMP-002 | Core Organization & Security | IMP-001 | M01 M02 M03 M04 M25 | 10 | CP-011–CP-020 |
| IMP-003 | Product & Pricing | IMP-002 | M05 M06 | 8 | CP-021–CP-028 |
| IMP-004 | Inventory & Distribution | IMP-002–003 | M07 M08 M09 M10 M11 | 12 | CP-029–CP-040 |
| IMP-005 | Customer & Sales Force Automation | IMP-002–004 | M12 M13 M14 | 14 | CP-041–CP-054 |
| IMP-006 | Sales Transaction & Mitra | IMP-003–005 | M15 M16 | 15 | CP-055–CP-069 |
| IMP-007 | Verification & Daily Closing | IMP-006 | M17 | 9 | CP-070–CP-078 |
| IMP-008 | Fee, BIOP & Financial Operations | IMP-006–007 | M18 M19 M20 | 22 | CP-079–CP-100 |
| IMP-009 | Return, Reporting & Notification | IMP-004–008 | M21 M22 M23 | 16 | CP-101–CP-116 |
| IMP-010 | Offline First Integration | IMP-003–009 | M24 | 15 | CP-117–CP-131 |
| IMP-011 | Universal Application Acceptance | IMP-001–010 | Seluruh modul sesuai role | 14 | CP-132–CP-145 |
| IMP-012 | Production Readiness | IMP-001–011 | M25 dan semua modul | 17 | CP-146–CP-162 |

## IMP-001 — Project Foundation
Dependensi: Architecture Lock. Modul: Foundation M25/M04.

| CP | IMP | Pekerjaan | Status |
| --- | --- | --- | --- |
| CP-001 | IMP-001 | Konsolidasi seluruh dokumen perencanaan | NOT STARTED |
| CP-002 | IMP-001 | Konsolidasi logo dan enam mockup asli | NOT STARTED |
| CP-003 | IMP-001 | Penyusunan requirement traceability matrix | NOT STARTED |
| CP-004 | IMP-001 | Inisialisasi GitHub Monorepo | NOT STARTED |
| CP-005 | IMP-001 | Go Backend Foundation | NOT STARTED |
| CP-006 | IMP-001 | React Web Foundation | NOT STARTED |
| CP-007 | IMP-001 | React Native Expo Foundation | NOT STARTED |
| CP-008 | IMP-001 | PostgreSQL, PostGIS, Redis dan Asynq | NOT STARTED |
| CP-009 | IMP-001 | Docker Compose Development | NOT STARTED |
| CP-010 | IMP-001 | Design tokens dan shared UI components | NOT STARTED |

**Acceptance:** Konsolidasi dokumen dan aset; DEV siap; aset asli terverifikasi sebelum visual.

## IMP-002 — Core Organization & Security
Dependensi: IMP-001. Modul: M01 M02 M03 M04 M25.

| CP | IMP | Pekerjaan | Status |
| --- | --- | --- | --- |
| CP-011 | IMP-002 | Company Management | NOT STARTED |
| CP-012 | IMP-002 | Branch Management | NOT STARTED |
| CP-013 | IMP-002 | Branch Profile & Branding | NOT STARTED |
| CP-014 | IMP-002 | User Management | NOT STARTED |
| CP-015 | IMP-002 | Employee Management | NOT STARTED |
| CP-016 | IMP-002 | Role & Permission Registry | NOT STARTED |
| CP-017 | IMP-002 | Universal Authentication | NOT STARTED |
| CP-018 | IMP-002 | Multi-role Authorization | NOT STARTED |
| CP-019 | IMP-002 | Branch Data Isolation | NOT STARTED |
| CP-020 | IMP-002 | Session Management & Audit Trail | NOT STARTED |

**Acceptance:** Kelola cabang, profil, multi-role, auto context, branch isolation, revocation dan audit.

## IMP-003 — Product & Pricing
Dependensi: IMP-002. Modul: M05 M06.

| CP | IMP | Pekerjaan | Status |
| --- | --- | --- | --- |
| CP-021 | IMP-003 | Brand & Category Management | NOT STARTED |
| CP-022 | IMP-003 | Product Master | NOT STARTED |
| CP-023 | IMP-003 | Karton dan PCS Conversion | NOT STARTED |
| CP-024 | IMP-003 | Product Photo Management | NOT STARTED |
| CP-025 | IMP-003 | Centralized Pricing | NOT STARTED |
| CP-026 | IMP-003 | Price Versioning | NOT STARTED |
| CP-027 | IMP-003 | Scheduled Price Changes | NOT STARTED |
| CP-028 | IMP-003 | Product Catalog & Search | NOT STARTED |

**Acceptance:** Master dan harga hanya Pusat; harga historis dan konversi lama tetap.

## IMP-004 — Inventory & Distribution
Dependensi: IMP-002–003. Modul: M07 M08 M09 M10 M11.

| CP | IMP | Pekerjaan | Status |
| --- | --- | --- | --- |
| CP-029 | IMP-004 | Supplier Management | NOT STARTED |
| CP-030 | IMP-004 | Initial Stock & Excel Import | NOT STARTED |
| CP-031 | IMP-004 | Supplier Goods Receiving | NOT STARTED |
| CP-032 | IMP-004 | Central Distribution Request | NOT STARTED |
| CP-033 | IMP-004 | Distribution Dispatch | NOT STARTED |
| CP-034 | IMP-004 | Branch Goods Receiving | NOT STARTED |
| CP-035 | IMP-004 | Stock Movement Engine | NOT STARTED |
| CP-036 | IMP-004 | Stock Balance Management | NOT STARTED |
| CP-037 | IMP-004 | Stock Opname | NOT STARTED |
| CP-038 | IMP-004 | Stock Adjustment | NOT STARTED |
| CP-039 | IMP-004 | Damaged, Lost & Expired Goods | NOT STARTED |
| CP-040 | IMP-004 | Inventory Reporting | NOT STARTED |

**Acceptance:** Mutasi atomik; tanpa HPP/valuasi/utang supplier/transfer antarcabang.

## IMP-005 — Customer & Sales Force Automation
Dependensi: IMP-002–004. Modul: M12 M13 M14.

| CP | IMP | Pekerjaan | Status |
| --- | --- | --- | --- |
| CP-041 | IMP-005 | Customer Registration | NOT STARTED |
| CP-042 | IMP-005 | Customer Profile, GPS & Photo | NOT STARTED |
| CP-043 | IMP-005 | Customer Listing & Search | NOT STARTED |
| CP-044 | IMP-005 | Customer Interactive Map | NOT STARTED |
| CP-045 | IMP-005 | Customer Branch Transfer | NOT STARTED |
| CP-046 | IMP-005 | Sales Manifest | NOT STARTED |
| CP-047 | IMP-005 | Manifest Reconciliation | NOT STARTED |
| CP-048 | IMP-005 | KMSITRouting Integration | NOT STARTED |
| CP-049 | IMP-005 | Route Planning | NOT STARTED |
| CP-050 | IMP-005 | Multi-stop Optimization | NOT STARTED |
| CP-051 | IMP-005 | Recurring Route Schedule | NOT STARTED |
| CP-052 | IMP-005 | GPS Check-in & Check-out | NOT STARTED |
| CP-053 | IMP-005 | Customer Visit History | NOT STARTED |
| CP-054 | IMP-005 | Visit Performance Reporting | NOT STARTED |

**Acceptance:** Pelanggan satu cabang; manifest non-stock; KMSITRouting Bandung Raya, mobil/motor, manual fallback; GPS warning.

## IMP-006 — Sales Transaction & Mitra
Dependensi: IMP-003–005. Modul: M15 M16.

| CP | IMP | Pekerjaan | Status |
| --- | --- | --- | --- |
| CP-055 | IMP-006 | Canvassing Transaction | NOT STARTED |
| CP-056 | IMP-006 | Taking Order Transaction | NOT STARTED |
| CP-057 | IMP-006 | Product Quantity & Price Calculation | NOT STARTED |
| CP-058 | IMP-006 | Cash Payment | NOT STARTED |
| CP-059 | IMP-006 | Bank Transfer Payment | NOT STARTED |
| CP-060 | IMP-006 | Optional Payment & Nota Attachment | NOT STARTED |
| CP-061 | IMP-006 | Sales Transaction History | NOT STARTED |
| CP-062 | IMP-006 | Sales Transaction Revision | NOT STARTED |
| CP-063 | IMP-006 | Mitra Account Activation | NOT STARTED |
| CP-064 | IMP-006 | Mitra Product Catalog | NOT STARTED |
| CP-065 | IMP-006 | Mitra Shopping Cart | NOT STARTED |
| CP-066 | IMP-006 | Mitra Order Submission | NOT STARTED |
| CP-067 | IMP-006 | Order Assignment & Claim | NOT STARTED |
| CP-068 | IMP-006 | Order Realization | NOT STARTED |
| CP-069 | IMP-006 | Mitra Purchase History & Reorder | NOT STARTED |

**Acceptance:** Order bukan transaksi; aktual lunas, satu mutasi stok, dua fee; tanpa invoice/gateway.

## IMP-007 — Verification & Daily Closing
Dependensi: IMP-006. Modul: M17.

| CP | IMP | Pekerjaan | Status |
| --- | --- | --- | --- |
| CP-070 | IMP-007 | Transaction Verification Queue | NOT STARTED |
| CP-071 | IMP-007 | Admin Verification | NOT STARTED |
| CP-072 | IMP-007 | Sales Revision Before Closing | NOT STARTED |
| CP-073 | IMP-007 | Verification Invalidation | NOT STARTED |
| CP-074 | IMP-007 | Daily Closing Validation | NOT STARTED |
| CP-075 | IMP-007 | Daily Closing Engine | NOT STARTED |
| CP-076 | IMP-007 | Finalized Transaction Correction | NOT STARTED |
| CP-077 | IMP-007 | Historical Adjustment | NOT STARTED |
| CP-078 | IMP-007 | Closing & Correction Audit | NOT STARTED |

**Acceptance:** Revisi membatalkan verifikasi; closing hanya data terverifikasi dan konflik diketahui terselesaikan; koreksi Admin historis.

## IMP-008 — Fee, BIOP & Financial Operations
Dependensi: IMP-006–007. Modul: M18 M19 M20.

| CP | IMP | Pekerjaan | Status |
| --- | --- | --- | --- |
| CP-079 | IMP-008 | Branch Fee Configuration | NOT STARTED |
| CP-080 | IMP-008 | Sales Fee Configuration | NOT STARTED |
| CP-081 | IMP-008 | Progressive Fee Engine | NOT STARTED |
| CP-082 | IMP-008 | Fee Versioning | NOT STARTED |
| CP-083 | IMP-008 | Daily Fee Calculation | NOT STARTED |
| CP-084 | IMP-008 | Fee Finalization | NOT STARTED |
| CP-085 | IMP-008 | Fee Accumulation | NOT STARTED |
| CP-086 | IMP-008 | Sales Fee Withdrawal | NOT STARTED |
| CP-087 | IMP-008 | Branch Fee Payment | NOT STARTED |
| CP-088 | IMP-008 | Fee Correction & Adjustment | NOT STARTED |
| CP-089 | IMP-008 | BIOP Category Management | NOT STARTED |
| CP-090 | IMP-008 | BIOP Recording | NOT STARTED |
| CP-091 | IMP-008 | BIOP Verification | NOT STARTED |
| CP-092 | IMP-008 | BIOP Reimbursement | NOT STARTED |
| CP-093 | IMP-008 | Cash & Bank Accounts | NOT STARTED |
| CP-094 | IMP-008 | Opening Balance | NOT STARTED |
| CP-095 | IMP-008 | Sales Daily Remittance | NOT STARTED |
| CP-096 | IMP-008 | Branch Remittance to Central | NOT STARTED |
| CP-097 | IMP-008 | Remittance Allocation | NOT STARTED |
| CP-098 | IMP-008 | Financial Reconciliation | NOT STARTED |
| CP-099 | IMP-008 | Financial Movement History | NOT STARTED |
| CP-100 | IMP-008 | Financial Operations Reporting | NOT STARTED |

**Acceptance:** Fee independen, harian, versioned; payout tanpa duplikasi, BIOP dan setoran/reimbursement sesuai aturan.

## IMP-009 — Return, Reporting & Notification
Dependensi: IMP-004–008. Modul: M21 M22 M23.

| CP | IMP | Pekerjaan | Status |
| --- | --- | --- | --- |
| CP-101 | IMP-009 | Return Request | NOT STARTED |
| CP-102 | IMP-009 | Return Verification | NOT STARTED |
| CP-103 | IMP-009 | Product Exchange | NOT STARTED |
| CP-104 | IMP-009 | Return History | NOT STARTED |
| CP-105 | IMP-009 | Central Executive Dashboard | NOT STARTED |
| CP-106 | IMP-009 | Branch Owner Dashboard | NOT STARTED |
| CP-107 | IMP-009 | Admin & Finance Dashboard | NOT STARTED |
| CP-108 | IMP-009 | Warehouse Dashboard | NOT STARTED |
| CP-109 | IMP-009 | Sales Performance Dashboard | NOT STARTED |
| CP-110 | IMP-009 | Mitra Dashboard | NOT STARTED |
| CP-111 | IMP-009 | Report Filtering & Aggregation | NOT STARTED |
| CP-112 | IMP-009 | Excel Export | NOT STARTED |
| CP-113 | IMP-009 | Internal Notification Center | NOT STARTED |
| CP-114 | IMP-009 | FCM Integration | NOT STARTED |
| CP-115 | IMP-009 | APNs Integration | NOT STARTED |
| CP-116 | IMP-009 | Central & Branch Announcements | NOT STARTED |

**Acceptance:** Retur tukar saja; enam dashboard sesuai desain; Excel; internal/push scoped.

## IMP-010 — Offline First Integration
Dependensi: IMP-003–009. Modul: M24.

| CP | IMP | Pekerjaan | Status |
| --- | --- | --- | --- |
| CP-117 | IMP-010 | SQLite Local Database | NOT STARTED |
| CP-118 | IMP-010 | Offline Master Data Cache | NOT STARTED |
| CP-119 | IMP-010 | Offline Customer Management | NOT STARTED |
| CP-120 | IMP-010 | Offline Sales Transaction | NOT STARTED |
| CP-121 | IMP-010 | Offline Manifest | NOT STARTED |
| CP-122 | IMP-010 | Offline GPS & Visit Recording | NOT STARTED |
| CP-123 | IMP-010 | Offline BIOP & Return | NOT STARTED |
| CP-124 | IMP-010 | Local Outbox | NOT STARTED |
| CP-125 | IMP-010 | Synchronization Engine | NOT STARTED |
| CP-126 | IMP-010 | Idempotency Protection | NOT STARTED |
| CP-127 | IMP-010 | Retry & Recovery | NOT STARTED |
| CP-128 | IMP-010 | Conflict Resolution | NOT STARTED |
| CP-129 | IMP-010 | Offline Photo Synchronization | NOT STARTED |
| CP-130 | IMP-010 | Synchronization After Closing | NOT STARTED |
| CP-131 | IMP-010 | Offline Security & Data Protection | NOT STARTED |

**Acceptance:** Fondasi offline sejak awal; cache, outbox, retry, idempotency, konflik, data terlambat.

## IMP-011 — Universal Application Acceptance
Dependensi: IMP-001–010. Modul: Seluruh modul sesuai role.

| CP | IMP | Pekerjaan | Status |
| --- | --- | --- | --- |
| CP-132 | IMP-011 | Universal Web Functional Alignment | NOT STARTED |
| CP-133 | IMP-011 | Universal Android Functional Alignment | NOT STARTED |
| CP-134 | IMP-011 | Universal iOS Functional Alignment | NOT STARTED |
| CP-135 | IMP-011 | Light Mode Alignment | NOT STARTED |
| CP-136 | IMP-011 | Dark Mode Alignment | NOT STARTED |
| CP-137 | IMP-011 | Responsive Layout | NOT STARTED |
| CP-138 | IMP-011 | Visual Design Lock Verification | NOT STARTED |
| CP-139 | IMP-011 | Camera, Gallery & GPS | NOT STARTED |
| CP-140 | IMP-011 | Biometric Authentication | NOT STARTED |
| CP-141 | IMP-011 | Mobile Permission Management | NOT STARTED |
| CP-142 | IMP-011 | Mobile Background & Foreground | NOT STARTED |
| CP-143 | IMP-011 | Android APK & AAB Build | NOT STARTED |
| CP-144 | IMP-011 | iOS Build & Signing | NOT STARTED |
| CP-145 | IMP-011 | Cross-platform Functional Acceptance | NOT STARTED |

**Acceptance:** 6 role × 3 platform; light/dark; visual lock; perangkat nyata; build/signing.

## IMP-012 — Production Readiness
Dependensi: IMP-001–011. Modul: M25 dan semua modul.

| CP | IMP | Pekerjaan | Status |
| --- | --- | --- | --- |
| CP-146 | IMP-012 | System Configuration | NOT STARTED |
| CP-147 | IMP-012 | Security Hardening | NOT STARTED |
| CP-148 | IMP-012 | Database Integrity Verification | NOT STARTED |
| CP-149 | IMP-012 | API Contract Verification | NOT STARTED |
| CP-150 | IMP-012 | Performance Optimization | NOT STARTED |
| CP-151 | IMP-012 | Production Docker Compose | NOT STARTED |
| CP-152 | IMP-012 | Nginx & HTTPS Configuration | NOT STARTED |
| CP-153 | IMP-012 | Persistent Storage | NOT STARTED |
| CP-154 | IMP-012 | Automatic Internal Backup | NOT STARTED |
| CP-155 | IMP-012 | Backup Verification | NOT STARTED |
| CP-156 | IMP-012 | Restore Verification | NOT STARTED |
| CP-157 | IMP-012 | Monitoring & Health Check | NOT STARTED |
| CP-158 | IMP-012 | Deployment & Rollback Procedures | NOT STARTED |
| CP-159 | IMP-012 | Technical Documentation | NOT STARTED |
| CP-160 | IMP-012 | User Manual 6 Role | NOT STARTED |
| CP-161 | IMP-012 | Final Acceptance Evidence | NOT STARTED |
| CP-162 | IMP-012 | Production Readiness Review | NOT STARTED |

**Acceptance:** Security, database, API, backup restore, rollback, evidence; production butuh persetujuan terpisah.

## Catatan dependensi lintas modul
Offline dan idempotency dibangun sejak foundation/modul terkait; IMP-010 integrasi akhir. Fee finalisasi terkait closing, setoran, BIOP; interface lintas modul harus disiapkan sebelum acceptance IMP-007, bukan memalsukan kelulusan sebelum IMP-008 terintegrasi. DDL dan kontrak API harus diverifikasi saat desain teknis awal dan kembali pada CP-148–149. KMSITRouting diverifikasi read-only melalui VPS `ssh kmsit` sebelum integrasi.
