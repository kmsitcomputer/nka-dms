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
`MANIFEST.json` mencatat file; `SHA256SUMS.txt` untuk verifikasi isi (kecuali file checksum itu sendiri). Semua aset asli terdaftar dalam ASSET-REGISTRY.csv. Regenerasi keduanya dilakukan dengan `python3 scripts/audit/sync-doc-manifest.py`, bukan diedit manual.

## Sumber kebenaran status

`13-AUDIT-VERIFICATION/EXECUTION-CHECKPOINT-STATUS.csv` adalah satu-satunya sumber kebenaran untuk status checkpoint, sesuai ketentuan Owner. Register lain wajib tunduk padanya:

- Status pada `08-IMPLEMENTATION/162-CHECKPOINTS.csv` **diturunkan** darinya oleh `python3 scripts/audit/sync-plan-status-from-truth.py`. Kolom Status file rencana tidak boleh diketik manual.
- Gate (`09-TESTING-ACCEPTANCE/40-VERIFICATION-GATES.csv`) dan temuan (`TECHNICAL-FINDING-REGISTER.md`) tidak boleh mengklaim **lebih** daripada checkpoint yang dipetanya.
- Gate atau temuan boleh **lebih ketat** daripada checkpointnya, asalkan barisnya mencatat alasan dengan marker `Owner-input blocker:` atau `Mapping corrected:`. Tanpa alasan tertulis, itu dianggap kontradiksi.
- Kolom `blocker` pada checkpoint yang sudah DONE bukan pembatalan status: ia menunjuk temuan yang masih terbuka.
- `VG-040` (Final Owner Acceptance) hanya Owner yang boleh memberi buktinya; alat penyelarasan tidak menyentuh baris itu.

Pemeriksa otomatis: `python3 scripts/audit/reconcile-registers.py` (keluar dengan kode 0 bila tidak ada kontradiksi; laporan di `13-AUDIT-VERIFICATION/REGISTER-CONSISTENCY-REPORT.md`). Jalankan ini sebelum mengutip angka kemajuan dari dokumen mana pun.

## Referensi keputusan konsolidasi

`01-BUSINESS/NKA-LOCKED-DECISION-REGISTER.md` adalah register pendukung konsolidasi keputusan yang diberikan pada NKA-DOC-SOURCE-001; bukan transkrip verbatim atau pengganti sumber persetujuan Owner. Gunakan bersama Business Requirements, GAP register dan baseline arsitektur/UI yang ada.
