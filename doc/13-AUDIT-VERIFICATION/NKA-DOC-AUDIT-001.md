# NKA-DOC-AUDIT-001 — Documentation & Visual Asset Audit

- **Tanggal pemeriksaan:** 3 Desember 2026 (Asia/Jakarta)
- **Lingkup:** `doc/` pada workspace NKA-DMS; pemeriksaan read-only VPS melalui `ssh kmsit`
- **Batasan:** hanya laporan ini dibuat. Tidak ada baseline, desain, aplikasi, atau layanan VPS yang diubah. Dokumentasi konsolidasi tidak diperlakukan sebagai bukti persetujuan Owner jika sumber persetujuan asli tidak tersedia.
- **Verdict:** **BLOCKED — PARTIAL / REVIEW, implementasi belum siap dinyatakan READY.** Baseline fisik dan hitungan struktur mayoritas cocok, tetapi sumber persetujuan verbatim, kontrak dan acceptance teknis masih tidak lengkap; 12 temuan teknis tetap OPEN dan seluruh VG belum dijalankan.

## Ringkasan hasil

| Area | Status | Ringkasan evidence |
|---|---|---|
| File, manifest, checksum | PARTIAL | 35 file terdaftar cocok byte dan SHA-256 dengan `MANIFEST.json` dan `SHA256SUMS.txt`; tiga `.DS_Store` tidak terdaftar; MANIFEST sendiri tidak masuk checksum manifest list tetapi masuk checksum text. |
| GAP dan modul bisnis | PARTIAL | 64 GAP ID unik dan 25 modul unik tersedia. Dokumen sendiri menyebut BR asli bernomor serta sumber GAP/FBA lengkap tidak tersedia; konsistensi struktur tidak membuktikan kesetaraan dengan keputusan Owner verbatim. |
| Arsitektur | PARTIAL | FBA/FSA/DBA/API/FS secara ringkas konsisten pada satu organisasi multi-cabang, satu backend canonical, pelanggan/rute/penjualan, fee dan offline. DDL, OpenAPI lengkap, UI action spec dan sumber asli tidak lengkap. |
| IMP/CP/VG | PARTIAL | 12 IMP dan 162 CP unik, CP terpetakan ke IMP; 40 VG unik dan semua `NOT RUN`. Requirement traceability mencakup seluruh 64 GAP tetapi secara domain dan tidak menelusuri setiap aksi. |
| Visual asset | PARTIAL | Logo, papan Owner, 6 mockup individual terdaftar dan hash cocok. Design lock menyebut aset pendukung, tokens editable, font, komponen dan halaman terang/gelap terpisah belum tersedia. Konten ilustrasi wajib diselaraskan dalam implementasi tanpa mengubah desain. |
| FAV-T01–T12 | PARTIAL / OPEN | Seluruh 12 tercatat OPEN. Pemeriksaan VPS menambah bukti operasional terbatas untuk T01/T02; tidak menutup kebutuhan bukti bisnis/acceptance. |
| KMSITRouting | PARTIAL | SSH berhasil; gateway dan dua proses OSRM mobil/motor berjalan. Route OSRM tiga titik berhasil untuk kedua profile. API gateway path yang diuji 404; belum ada bukti endpoint gateway, cakupan Bandung Raya terukur, atau kontrak optimize multi-stop production. Tidak ada layanan diubah. |

## Temuan audit

### F-001 — Ada file workspace yang tidak tercakup oleh manifest/checksum

- **Path/baris:** `doc/MANIFEST.json:15` dan `doc/SHA256SUMS.txt:1-36`; file aktual `doc/.DS_Store`, `doc/07-VISUAL-ASSETS/.DS_Store`, `doc/07-VISUAL-ASSETS/mockups-locked/.DS_Store` (file binary, tanpa nomor baris).
- **Terkait:** manifest count 8 original assets; CP-001/002; VG-001/002.
- **Bukti aktual:** 35 path manifest masing-masing sama ukuran byte dan SHA-256 dengan isi aktual dan checksum text. Tiga `.DS_Store` ada di workspace tetapi tidak terdaftar. `MANIFEST.json` ada di checksum text (baris 35) tetapi tidak ada dalam `MANIFEST.json.files`; manifest tidak dapat memverifikasi hash dirinya sendiri.
- **Status:** PARTIAL. File yang didaftarkan integritasnya PASS; kelengkapan inventaris folder tidak PASS.

