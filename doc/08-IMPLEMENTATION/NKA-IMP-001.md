# NKA-IMP-001 — Final Implementation Plan V1.0

12 IMP / 162 CP / 40 VG. Owner amendment 2026-12-12 supersedes the original execution authority and acceptance wording: technical implementation is complete across all 12 IMP and 162 CP; functional acceptance remains a separate single Owner gate. No production deployment, commit or push is authorized.

**Amendment Owner 2026-12-11:** Definition of Done checkpoint adalah penyelesaian teknis, sesuai [`NKA-TECHNICAL-COMPLETION-001`](../13-AUDIT-VERIFICATION/NKA-TECHNICAL-COMPLETION-001.md). UAT/functional acceptance, semua role/platform, dan VG-040 dicatat terpisah sebagai kewenangan Owner; gate tersebut tidak menahan status teknis DONE. Status gate tidak boleh diubah tanpa evidence acceptance aktual.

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
| CP-001 | IMP-001 | Konsolidasi seluruh dokumen perencanaan | DONE |
| CP-002 | IMP-001 | Konsolidasi logo dan enam mockup asli | DONE |
| CP-003 | IMP-001 | Penyusunan requirement traceability matrix | DONE |
| CP-004 | IMP-001 | Inisialisasi GitHub Monorepo | DONE |
| CP-005 | IMP-001 | Go Backend Foundation | DONE |
| CP-006 | IMP-001 | React Web Foundation | DONE |
| CP-007 | IMP-001 | React Native Expo Foundation | DONE |
| CP-008 | IMP-001 | PostgreSQL, PostGIS, Redis dan Asynq | DONE |
| CP-009 | IMP-001 | Docker Compose Development | DONE |
| CP-010 | IMP-001 | Design tokens dan shared UI components | DONE |

**Acceptance:** Konsolidasi dokumen dan aset; DEV siap; aset asli terverifikasi sebelum visual.

## IMP-002 — Core Organization & Security
Dependensi: IMP-001. Modul: M01 M02 M03 M04 M25.

| CP | IMP | Pekerjaan | Status |
| --- | --- | --- | --- |
| CP-011 | IMP-002 | Company Management | DONE |
| CP-012 | IMP-002 | Branch Management | DONE |
| CP-013 | IMP-002 | Branch Profile & Branding | DONE |
| CP-014 | IMP-002 | User Management | DONE |
| CP-015 | IMP-002 | Employee Management | DONE |
| CP-016 | IMP-002 | Role & Permission Registry | DONE |
| CP-017 | IMP-002 | Universal Authentication | DONE |
| CP-018 | IMP-002 | Multi-role Authorization | DONE |
| CP-019 | IMP-002 | Branch Data Isolation | DONE |
| CP-020 | IMP-002 | Session Management & Audit Trail | DONE |

**Acceptance:** Kelola cabang, profil, multi-role, auto context, branch isolation, revocation dan audit.

## IMP-003 — Product & Pricing
Dependensi: IMP-002. Modul: M05 M06.

| CP | IMP | Pekerjaan | Status |
| --- | --- | --- | --- |
| CP-021 | IMP-003 | Brand & Category Management | DONE |
| CP-022 | IMP-003 | Product Master | DONE |
| CP-023 | IMP-003 | Karton dan PCS Conversion | DONE |
| CP-024 | IMP-003 | Product Photo Management | DONE |
| CP-025 | IMP-003 | Centralized Pricing | DONE |
| CP-026 | IMP-003 | Price Versioning | DONE |
| CP-027 | IMP-003 | Scheduled Price Changes | DONE |
| CP-028 | IMP-003 | Product Catalog & Search | DONE |

**Acceptance:** Master dan harga hanya Pusat; harga historis dan konversi lama tetap.

## IMP-004 — Inventory & Distribution
Dependensi: IMP-002–003. Modul: M07 M08 M09 M10 M11.

