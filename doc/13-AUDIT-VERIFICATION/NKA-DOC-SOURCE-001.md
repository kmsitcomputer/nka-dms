# NKA-DOC-SOURCE-001 — Laporan Pemulihan Dokumentasi Keputusan Terkunci

- **Tanggal:** 3 Desember 2026 (Asia/Jakarta)
- **Workspace:** `nka-dms/doc/`
- **Sumber kerja:** register konsolidasi pada instruksi NKA-DOC-SOURCE-001; dokumen baseline di workspace; laporan NKA-DOC-AUDIT-001, NKA-DOC-REMED-001 dan NKA-DOC-REAUDIT-001/002; pemeriksaan read-only KMSITRouting yang sudah dicatat di Technical Finding Register.
- **Status sumber:** Register GAP pada instruksi secara eksplisit merupakan konsolidasi, bukan transkrip verbatim persetujuan Owner. Dokumen baru mempertahankan label dan batas sumber ini.
- **Verdict:** **PARTIAL — penyelesaian dokumentasi yang didukung sumber dilakukan; source approval dan kontrak teknis rinci tetap evidence gap. Implementasi belum READY.**

## Perubahan file dan dasar

| File | Tindakan | Referensi/bukti | Hasil |
|---|---|---|---|
| `doc/01-BUSINESS/NKA-LOCKED-DECISION-REGISTER.md` | Ditambahkan dokumen konsolidasi pendukung yang membawa 64 keputusan GAP dan ketentuan bisnis, 25 modul, stack, design lock, FS/UI, implementation lock serta status FAV yang terdapat dalam instruksi sumber. | Register GAP dan ketentuan bisnis pada instruksi NKA-DOC-SOURCE-001; cross-check ke `GAP-REGISTER.csv`, `NKA-GAP-001-064.md`, `NKA-BR-001.md`, `NKA-FBA-001.md`, `NKA-FSA-001.md`, `NKA-UIUX-001-DESIGN-LOCK.md`, `FS-UI-001-010.md`, `NKA-IMP-001.md`, `TECHNICAL-FINDING-REGISTER.md`. | File secara eksplisit bukan transkrip verbatim dan tidak menggantikan naskah GAP existing. Konflik versi lama diarahkan ke keputusan akhir yang sudah dicatat existing. |
| `doc/01-BUSINESS/NKA-BR-001.md` | Ditambahkan satu rujukan ke register konsolidasi dengan disclaimer bahwa ia bukan sumber approval verbatim dan tidak mengganti rincian existing. | Dokumen register baru. Isi requirement BR tidak diganti. | Rujukan silang dokumentasi. |
| `doc/08-IMPLEMENTATION/REQUIREMENT-TRACEABILITY.csv` | Ditambahkan kolom `Sumber keputusan`; setiap GAP menunjuk `NKA-LOCKED-DECISION-REGISTER.md §1` dan ID GAP terkait. | ID 64 pada GAP register dan register konsolidasi baru. | Seluruh 64 row memiliki rujukan keputusan konsolidasi eksplisit. CP, IMP, Modul, Verification gate dan Catatan existing tidak diubah dalam putaran ini. |
| `doc/README.md` | Ditambahkan indeks singkat register keputusan konsolidasi beserta batas penggunaannya. | Register baru dan disclaimer sumber. | Referensi file tersedia dari halaman indeks. |
| `doc/13-AUDIT-VERIFICATION/NKA-DOC-SOURCE-001.md` | Ditambahkan laporan hasil pekerjaan ini. | Perubahan dan pemeriksaan pada laporan ini. | Mencatat sumber, perubahan, status, dan gap. |
| `doc/MANIFEST.json` dan `doc/SHA256SUMS.txt` | Akan diperbarui sesudah seluruh file final ditulis. | Bytes dan SHA-256 aktual setiap file. | Manifest memuat semua dokumen aktual; checksum text memuat seluruh file manifest dan MANIFEST. |

**File dihapus:** tidak ada. Tidak ditemukan file yang memenuhi dasar penghapusan dalam lingkup putaran ini. Dokumen resmi, histori keputusan, evidence dan aset terkunci dipertahankan.

## Hasil pencocokan baseline

- **GAP:** register konsolidasi baru mencantumkan GAP-001–GAP-064. GAP register existing dan `NKA-GAP-001-064.md` tidak diganti atau disederhanakan. Perbedaan level detail dipertahankan: detail existing tetap ada. ID/keputusan yang telah diganti menggunakan catatan keputusan final existing, termasuk GAP-026/GAP-042, GAP-029/GAP-041 dan GAP-048/049.
- **Modul:** M01–M25 dicantumkan sama dengan `NKA-FBA-001.md` dan `MODULE-TRACEABILITY.csv`.
- **Arsitektur/stack:** konsolidasi merujuk ke FSA, DBA, API, GAP-062 dan infrastruktur. Tidak ada teknologi yang ditambah/diganti. Pernyataan arsitektur dalam register tetap ringkasan, bukan sumber primer baru.
- **Visual:** nama identitas, gaya, enam konsep role dan delapan aset konsisten dengan design lock/asset registry. Aset PNG/WebP tidak ditulis ulang, di-crop, diregenerasi atau diganti.
- **FS/UI:** daftar FS-UI-001–010 dipertahankan; register baru tidak mengklaim detail halaman/form/action lebih lengkap daripada FS existing.
- **Implementation:** 12 IMP, rentang CP-001–162, satu putaran terintegrasi dan satu Human Stage Gate akhir mengikuti instruksi sumber dan NKA-IMP-001. Tidak ada perubahan pada implementation plan atau status.
- **Verification:** 24 FAV gates tetap kelompok yang berbeda dari 40 implementation gates. Sumber primer daftar 24 gates tidak ditemukan; tidak dibuat ulang. Seluruh 40 gates tetap `NOT RUN`, CP tetap `NOT STARTED`.
- **Technical findings:** seluruh FAV-T01–T12 tetap `OPEN`.