### F-002 — Bukti persetujuan Owner asli dan BR bernomor tidak tersedia dalam paket

- **Path/baris:** `doc/01-BUSINESS/NKA-BR-001.md:1-2`; `doc/01-BUSINESS/NKA-FBA-001.md:1-3`; `doc/13-AUDIT-VERIFICATION/PACKAGE-AUDIT.md:17-21`.
- **Terkait:** semua GAP-001–GAP-064, BR; FBA M01–M25.
- **Bukti aktual:** BR menyatakan “keputusan bisnis LOCKED; register BR asli bernomor lengkap tidak tersedia”; FBA menyatakan baseline logis konsolidasi. Package audit menyatakan pencarian sumber tidak menghasilkan naskah verbatim lengkap GAP/FBA/FSA/DBA/API/FS. Maka audit dapat memeriksa konsistensi internal, tidak dapat menyatakan 64 GAP atau arsitektur telah dicocokkan pada sumber persetujuan asli.
- **Status:** BLOCKED untuk verifikasi ketercakupan terhadap sumber Owner; PARTIAL untuk konsistensi internal dokumen yang tersedia.

### F-003 — Domain mapping requirement traceability tidak lengkap per aksi dan tidak menjangkau semua checkpoint

- **Path/baris:** `doc/08-IMPLEMENTATION/REQUIREMENT-TRACEABILITY.csv:1-65`; `doc/08-IMPLEMENTATION/MODULE-TRACEABILITY.csv:1-26`; `doc/08-IMPLEMENTATION/162-CHECKPOINTS.csv:1-163`.
- **Terkait:** GAP-001–GAP-064; M01–M25; IMP-001–012; CP-001–162.
- **Bukti aktual:** 64 baris GAP dan 25 baris modul. Setiap baris requirement menyebut “Domain-level mapping; detail aksi belum diverifikasi”. CP yang tercantum dalam mapping requirement mencakup 127 nomor unik; CP-028, CP-035, CP-036, CP-040 dan CP-132–CP-162 tidak dirujuk oleh requirement-to-CP map. Sebagian CP platform/governance memang tercantum dalam VG/IMP, tetapi relasi langsung GAP→CP per aksi tidak tersedia. Semua CP berstatus `NOT STARTED`.
- **Status:** PARTIAL; ID dan rentang IMP/CP tersedia, traceability aksi tidak lengkap dan bukan bukti implementasi.

### F-004 — 40 verification gates seluruhnya belum dijalankan

- **Path/baris:** `doc/09-TESTING-ACCEPTANCE/40-VERIFICATION-GATES.csv:1-41`; `doc/09-TESTING-ACCEPTANCE/NKA-UAT-001.md:1-3,5-58`.
- **Terkait:** VG-001–VG-040; CP-001–CP-162; semua GAP dan modul yang tercakup UAT.
- **Bukti aktual:** 40 ID unik; setiap baris status `NOT RUN` dan evidence “Belum ada bukti”. UAT menyebut dokumen tersebut adalah rencana, bukan hasil uji. `NKA-FAV-001.md:2` menyebut 24 rencana verification gates, berbeda dengan paket aktual 40 VG; tidak ada sumber asli untuk memastikan apakah angka 24 merupakan versi lama atau kontradiksi yang masih berlaku.
- **Status:** FAIL untuk klaim acceptance/lulus; PARTIAL untuk keberadaan rencana uji. Perbedaan angka FAV 24 vs registry 40 adalah kontradiksi dokumentasi terbuka.

### F-005 — Referensi persetujuan Visual Design Lock hanya berupa pernyataan konsolidasi