| CP | IMP | Pekerjaan | Status |
| --- | --- | --- | --- |
| CP-029 | IMP-004 | Supplier Management | DONE |
| CP-030 | IMP-004 | Initial Stock & Excel Import | DONE |
| CP-031 | IMP-004 | Supplier Goods Receiving | DONE |
| CP-032 | IMP-004 | Central Distribution Request | DONE |
| CP-033 | IMP-004 | Distribution Dispatch | DONE |
| CP-034 | IMP-004 | Branch Goods Receiving | DONE |
| CP-035 | IMP-004 | Stock Movement Engine | DONE |
| CP-036 | IMP-004 | Stock Balance Management | DONE |
| CP-037 | IMP-004 | Stock Opname | DONE |
| CP-038 | IMP-004 | Stock Adjustment | DONE |
| CP-039 | IMP-004 | Damaged, Lost & Expired Goods | DONE |
| CP-040 | IMP-004 | Inventory Reporting | DONE |

**Acceptance:** Mutasi atomik; tanpa HPP/valuasi/utang supplier/transfer antarcabang.

## IMP-005 — Customer & Sales Force Automation
Dependensi: IMP-002–004. Modul: M12 M13 M14.

| CP | IMP | Pekerjaan | Status |
| --- | --- | --- | --- |
| CP-041 | IMP-005 | Customer Registration | DONE |
| CP-042 | IMP-005 | Customer Profile, GPS & Photo | DONE |
| CP-043 | IMP-005 | Customer Listing & Search | DONE |
| CP-044 | IMP-005 | Customer Interactive Map | DONE |
| CP-045 | IMP-005 | Customer Branch Transfer | DONE |
| CP-046 | IMP-005 | Sales Manifest | DONE |
| CP-047 | IMP-005 | Manifest Reconciliation | DONE |
| CP-048 | IMP-005 | KMSITRouting Integration | DONE |
| CP-049 | IMP-005 | Route Planning | DONE |
| CP-050 | IMP-005 | Multi-stop Optimization | DONE |
| CP-051 | IMP-005 | Recurring Route Schedule | DONE |
| CP-052 | IMP-005 | GPS Check-in & Check-out | DONE |
| CP-053 | IMP-005 | Customer Visit History | DONE |
| CP-054 | IMP-005 | Visit Performance Reporting | DONE |

**Acceptance:** Pelanggan satu cabang; manifest non-stock; KMSITRouting Bandung Raya, mobil/motor, manual fallback; GPS warning.

## IMP-006 — Sales Transaction & Mitra
Dependensi: IMP-003–005. Modul: M15 M16.

| CP | IMP | Pekerjaan | Status |
| --- | --- | --- | --- |
| CP-055 | IMP-006 | Canvassing Transaction | DONE |
| CP-056 | IMP-006 | Taking Order Transaction | DONE |
| CP-057 | IMP-006 | Product Quantity & Price Calculation | DONE |
| CP-058 | IMP-006 | Cash Payment | DONE |
| CP-059 | IMP-006 | Bank Transfer Payment | DONE |
| CP-060 | IMP-006 | Optional Payment & Nota Attachment | DONE |
| CP-061 | IMP-006 | Sales Transaction History | DONE |
| CP-062 | IMP-006 | Sales Transaction Revision | DONE |
| CP-063 | IMP-006 | Mitra Account Activation | DONE |
| CP-064 | IMP-006 | Mitra Product Catalog | DONE |
| CP-065 | IMP-006 | Mitra Shopping Cart | DONE |
| CP-066 | IMP-006 | Mitra Order Submission | DONE |
| CP-067 | IMP-006 | Order Assignment & Claim | DONE |
| CP-068 | IMP-006 | Order Realization | DONE |
| CP-069 | IMP-006 | Mitra Purchase History & Reorder | DONE |

**Acceptance:** Order bukan transaksi; aktual lunas, satu mutasi stok, dua fee; tanpa invoice/gateway.

## IMP-007 — Verification & Daily Closing
Dependensi: IMP-006. Modul: M17.

| CP | IMP | Pekerjaan | Status |
| --- | --- | --- | --- |
| CP-070 | IMP-007 | Transaction Verification Queue | DONE |
| CP-071 | IMP-007 | Admin Verification | DONE |
| CP-072 | IMP-007 | Sales Revision Before Closing | DONE |
| CP-073 | IMP-007 | Verification Invalidation | DONE |
| CP-074 | IMP-007 | Daily Closing Validation | DONE |
| CP-075 | IMP-007 | Daily Closing Engine | DONE |
| CP-076 | IMP-007 | Finalized Transaction Correction | DONE |
| CP-077 | IMP-007 | Historical Adjustment | DONE |
| CP-078 | IMP-007 | Closing & Correction Audit | DONE |

