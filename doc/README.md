# NKA-DOC-001 — Master Documentation & Visual Asset Package V1.0
**Niaga Kita Abadi — Distribution Management System** | 3 Desember 2026

**Status paket: KONSOLIDASI / REVIEW — belum PASS kelengkapan sumber.** Baseline desain NKA-ADL-001 telah disetujui; paket ini bukan otorisasi coding/deployment. Tidak ada perubahan bisnis, logo, desain, atau stack. Dokumen Markdown dipilih untuk penggunaan oleh AI coding agent; CSV untuk register yang dapat diperiksa mesin. Nomor asli GAP/IMP/CP/VG dipertahankan sejauh tersedia.

## Cara membaca
1. `01-BUSINESS/` dan `02-GAP-REVIEW/`: keputusan bisnis final yang tersedia. Keputusan final Owner mengalahkan versi lama dan isi contoh pada gambar.
2. `03-ARCHITECTURE/`, `04-DATABASE/`, `05-API/`: baseline arsitektur logis; tidak mengklaim DDL atau OpenAPI lengkap.
3. `06-UIUX/` dan `07-VISUAL-ASSETS/`: enam mockup individual sebelum lock, papan pilihan Owner dan logo asli, semua disalin byte-for-byte. Jangan regenerasi atau redesain. Konten mockup bukan otoritas aturan bisnis.
4. `08-IMPLEMENTATION/` dan `09-TESTING-ACCEPTANCE/`: 12 IMP, 162 CP, 40 VG, satu rangkaian implementasi; status semua pekerjaan belum dijalankan. Traceability adalah hasil pemetaan konsolidasi, bukan persetujuan bisnis baru.
5. `10-SECURITY/`, `11-DEPLOYMENT/`, `12-GOVERNANCE/`, `13-AUDIT-VERIFICATION/`: batasan, temuan, status bukti.

## Sumber dan batasan
Sumber: pembahasan NKA yang tersedia dalam percakapan ini, termasuk FAV, FDR, ADL, IMP, persetujuan Visual Design Lock 3 Desember 2026 10:35:53 UTC, dan file asli yang tersedia. Naskah asli lengkap 64 GAP, seluruh BR bernomor, SA/DBA bernomor, API detail, serta FS-UI per tindakan tidak tersedia sebagai dokumen fisik yang bisa dicocokkan kata demi kata. Register merupakan konsolidasi dari keputusan yang dapat dipulihkan, bukan transkripsi literal. Jangan isi bagian tidak diketahui dengan asumsi. DDL fisik, OpenAPI YAML lengkap, permission per tindakan, kontrak VPS KMSITRouting, aset ikon/ilustrasi terpisah, font dan design tokens final belum tersedia. Lihat audit. Tidak membuat aset pengganti, tarif, atau endpoint baru untuk menutupi kekurangan.

## Integritas
`MANIFEST.json` mencatat file; `SHA256SUMS.txt` untuk verifikasi isi (kecuali file checksum itu sendiri). Semua aset asli terdaftar dalam ASSET-REGISTRY.csv.


## Referensi keputusan konsolidasi

`01-BUSINESS/NKA-LOCKED-DECISION-REGISTER.md` adalah register pendukung konsolidasi keputusan yang diberikan pada NKA-DOC-SOURCE-001; bukan transkrip verbatim atau pengganti sumber persetujuan Owner. Gunakan bersama Business Requirements, GAP register dan baseline arsitektur/UI yang ada.