- **Path/baris:** `doc/06-UIUX/NKA-UIUX-001-DESIGN-LOCK.md:1-5`; `doc/07-VISUAL-ASSETS/README.md:1-3`; `doc/13-AUDIT-VERIFICATION/PACKAGE-AUDIT.md:24-28`.
- **Terkait:** keputusan Visual Design Lock; CP-002/010/135–138; VG-002/035; FAV-T11.
- **Bukti aktual:** Design lock menyatakan persetujuan Owner bertanggal 3 Desember 2026 10:35:53 UTC dan menunjuk papan pilihan + enam file. Aset tersebut tersedia dan checksum cocok. Namun bukti persetujuan asli/rekaman Owner tidak ikut paket; Package-Audit menyebut isi aset tetap termasuk teks ilustratif dan konsolidasi bukan salinan keputusan literal.
- **Status:** PARTIAL; keberadaan aset PASS, verifikasi independen approval Owner BLOCKED oleh ketiadaan bukti sumber.

### F-006 — Spesifikasi UI dan API tidak siap menjadi kontrak implementasi lengkap

- **Path/baris:** `doc/06-UIUX/FS-UI-001-010.md:1-3,26-35`; `doc/05-API/NKA-API-001.md:1-3,40-44`; `doc/04-DATABASE/NKA-DBA-001.md:1-2,31-48`.
- **Terkait:** FBA M01–M25; GAP-001–064; CP-010/016–019/148–149; VG-005/035/036.
- **Bukti aktual:** FS-UI menyatakan spesifikasi per halaman/form/action/API/database dan acceptance detail belum utuh. API menyatakan nama operasi hanya ringkasan, bukan URL lengkap/kontrak siap generate; OpenAPI, schema dan permission per aksi belum tersedia. DBA menyatakan DDL fisik, tabel/kolom, ERD/constraints, precision/concurrency belum tersedia. Bukti ini konsisten dengan FAV-T09/T10 yang OPEN.
- **Status:** PARTIAL untuk baseline logis; BLOCKED untuk kontrak fisik/action-level yang diminta CP/VG.

### F-007 — KMSITRouting runtime terbukti aktif sebagian, cakupan serta API gateway belum terbukti

- **Path/baris:** `doc/13-AUDIT-VERIFICATION/TECHNICAL-FINDING-REGISTER.md:5-6,18`; `doc/05-API/NKA-API-001.md:23,43-44`; `doc/01-BUSINESS/NKA-BR-001.md:13-14`; server `/opt/kmsit-routing/releases/r20261101-50b31bc/compose.prod.yml:84-156` (nomor baris dari file remote); release manifest `/opt/kmsit-routing/releases/r20261101-badef6b/release-manifest.json:1-3`.
- **Terkait:** GAP-048/049 (tidak membatasi wilayah bisnis; tidak mendukung inferensi coverage provider), M14, IMP-005, CP-048/050, VG-016/017, FAV-T01/T02.
- **Bukti aktual:** `ssh -o BatchMode=yes kmsit` berhasil ke `kmsitcomputer.com`. Unit systemd bernama `kmsitrouting` tidak tercantum/aktif, tetapi container `kmsit-routing-gateway-1`, `kmsit-routing-osrm-car-1`, `kmsit-routing-osrm-motorcycle-1` berjalan. Gateway image `kmsit-routing-gateway:rc3`, digest `sha256:b94d74626b782cd82ed321fd0ddd6ef3fa551308c7289f35dceca64020019ba3`; env runtime menyebut `DATASET_BUILD_ID=c14-20261101-0773c9b8`, URL OSRM car dan motorcycle, dan host yang dipublikasikan `routing.kmsitcomputer.com`. OSRM route request tiga koordinat di dalam container menghasilkan `code: Ok` dan dua legs untuk kedua container. Ini membuktikan route OSRM multi-titik dasar, bukan algoritme optimizer gateway. Endpoint gateway `/api/v1/routing/capabilities`, `/api/v1/routing/coverage/check`, `/healthz`, `/readyz` yang diuji melalui port lokal 8080 merespons HTTP 404; URL publik capabilities yang diuji juga 404. Tidak diuji dengan kredensial atau payload kontrak yang belum tersedia. Release config mengindikasikan dataset bernama Bandung Raya dengan kandidat “20km”; release manifest menyebut perubahan gateway “coverage bbox + max snap validation”. Tanpa polygon/hasil coverage test dan kontrak/API sukses, luas coverage Bandung Raya aktual tidak dapat ditetapkan. Port OSRM hanya jaringan internal container, bukan endpoint host langsung. Pemeriksaan tidak mengubah layanan.
- **Status:** PARTIAL. Service/profile dan route multi titik dasar PASS; endpoint routing gateway, coverage Bandung Raya dan optimasi multi-stop aplikasi BLOCKED/FAIL pada path yang diuji. Tidak cukup evidence untuk menyatakan KMSITRouting siap integrasi NKA.