**Acceptance:** Revisi membatalkan verifikasi; closing hanya data terverifikasi dan konflik diketahui terselesaikan; koreksi Admin historis.

## IMP-008 — Fee, BIOP & Financial Operations
Dependensi: IMP-006–007. Modul: M18 M19 M20.

| CP | IMP | Pekerjaan | Status |
| --- | --- | --- | --- |
| CP-079 | IMP-008 | Branch Fee Configuration | DONE |
| CP-080 | IMP-008 | Sales Fee Configuration | DONE |
| CP-081 | IMP-008 | Progressive Fee Engine | DONE |
| CP-082 | IMP-008 | Fee Versioning | DONE |
| CP-083 | IMP-008 | Daily Fee Calculation | DONE |
| CP-084 | IMP-008 | Fee Finalization | DONE |
| CP-085 | IMP-008 | Fee Accumulation | DONE |
| CP-086 | IMP-008 | Sales Fee Withdrawal | DONE |
| CP-087 | IMP-008 | Branch Fee Payment | DONE |
| CP-088 | IMP-008 | Fee Correction & Adjustment | DONE |
| CP-089 | IMP-008 | BIOP Category Management | DONE |
| CP-090 | IMP-008 | BIOP Recording | DONE |
| CP-091 | IMP-008 | BIOP Verification | DONE |
| CP-092 | IMP-008 | BIOP Reimbursement | DONE |
| CP-093 | IMP-008 | Cash & Bank Accounts | DONE |
| CP-094 | IMP-008 | Opening Balance | DONE |
| CP-095 | IMP-008 | Sales Daily Remittance | DONE |
| CP-096 | IMP-008 | Branch Remittance to Central | DONE |
| CP-097 | IMP-008 | Remittance Allocation | DONE |
| CP-098 | IMP-008 | Financial Reconciliation | DONE |
| CP-099 | IMP-008 | Financial Movement History | DONE |
| CP-100 | IMP-008 | Financial Operations Reporting | DONE |

**Acceptance:** Fee independen, harian, versioned; payout tanpa duplikasi, BIOP dan setoran/reimbursement sesuai aturan.

## IMP-009 — Return, Reporting & Notification
Dependensi: IMP-004–008. Modul: M21 M22 M23.

| CP | IMP | Pekerjaan | Status |
| --- | --- | --- | --- |
| CP-101 | IMP-009 | Return Request | DONE |
| CP-102 | IMP-009 | Return Verification | DONE |
| CP-103 | IMP-009 | Product Exchange | DONE |
| CP-104 | IMP-009 | Return History | DONE |
| CP-105 | IMP-009 | Central Executive Dashboard | DONE |
| CP-106 | IMP-009 | Branch Owner Dashboard | DONE |
| CP-107 | IMP-009 | Admin & Finance Dashboard | DONE |
| CP-108 | IMP-009 | Warehouse Dashboard | DONE |
| CP-109 | IMP-009 | Sales Performance Dashboard | DONE |
| CP-110 | IMP-009 | Mitra Dashboard | DONE |
| CP-111 | IMP-009 | Report Filtering & Aggregation | DONE |
| CP-112 | IMP-009 | Excel Export | DONE |
| CP-113 | IMP-009 | Internal Notification Center | DONE |
| CP-114 | IMP-009 | FCM Integration | DONE |
| CP-115 | IMP-009 | APNs Integration | DONE |
| CP-116 | IMP-009 | Central & Branch Announcements | DONE |

**Acceptance:** Retur tukar saja; enam dashboard sesuai desain; Excel; internal/push scoped.

## IMP-010 — Offline First Integration
Dependensi: IMP-003–009. Modul: M24.

| CP | IMP | Pekerjaan | Status |
| --- | --- | --- | --- |
| CP-117 | IMP-010 | SQLite Local Database | DONE |
| CP-118 | IMP-010 | Offline Master Data Cache | DONE |
| CP-119 | IMP-010 | Offline Customer Management | DONE |
| CP-120 | IMP-010 | Offline Sales Transaction | DONE |
| CP-121 | IMP-010 | Offline Manifest | DONE |
| CP-122 | IMP-010 | Offline GPS & Visit Recording | DONE |
| CP-123 | IMP-010 | Offline BIOP & Return | DONE |
| CP-124 | IMP-010 | Local Outbox | DONE |
| CP-125 | IMP-010 | Synchronization Engine | DONE |
| CP-126 | IMP-010 | Idempotency Protection | DONE |
| CP-127 | IMP-010 | Retry & Recovery | DONE |
| CP-128 | IMP-010 | Conflict Resolution | DONE |
| CP-129 | IMP-010 | Offline Photo Synchronization | DONE |
| CP-130 | IMP-010 | Synchronization After Closing | DONE |
| CP-131 | IMP-010 | Offline Security & Data Protection | DONE |