## Traceability

Requirement traceability sekarang menghubungkan setiap ID GAP ke sumber konsolidasi melalui kolom `Sumber keputusan`; existing relationship GAP→modul→IMP→CP→gate dipertahankan. Isi kolom CP dan gate tidak diubah pada putaran ini. Penggunaan gate tetap dibatasi oleh pemetaan CP eksplisit yang sudah ada; hubungan tersebut bukan traceability per aksi atau bukti acceptance. GAP-025 tetap mempunyai evidence gap pada mapping gate penuh, sebagaimana re-audit 002.

Register baru menyediakan rujukan isi keputusan yang disampaikan dalam instruksi, bukan sumber approval verbatim. Untuk kebutuhan implementasi seperti layar, endpoint, permission per aksi, entitas fisik, constraint dan acceptance per aksi, hubungan rinci belum dapat diturunkan lengkap hanya dari register konsolidasi dan ringkasan existing.

## Detail teknis: yang dilengkapi dan yang tetap terbuka

Konten bisnis yang jelas pada register telah ditambahkan ke referensi konsolidasi: satu perusahaan/enam role, produk/harga, fee, persediaan/manifest, pelanggan/sales, rute, closing/Mitra, BIOP/keuangan dan offline. Detail ini tidak dipakai untuk mengarang struktur tabel, method/schema endpoint atau permission matrix.

| Artefak | Hasil | Alasan evidence gap |
|---|---|---|
| Database Architecture / ERD / DDL | DBA logis existing tetap menjadi sumber; ERD fisik/DDL tidak ditambahkan. | NKA-DBA-001:2,48 menyatakan tabel/kolom, physical ERD, DDL/constraint dan rincian concurrency tidak tersedia. Register sumber tidak memasok definisi fisik atau tipe/constraint. |
| API Architecture / OpenAPI | API registry arsitektur existing tetap; OpenAPI tidak dibuat. | NKA-API-001:3,40–44 menyatakan method/schema/permission per aksi/OpenAPI lengkap belum tersedia. Instruksi sumber tidak memberi kontrak request/response/auth per endpoint. |
| Role & Permission Registry | Tidak dibuat matriks grant/deny baru. | Sumber memberi scope/role dan beberapa hak spesifik, tetapi tidak memberikan katalog aksi dan permission per aksi penuh. FAV-T09/CP-016–019 tetap OPEN/NOT STARTED. |
| Functional UI Specification | FS-UI-001–010 serta menu dan fungsi existing dipertahankan dan dirujuk. | Instruksi sumber tidak menguraikan seluruh field, validasi, state, aksi, API dan permission per halaman. FS-UI-001-010.md:3 menyebut detail tersebut belum tersedia utuh. Tidak dibuat layar/aksi tambahan. |
| 24 FAV gates | Tidak direkonstruksi. | Hanya jumlah 24 disebut; daftar sumber gate tidak tersedia. |
| KMSITRouting | Hasil aktual terdahulu dipertahankan pada Technical Finding Register: gateway/OSRM hidup dan request path yang diperiksa 404, routing OSRM dasar car/motor terbukti. | Source gateway, endpoint kontraktual yang berhasil, auth/rate limit, polygon coverage Bandung Raya dan optimasi urutan multi-stop belum tersedia/terbukti. Nama dataset bukan evidence coverage. Tidak ada perubahan VPS. |
| Visual assets pendukung | Tidak ada aset baru. | Design Lock menyatakan icon, illustration, font berlisensi, editable tokens/components dan screenshot light/dark per halaman belum tersedia. |

## Integrity check dan cakupan verifikasi

Manifest dan checksum dibuat setelah seluruh perubahan dokumentasi selesai. Pemeriksaan final pada saat penulisan laporan menemukan 42 file dokumentasi tercatat dalam manifest, seluruh ukuran/hash cocok; SHA256SUMS memiliki 43 entry untuk 42 path manifest dan MANIFEST.json. Delapan aset registry cocok byte/hash; tidak ada `.DS_Store`, path terdaftar yang hilang, atau file dokumentasi tak terdaftar. ID GAP=64, modul=25, IMP=12, checkpoint=162 dan VG=40 tetap sesuai; status CP `NOT STARTED`, VG `NOT RUN`, dan FAV-T01–T12 `OPEN`. Detail dihitung ulang setelah file laporan ini ditulis dan manifest/checksum terakhir diperbarui.

## Kesimpulan

Register konsolidasi keputusan yang disampaikan Owner telah dipertahankan sebagai dokumen pendukung dengan disclaimer non-verbatim; rujukan 64 GAP ditambahkan ke matrix. Kekurangan yang memerlukan sumber primer, artefak kontrak fisik, atau hasil implementasi tidak dapat diselesaikan dengan bukti yang tersedia dan tidak direka. **Status: PARTIAL; jangan menyatakan READY.**