### F-008 — Aset visual pendukung yang disebut baseline belum tersedia

- **Path/baris:** `doc/07-VISUAL-ASSETS/ASSET-REGISTRY.csv:1-9`; `doc/07-VISUAL-ASSETS/README.md:1-3`; `doc/06-UIUX/NKA-UIUX-001-DESIGN-LOCK.md:16-25`.
- **Terkait:** CP-002/010/135–138; VG-002/035; FAV-T11.
- **Bukti aktual:** registry berisi tepat 8 file: logo resmi, papan pilihan dan enam mockup. Metadata berkas aktual cocok (`file`: logo 1774×887 RGBA; enam PNG 1672×941 RGB; WebP referensi 1536×1024 menurut registry). Design lock menyebut icon, illustration, licensed font, final editable design tokens, editable components dan screenshot light/dark per halaman belum tersedia. Mockup berupa raster, bukan UI editable. Tidak ada file ikon/font/token terdaftar.
- **Status:** PARTIAL; 8 sumber terkunci PASS secara keberadaan dan checksum; kesiapan aset lengkap BLOCKED.

### F-009 — Isi mockup memang memuat ilustrasi yang menyimpang dari kebutuhan, tanpa koreksi aset

- **Path/baris:** `doc/06-UIUX/NKA-UIUX-001-DESIGN-LOCK.md:16-22`; sumber raster `doc/07-VISUAL-ASSETS/mockups-locked/{admin-finance,gudang,mitra,pusat,sales}/`.
- **Terkait:** GAP-001–064 sebagaimana relevan; keputusan produk/fee/stok/pelanggan; CP-135–138; VG-035; FAV-T11.
- **Bukti aktual:** Design lock secara eksplisit memerintahkan konten Mitra tanpa promo/diskon/deposit/payment gateway/invoice; Admin tanpa hutang/piutang/invoice/HPP/akses semua cabang/persen atau fee bulanan; pusat tidak menjadikan data contoh tarif resmi; Gudang tanpa FEFO/batch/expiry alert/HPP dan manifest tidak mutasi stok; Sales dengan akses pelanggan cabang/transaksi sendiri, GPS warning, order bukan penjualan. Package-Audit menyatakan mockup terkunci mempertahankan teks ilustratif yang tidak sesuai dan koreksi konten dicatat terpisah. Karena sumber harus dipertahankan, aset tidak diubah. Setiap konten implementasi perlu mengikuti FS/GAP, bukan string ilustratif yang dikecualikan oleh lock. Tidak mencatat angka spesifik raster sebagai tarif/keputusan bisnis.
- **Status:** PARTIAL; discrepancy dikenal dan dikendalikan dokumentasi, alignment hasil implementasi belum dibuktikan (VG-035 NOT RUN).

### F-010 — FAV-T01–T12 belum dapat ditutup; bukti runtime terbatas tidak memenuhi acceptance

- **Path/baris:** `doc/13-AUDIT-VERIFICATION/TECHNICAL-FINDING-REGISTER.md:3-18`; CP terkait di `doc/08-IMPLEMENTATION/162-CHECKPOINTS.csv`; VG terkait di `doc/09-TESTING-ACCEPTANCE/40-VERIFICATION-GATES.csv`.
- **Terkait:** FAV-T01..T12; IMP/CP sesuai register; VG-016, VG-005, VG-024–026, VG-030–031, VG-035–039.
- **Bukti aktual/status per temuan:**