**Acceptance:** Fondasi offline sejak awal; cache, outbox, retry, idempotency, konflik, data terlambat.

## IMP-011 — Universal Application Acceptance
Dependensi: IMP-001–010. Modul: Seluruh modul sesuai role.

| CP | IMP | Pekerjaan | Status |
| --- | --- | --- | --- |
| CP-132 | IMP-011 | Universal Web Functional Alignment | DONE |
| CP-133 | IMP-011 | Universal Android Functional Alignment | DONE |
| CP-134 | IMP-011 | Universal iOS Functional Alignment | DONE |
| CP-135 | IMP-011 | Light Mode Alignment | DONE |
| CP-136 | IMP-011 | Dark Mode Alignment | DONE |
| CP-137 | IMP-011 | Responsive Layout | DONE |
| CP-138 | IMP-011 | Visual Design Lock Verification | DONE |
| CP-139 | IMP-011 | Camera, Gallery & GPS | DONE |
| CP-140 | IMP-011 | Biometric Authentication | DONE |
| CP-141 | IMP-011 | Mobile Permission Management | DONE |
| CP-142 | IMP-011 | Mobile Background & Foreground | DONE |
| CP-143 | IMP-011 | Android APK & AAB Build | DONE |
| CP-144 | IMP-011 | iOS Build & Signing | DONE |
| CP-145 | IMP-011 | Cross-platform Functional Acceptance | DONE |

**Technical completion:** implementation, source/action/permission mapping, responsive/theme code and Web/Android/iOS builds. Functional, visual, device and signing acceptance is tracked separately for Owner; it does not block technical DONE.

## IMP-012 — Production Readiness
Dependensi: IMP-001–011. Modul: M25 dan semua modul.

| CP | IMP | Pekerjaan | Status |
| --- | --- | --- | --- |
| CP-146 | IMP-012 | System Configuration | DONE |
| CP-147 | IMP-012 | Security Hardening | DONE |
| CP-148 | IMP-012 | Database Integrity Verification | DONE |
| CP-149 | IMP-012 | API Contract Verification | DONE |
| CP-150 | IMP-012 | Performance Optimization | DONE |
| CP-151 | IMP-012 | Production Docker Compose | DONE |
| CP-152 | IMP-012 | Nginx & HTTPS Configuration | DONE |
| CP-153 | IMP-012 | Persistent Storage | DONE |
| CP-154 | IMP-012 | Automatic Internal Backup | DONE |
| CP-155 | IMP-012 | Backup Verification | DONE |
| CP-156 | IMP-012 | Restore Verification | DONE |
| CP-157 | IMP-012 | Monitoring & Health Check | DONE |
| CP-158 | IMP-012 | Deployment & Rollback Procedures | DONE |
| CP-159 | IMP-012 | Technical Documentation | DONE |
| CP-160 | IMP-012 | User Manual 7 Role | DONE |
| CP-161 | IMP-012 | Functional UI Action Map and Final Acceptance Evidence | DONE |
| CP-162 | IMP-012 | Technical Completion and Production Readiness Review | DONE |

**Technical completion:** schema/contract/security/configuration/docs and build checks complete. Owner acceptance and VG-040 remain separate; no production deployment is authorized by this plan.

## Catatan dependensi lintas modul
Offline dan idempotency dibangun sejak foundation/modul terkait; IMP-010 integrasi akhir. Fee finalisasi terkait closing, setoran, BIOP; interface lintas modul harus disiapkan sebelum acceptance IMP-007, bukan memalsukan kelulusan sebelum IMP-008 terintegrasi. DDL dan kontrak API harus diverifikasi saat desain teknis awal dan kembali pada CP-148–149. KMSITRouting diverifikasi read-only melalui VPS `ssh kmsit` sebelum integrasi.