| ID | Temuan | IMP / CP | Bukti/status audit |
|---|---|---|---|
| FAV-T01 | Coverage KMSITRouting | IMP-005 / CP-048 | Container hidup, config dataset berlabel Bandung Raya; coverage aktual tidak bisa diverifikasi tanpa hasil coverage/polygon. PARTIAL/OPEN. |
| FAV-T02 | API optimizer multi-stop | IMP-005 / CP-050 | OSRM route tiga titik berhasil untuk car/motorcycle; endpoint gateway yang diuji 404; optimasi urutan, auth/rate limit, jarak/waktu kontraktual belum terbukti. PARTIAL/OPEN. |
| FAV-T03 | Konflik stok offline | IMP-010 / CP-128 | Tidak ada hasil uji konflik/resolusi Admin. BLOCKED/OPEN. |
| FAV-T04 | Sinkronisasi setelah closing | IMP-010 / CP-130 | Tidak ada bukti koreksi terlambat serta histori. BLOCKED/OPEN. |
| FAV-T05 | Pembayaran fee ganda | IMP-008 / CP-086–088 | Tidak ada uji retry/konkurensi/payout/adjustment. BLOCKED/OPEN. |
| FAV-T06 | BIOP ganda | IMP-008 / CP-091–092 | Tidak ada uji reimbursement/setoran anti-deduksi ganda. BLOCKED/OPEN. |
| FAV-T07 | Rekonsiliasi/koreksi historis | IMP-007–008 / CP-077,098 | Tidak ada bukti dampak tanggal asal/saldo. BLOCKED/OPEN. |
| FAV-T08 | Transfer customer dengan order aktif | IMP-005–006 / CP-045,067–068 | Tidak ada bukti penanganan dan tidak ada kebijakan sumber untuk menyimpulkan hasil. BLOCKED/OPEN. |
| FAV-T09 | Permission Registry | IMP-002 / CP-016–019 | API/UI menyebut permission per aksi belum tersedia; tidak ada matriks/negative test. BLOCKED/OPEN. |
| FAV-T10 | DB constraints/API contract | IMP-012 / CP-148–149 | DDL, constraint dan OpenAPI penuh tidak tersedia. BLOCKED/OPEN. |
| FAV-T11 | Aset asli/alignment UI | IMP-001,011 / CP-002,138 | Hash 8 aset cocok; icon/token/font dan alignment UI aktual tidak tersedia/belum diterima. PARTIAL/OPEN. |
| FAV-T12 | Backup & restore | IMP-012 / CP-154–156 | Dokumen menetapkan rencana internal backup; tidak ada bukti backup dan pemulihan DB/media. BLOCKED/OPEN. |

- **Status:** PARTIAL; tidak ada temuan FAV ditutup oleh audit ini.

## Matriks keterlacakan struktur

| Sumber/objek | Jumlah | Relasi tersedia | Kekurangan/status |
|---|---:|---|---|
| GAP | 64 ID unik | GAP register → 1+ modul | PASS struktur; sumber Owner literal tidak tersedia. |
| Modul bisnis | 25 ID unik | FBA → nama modul; module traceability → IMP/CP domain | PASS struktur; mapping action-level belum tersedia. |
| IMP | 12 | IMP → dependensi, modul, jumlah dan rentang CP | PASS struktur; semua kerja belum dimulai. |
| CP | 162 ID unik | CP → IMP; VG menguji CP tertentu | PASS struktur; seluruh status NOT STARTED. |
| Requirement traceability | 64 baris | GAP → modul/IMP/CP domain | PARTIAL; hanya 127 CP distinct dirujuk, seluruh baris menandai detail aksi belum diverifikasi. |
| VG | 40 ID unik | VG → CP terkait | PASS struktur; semua NOT RUN tanpa evidence. |
| FAV | 12 ID | FAV → IMP/CP dan bukti yang diminta | OPEN semua; sebagian runtime evidence baru untuk T01/T02. |
| API | 32 domain row | Registry logis API-001–032 | PARTIAL; tidak ada kontrak lengkap, schema/method/action permission. |
| Visual sources | 8 file | asset registry → source filename/id/hash | PASS integritas file; belum cukup untuk token/ikon/font/UI editable. |

## Kontradiksi, referensi rusak, dan evidence gap

1. `NKA-FAV-001.md:2` menyebut 24 verification gates, sedangkan `40-VERIFICATION-GATES.csv` berisi VG-001–VG-040 dan manifest count 40. Status sumber/versi 24 tidak dapat ditentukan dari paket.
2. `NKA-FAV-001.md:2` dan design lock memuat klaim persetujuan Owner tetapi dokumen disebut konsolidasi, bukan salinan asli. Approval source tidak dilampirkan; status approval tidak diaudit independen.
3. `TECHNICAL-FINDING-REGISTER.md:18` menyatakan tidak ada sesi SSH berhasil dibuktikan; pemeriksaan saat audit ini berhasil melalui alias `ssh kmsit`. Pernyataan register merupakan status historis, bukan hasil audit terbaru. Perbarui status hanya pada revisi dokumen berikutnya yang diotorisasi.
4. `PACKAGE-AUDIT.md:11` menyebut SSH belum berhasil diverifikasi; audit ini memperoleh akses SSH dan bukti terbatas di F-007. Pernyataan lama tidak lagi menggambarkan hasil pemeriksaan 3 Desember 2026.
5. Tidak ada tautan Markdown eksternal/lokal rusak yang terdeteksi, tetapi referensi file native pada asset registry bersifat path-relative; persetujuan/file asal tidak dapat diperiksa dari workspace tanpa sumber aslinya.
6. KMSITRouting coverage geospatial dan kemampuan route/optimization kontraktual adalah evidence gap; nama dataset atau konfigurasi “20km candidate” tidak diperlakukan sebagai bukti luas service coverage Bandung Raya.
7. Referensi platform pada arsitektur menyebut Go, React/Vite, React Native/Expo, PostgreSQL/PostGIS, Redis, SQLite, MapLibre, OSM, FCM/APNs, Nginx, Docker Compose, Debian 13 dan GitHub (`NKA-FSA-001.md:4-14`). Dokumen menetapkan baseline tetapi tidak melampirkan sumber keputusan Owner verbatim atau bukti implementasi/compatibility. Status keselarasan sumber: PARTIAL; status aktual teknologi: belum diuji.
8. Design token, ikon/ilustrasi, font berlisensi, komponen editable, screen state light/dark dan acceptance visual aktual adalah evidence gap eksplisit (`NKA-UIUX-001-DESIGN-LOCK.md:24-25`).
9. `MANIFEST.json.counts` mencatat 8 original assets dan 12 technical findings OPEN. Hitungan cocok dengan registry, tetapi tidak menghitung tiga metadata `.DS_Store` yang tidak dimanifestkan.

## Hasil KMSITRouting read-only

- Perintah akses: `ssh -o BatchMode=yes -o ConnectTimeout=8 kmsit`; host merespons `kmsitcomputer.com`.
- Container gateway/car/motorcycle berjalan menurut `docker inspect`; dua `osrm-routed` process memakai profile dataset car dan motorcycle. Tidak ada systemd unit bernama `kmsitrouting`.
- Gateway dipublikasikan melalui `127.0.0.1:8080`; runtime env menghubungkan OSRM car dan motorcycle. Permintaan HTTP pada endpoint capabilities/coverage dan health paths yang diuji mengembalikan 404.
- Request OSRM route dengan tiga titik di dalam masing-masing container car dan motorcycle menghasilkan `code: Ok`, dua route legs dan durasi/jarak. Ini bukan bukti urutan stop dioptimalkan oleh API gateway.
- Config image menyebut dataset build `c14-20261101-0773c9b8`; file release menyebut dataset Bandung Raya dan validasi bbox/max snap. File kandidat tidak dianggap kontrak produksi atau coverage test.
- Tidak dilakukan perubahan file/config, restart, deploy, atau mutasi data.

## Verdict akhir

**BLOCKED — PARTIAL / REVIEW. Jangan menyatakan READY untuk implementasi.** Pemeriksaan dapat mengonfirmasi integritas mayoritas file baseline, hitungan ID, keberadaan delapan aset sumber, serta runtime routing tertentu. Namun verifikasi terhadap persetujuan Owner asli, cakupan konten verbatim, API/DDL/permission/UI contract, alignment implementasi dan acceptance belum dapat ditutup. Seluruh VG masih NOT RUN dan semua FAV-T01–T12 tetap OPEN. Status ini menandai bukti yang tersedia, bukan perubahan baseline atau keputusan bisnis.
