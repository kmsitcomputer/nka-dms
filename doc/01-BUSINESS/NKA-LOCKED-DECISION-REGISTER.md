# NKA-LOCKED-DECISION-REGISTER — Konsolidasi Keputusan NKA

**Status sumber:** Dokumen ini merupakan konsolidasi keputusan dari pembahasan NKA yang diberikan sebagai register pendukung pada instruksi NKA-DOC-SOURCE-001. Dokumen ini **bukan transkrip verbatim persetujuan Owner** dan tidak menggantikan dokumen baseline existing. Jika sumber persetujuan primer tidak tersedia, keberadaannya dicatat sebagai evidence gap.

**Aturan penggunaan:** Pertahankan rincian existing yang lebih lengkap. Keputusan GAP yang lebih lama dan telah diganti menggunakan keputusan terakhir yang ditandai di GAP register existing, termasuk GAP-026A → GAP-042, GAP-029A → GAP-041, dan keputusan batas wilayah awal → GAP-048/049. Register ini tidak menambah keputusan bisnis, teknologi, desain atau scope.

## 1. Register keputusan GAP-001–064

| ID | Keputusan yang dipertahankan |
|---|---|
| GAP-001 | Penjualan menggunakan Canvassing dan Taking Order. |
| GAP-002 | Pengadaan barang dapat dilakukan oleh Pusat maupun Cabang langsung dari supplier. Pusat dapat mendistribusikan barang ke Cabang. |
| GAP-003 | Pembayaran tunai atau transfer bank. Penjualan wajib lunas, tanpa kredit, tempo atau cicilan pelanggan. |
| GAP-004 | Stok Cabang berkurang ketika transaksi penjualan aktual terjadi, bukan ketika order dibuat atau closing dilakukan. |
| GAP-005 | Sales tidak memiliki persediaan atau gudang virtual tersendiri. |
| GAP-006 | Sales melakukan pengantaran langsung. Tidak ada role kurir terpisah. |
| GAP-007 | Sales menerima dan mencatat retur pelanggan untuk proses penukaran. |
| GAP-008 | Retur berupa penukaran barang, bukan refund atau pembatalan penjualan. Tidak mengurangi omzet dan fee. |
| GAP-009 | Fee dibulatkan ke Rupiah terdekat menggunakan half-up setelah perhitungan fee harian selesai. |
| GAP-010 | Fee resmi ditetapkan setelah finalisasi harian. |
| GAP-011 | Fee Cabang dan Fee Sales menggunakan mekanisme progresif yang sama, dengan konfigurasi nominal masing-masing oleh Pusat. |
| GAP-012 | Pusat membayar Fee Cabang dan Fee Sales secara independen. Periode pencairan fleksibel. |
| GAP-013 | Tidak ada HPP, harga pokok pembelian atau valuasi persediaan. |
| GAP-014 | Tidak ada diskon, promosi, voucher atau negosiasi harga. |
| GAP-015 | Tidak ada piutang pelanggan. |
| GAP-016 | Tidak ada penagihan kredit pelanggan. Setoran Sales tetap wajib. |
| GAP-017 | Sales dapat memperbarui informasi seluruh pelanggan dalam Cabang yang sama. |
| GAP-018 | Tidak ada transfer barang atau dana antar-Cabang. |
| GAP-019 | Admin dapat melakukan koreksi transaksi setelah finalisasi tanpa persetujuan Pusat, dengan alasan dan audit trail. |
| GAP-020 | Sales dapat mengubah transaksi miliknya sebelum finalisasi. Perubahan transaksi terverifikasi mewajibkan verifikasi ulang. |
| GAP-021 | Sales menggunakan Offline First dengan SQLite dan sinkronisasi. |
| GAP-022 | Tidak ada modul perpajakan dalam aplikasi. |
| GAP-023 | Stok awal Pusat dan Cabang dapat dimasukkan manual atau melalui Excel dalam Karton dan PCS. |
| GAP-024 | Financial Operations Management, bukan sistem akuntansi lengkap. |
| GAP-025 | Manajemen karyawan dasar tanpa payroll, absensi karyawan, cuti, lembur atau BPJS. |
| GAP-026 | Mitra dapat memesan melalui aplikasi. Order menjadi penjualan aktual setelah direalisasikan Sales saat kunjungan. |
| GAP-027 | Validasi GPS berupa peringatan, bukan pemblokiran. Alasan wajib ketika berada di luar radius validasi. |
| GAP-028 | Infrastruktur mengikuti Technology Stack Lock dan keputusan GAP-062. |
| GAP-029 | BIOP dicatat, diverifikasi dan diperhitungkan dalam setoran tanpa mengurangi omzet maupun fee. |
| GAP-030 | Fungsi Admin dan Finance Cabang digabung dalam satu role Admin. |
| GAP-031 | Owner Cabang dapat merangkap Admin. |
| GAP-032 | Owner atau Admin dapat merangkap Gudang. Role Gudang tersendiri bersifat opsional. |
| GAP-033 | Sales Manifest merupakan pencatatan barang bawaan Sales, bukan persediaan terpisah dan bukan mutasi stok. |
| GAP-034 | Stock opname Pusat dan Cabang, dengan penyesuaian berdasarkan hasil verifikasi dan alasan selisih. |
| GAP-035 | Penanganan barang rusak, hilang dan kedaluwarsa secara sederhana, tanpa batch, FEFO atau sistem expiry tracking. |
| GAP-036 | Distribusi Pusat ke Cabang melalui permintaan Cabang atau inisiatif Pusat, surat jalan dan konfirmasi penerimaan aktual. |
| GAP-037 | Penerimaan barang supplier berdasarkan kuantitas, tanpa HPP, nominal pembelian atau hutang supplier. |
| GAP-038 | Kewajiban setoran Cabang kepada Pusat berasal dari omzet dikurangi BIOP terverifikasi dan Fee Sales yang telah dibayarkan. Fee Cabang dibayarkan terpisah oleh Pusat. |
| GAP-039 | Setoran Cabang kepada Pusat fleksibel, dapat dilakukan sebagian dan kewajiban yang belum disetor tetap terakumulasi. |
| GAP-040 | Setoran Sales kepada Cabang wajib diselesaikan setiap hari dan diverifikasi Admin. |
| GAP-041 | Kekurangan dana BIOP dapat diganti Admin pada hari yang sama atau dicatat sebagai kewajiban Cabang kepada Sales. |
| GAP-042 | Seluruh penjualan aktual, termasuk realisasi order Mitra, menghasilkan Fee Sales dan Fee Cabang. |
| GAP-043 | Registrasi pelanggan dilakukan Sales atau Admin yang berwenang. Tidak ada registrasi publik mandiri. |
| GAP-044 | Order Mitra dapat ditugaskan Admin atau diambil Sales dalam Cabang yang sama, tanpa penanganan ganda. |
| GAP-045 | Tidak ada nota digital, invoice, pencetakan nota atau pengiriman nota melalui WhatsApp. Sales menggunakan nota fisik tulisan tangan. |
| GAP-046 | Nomor nota fisik tidak diwajibkan. Foto nota bersifat opsional. |
| GAP-047 | Foto nota dan bukti transfer bersifat opsional. Verifikasi Admin dan finalisasi tetap wajib. |
| GAP-048 | Tidak ada pembatasan geografis wilayah operasional dalam aplikasi, mengikuti keputusan terakhir Owner. |
| GAP-049 | Tidak ada pembatasan wilayah eksklusif Cabang berdasarkan wilayah administratif. Isolasi data berdasarkan Cabang tetap berlaku. |
| GAP-050 | Pusat dapat memindahkan pelanggan antar-Cabang tanpa registrasi ulang. Histori transaksi tetap berada pada Cabang asal. |
| GAP-051 | Master produk dikelola Pusat dan digunakan seluruh Cabang. Persediaan masing-masing Cabang tetap terpisah. |
| GAP-052 | Harga ditetapkan Pusat, dapat berlaku langsung atau terjadwal. Histori harga transaksi tidak berubah. |
| GAP-053 | Tarif fee ditetapkan Pusat, berlaku berdasarkan versi dan tanggal efektif awal hari, tanpa perubahan retroaktif. |
| GAP-054 | Dashboard dan laporan sesuai role, Cabang, periode dan kewenangan masing-masing, termasuk ekspor Excel. |
| GAP-055 | Konflik transaksi offline tidak boleh menyebabkan transaksi lapangan hilang. Konflik stok ditangani Admin sebelum finalisasi. |
| GAP-056 | Seluruh role memiliki akses Web, Android dan iOS. |
| GAP-057 | Satu aplikasi Web universal dan satu aplikasi mobile universal untuk seluruh role. |
| GAP-058 | Login universal tanpa memilih Cabang atau role sebelum login. Sistem menentukan akses berdasarkan akun dan penempatan. |
| GAP-059 | Notifikasi internal serta push notification Android dan iOS. |
| GAP-060 | RBAC, isolasi data Cabang, keamanan sesi, audit trail, backup dan restore. |
| GAP-061 | Pengelolaan akun, karyawan, penempatan, aktivasi, deaktivasi dan multi-role sesuai kewenangan yang ditetapkan. |
| GAP-062 | Technology Stack dan Deployment Architecture mengikuti baseline terkunci. |
| GAP-063 | Profil Cabang lengkap dengan alamat, koordinat, kontak, foto dan rekening. Owner/Admin dapat memperbarui profil Cabang sendiri sesuai kewenangan. |
| GAP-064 | Cabang dapat memiliki identitas lokal tambahan. Identitas resmi NKA tetap dikendalikan Pusat. |

Register GAP existing di `02-GAP-REVIEW/GAP-REGISTER.csv` dan `NKA-GAP-001-064.md` tetap menjadi baseline rinci; tabel ini adalah referensi konsolidasi pendukung, bukan pengganti.

## 2. Ketentuan bisnis lintas modul yang tersedia

### Organisasi

- Satu perusahaan Niaga Kita Abadi dengan banyak Cabang.
- Enam role: Pusat, Owner Cabang, Admin, Gudang, Sales dan Mitra.
- Setiap Cabang memiliki persediaan, pelanggan dan kegiatan operasional sendiri.
- Multi-role mengikuti kewenangan yang tercatat.
- Tidak ada pembatasan wilayah geografis operasional.

### Produk dan harga

- Produk menggunakan satuan Karton dan PCS; konversi PCS per Karton ditentukan masing-masing SKU.
- Harga Karton dan PCS ditetapkan Pusat; Cabang dan Sales tidak dapat mengubah harga.
- Penyimpanan kuantitas canonical menggunakan PCS.
- Laporan kuantitas fisik menggunakan Karton utuh dan sisa PCS per SKU. PCS dari SKU berbeda tidak digabung menjadi Karton fisik.
- Tidak ada HPP, diskon, promo atau bonus produk.

### Fee

- Fee Sales dan Fee Cabang dihitung terpisah; tarif berupa nominal Rupiah, bukan persentase.
- Pusat menetapkan nominal Fee Cabang per cabang dan nominal Fee Sales melalui kebijakan cabang dengan override individual per Sales; override individual hanya berlaku untuk Sales aktif pada cabang yang sama.
- Perhitungan menggunakan volume penjualan aktual harian dengan tarif progresif bertingkat.
- PCS diperhitungkan proporsional menggunakan konversi masing-masing SKU. Pecahan ekuivalen Karton hanya untuk hitung fee, bukan laporan volume fisik.
- Tarif setiap tingkat hanya berlaku pada volume dalam tingkat itu.
- Pembulatan half-up ke Rupiah dilakukan sekali pada hasil fee harian.
- Fee mingguan, bulanan dan tahunan merupakan akumulasi fee harian.
- Fee resmi berdasarkan transaksi lunas, terverifikasi dan difinalisasi.
- Fee Sales yang belum dicairkan tetap terakumulasi; pencairan dapat harian, mingguan atau bulanan.
- Fee Cabang tidak dikurangi Fee Sales. Penukaran barang tidak mengubah fee.
- Koreksi historis mempertahankan histori dan menyesuaikan selisih fee.
- Contoh nominal di dokumen lain tidak menjadi tarif resmi.

### Persediaan dan manifest

- Pusat dan Cabang dapat menerima barang supplier.
- Distribusi Pusat mengurangi stok Pusat saat pengiriman. Stok Cabang bertambah berdasarkan penerimaan aktual.
- Barang bawaan Sales dicatat dalam manifest. Membawa atau mengembalikan barang manifest tidak memutasi stok.
- Stok Cabang berkurang pada penjualan aktual.
- Stock opname memperhitungkan barang yang masih dibawa Sales.
- Penyesuaian stok tidak menghasilkan omzet atau fee.

### Pelanggan dan Sales

- Data pelanggan wajib mencakup nama, alamat lengkap, nomor telepon, koordinat GPS dan foto.
- Pelanggan terdaftar pada Cabang, bukan dimiliki Sales tertentu.
- Sales dalam Cabang yang sama dapat melihat, melayani dan memperbarui pelanggan Cabang tersebut.
- Sales hanya dapat mengakses/mengubah transaksi miliknya sesuai ketentuan dan hanya melihat laporan penjualan serta fee miliknya.
- Pusat dapat memindahkan pelanggan antar-Cabang tanpa registrasi ulang. Histori sebelum pemindahan tetap pada Cabang asal; transaksi baru mengikuti Cabang tujuan.

### Rute dan kunjungan

- Rute berdasarkan pelanggan dan koordinat; multi-stop optimization, pengurutan titik manual, rute tersimpan/pakai ulang dan jadwal kunjungan berulang.
- Navigasi mobil dan motor, jarak/waktu, GPS navigation, check-in/check-out dan histori kunjungan dengan/tanpa penjualan.
- GPS di luar radius menghasilkan peringatan dan alasan wajib; radius aktual dikonfigurasi Pusat sesuai baseline yang tersedia.
- KMSITRouting adalah layanan routing dengan cakupan awal Bandung Raya. Cakupan routing tidak membatasi wilayah bisnis.
- Seluruh routing jalan NKA-DMS menggunakan KMSITRouting untuk mendapatkan rute dan geometri; Web, Android, dan iOS mengaksesnya melalui backend NKA-DMS. Keputusan ini dicatat agar tidak tergantikan oleh endpoint/provider lain saat pemulihan gangguan koneksi.
- Manual fallback di luar cakupan merupakan rincian yang tercatat pada Business Requirements existing.
- Tidak mengganti KMSITRouting atau membuat routing engine terpisah untuk NKA.

### Penjualan, closing dan Mitra

- Penjualan menggunakan Canvassing dan Taking Order; order bukan transaksi penjualan aktual.
- Pelanggan harus terdaftar; pembayaran aktual lunas melalui tunai atau transfer.
- Sales dapat mengubah transaksi sendiri sebelum finalisasi; perubahan setelah verifikasi memerlukan verifikasi ulang.
- Admin memverifikasi dan memfinalisasi harian. Sales tidak dapat mengubah transaksi setelah finalisasi.
- Admin dapat mengoreksi transaksi final dengan alasan dan audit trail. Koreksi historis mempertahankan tanggal transaksi asal dan histori perubahan.
- Tidak ada penghapusan permanen transaksi final.
- Akun Mitra terhubung ke pelanggan terdaftar. Katalog, harga, keranjang, order, status, histori, beli lagi dan retur mengikuti baseline UI/GAP.
- Order Mitra ditugaskan Admin atau diambil Sales Cabang yang sama; tidak ditangani ganda. Stok/fee berubah setelah order direalisasikan sebagai penjualan aktual lunas.
- Tidak ada payment gateway, deposit, promo, kredit atau invoice digital.

### BIOP dan keuangan

- Kategori BIOP dikelola Pusat; BIOP dicatat dan diverifikasi. Bukti foto opsional.
- BIOP tidak mengurangi omzet atau fee; BIOP terverifikasi diperhitungkan dalam setoran.
- Kekurangan BIOP dapat diganti pada hari yang sama atau menjadi kewajiban Cabang kepada Sales; reimbursement tidak boleh ganda.
- Setoran Sales kepada Cabang selesai setiap hari. Setoran Cabang kepada Pusat fleksibel.
- Kewajiban Cabang ke Pusat = omzet dikurangi BIOP terverifikasi dan Fee Sales yang telah dibayarkan. Fee Cabang dibayar terpisah; fee Sales belum dibayar tidak menjadi pengurang setoran.
- Pencatatan mencakup kas/bank, saldo awal, mutasi, setoran dan rekonsiliasi.
- Tidak ada general ledger, COA, neraca, laporan laba rugi formal, HPP atau perpajakan.

### Offline First

- SQLite untuk operasional Sales offline; cache pelanggan, produk, harga dan rute.
- Pencatatan transaksi, pelanggan, kunjungan, manifest, BIOP, retur dan bukti foto sesuai cakupan offline yang tercatat.
- Sinkronisasi memakai retry dan idempotency. Konflik tidak boleh menghilangkan transaksi aktual.
- Konflik stok ditangani Admin sebelum finalisasi; sinkronisasi terlambat menjaga histori dan menggunakan mekanisme koreksi yang tercatat.
- Detail teknis yang tidak ditetapkan tetap mengikuti checkpoint dan technical finding terkait.

## 3. Register 25 modul bisnis terkunci

| ID | Modul |
|---|---|
| M01 | Company Management |
| M02 | Branch Management |
| M03 | User & Employee Management |
| M04 | Authentication & RBAC |
| M05 | Product Management |
| M06 | Pricing Management |
| M07 | Supplier Management |
| M08 | Goods Receiving |
| M09 | Central Distribution |
| M10 | Inventory Management |
| M11 | Stock Opname & Adjustment |
| M12 | Sales Manifest |
| M13 | Customer Management |
| M14 | Sales Route & Visit Management |
| M15 | Sales Transaction Management |
| M16 | Mitra Order Management |
| M17 | Transaction Verification & Daily Closing |
| M18 | Fee Management |
| M19 | BIOP Management |
| M20 | Financial Operations |
| M21 | Return & Exchange |
| M22 | Dashboard & Reporting |
| M23 | Notification Management |
| M24 | Offline Synchronization |
| M25 | System Configuration, Audit & Backup |

## 4. Technology Stack Lock

Stack tetap sebagaimana tercatat dalam NKA-FSA-001 dan GAP-062: Go modular monolith; React, TypeScript, Vite; React Native, Expo; PostgreSQL, PostGIS; SQLite; Redis; Asynq; MapLibre, OpenStreetMap; KMSITRouting; REST/OpenAPI; FCM/APNs; Nginx; Docker Compose; GitHub; single VPS untuk deployment awal; penyimpanan file lokal VPS; backup database, media dan konfigurasi internal pada VPS yang sama. Rincian library/arsitektur mengikuti NKA-FSA-001. Register ini tidak menambah atau mengganti teknologi.

## 5. Visual Design Lock

Delapan aset sumber yang terkunci: logo resmi Niaga Kita Abadi; papan referensi pilihan Owner; mockup Pusat; Owner/Pemilik Cabang; Admin; Gudang; Sales; Mitra. Path, file ID yang direkam, dimensi, mode dan hash tercantum pada `07-VISUAL-ASSETS/ASSET-REGISTRY.csv`.

Identitas: **NIAGA KITA ABADI**; **DISTRIBUSI & PERDAGANGAN**; motto **“Dari Kita, Oleh Kita dan Untuk Kita”**.

Gaya terkunci: Modern Enterprise Premium; Liquid Glass; Emerald Green, Metallic Gold dan Orange; ikon full-color; sidebar/header dan gradient cards sesuai desain terkunci; Web dan mobile; Light Mode dan Dark Mode.

| Role | Konsep |
|---|---|
| Pusat | Executive Command Center |
| Owner Cabang | Business Performance Center |
| Admin | Financial Operations Workspace |
| Gudang | Smart Inventory Workspace |
| Sales | Field Sales & Navigation Experience |
| Mitra | Premium B2B Shopping Experience |

Menu, formulir, angka, informasi dan fungsi mengikuti keputusan bisnis. Teks/angka/fungsi ilustratif pada mockup bukan requirement. Tidak ada perubahan pada aset raster.

## 6. Functional UI Specification

Kelompok existing dipertahankan: FS-UI-001 Universal Login & Navigation; FS-UI-002 Pusat; FS-UI-003 Owner Cabang; FS-UI-004 Admin & Finance; FS-UI-005 Gudang; FS-UI-006 Sales; FS-UI-007 Mitra; FS-UI-008 Offline First; FS-UI-009 Notification; FS-UI-010 Responsive & Platform Consistency. Rincian menu dan fungsi yang tersedia tetap di `06-UIUX/FS-UI-001-010.md`. Pemetaan per halaman, field, tindakan, endpoint dan permission hanya dapat diperluas saat ada sumber requirement aksi yang sah; register ini tidak menetapkan akses/fungsi tambahan.

## 7. Implementation Plan Lock

| IMP | Ruang lingkup | Checkpoint |
|---|---|---|
| IMP-001 | Foundation | CP-001–010 |
| IMP-002 | Organization | CP-011–020 |
| IMP-003 | Product & Pricing | CP-021–028 |
| IMP-004 | Inventory | CP-029–040 |
| IMP-005 | Sales Force | CP-041–054 |
| IMP-006 | Sales & Mitra | CP-055–069 |
| IMP-007 | Verification & Closing | CP-070–078 |
| IMP-008 | Financial Operations | CP-079–100 |
| IMP-009 | Return, Reporting & Notification | CP-101–116 |
| IMP-010 | Offline Synchronization | CP-117–131 |
| IMP-011 | Universal Platform Acceptance | CP-132–145 |
| IMP-012 | Production Readiness | CP-146–162 |

Nama resmi, dependensi dan rincian CP tunduk pada `08-IMPLEMENTATION/NKA-IMP-001.md` serta `162-CHECKPOINTS.csv`. Semua 12 IMP dilaksanakan dalam satu putaran terintegrasi dengan satu Human Stage Gate di akhir; tidak ada persetujuan Owner per IMP. Deployment production memerlukan otorisasi terpisah. Status CP tetap `NOT STARTED` dan 40 gate acceptance tetap `NOT RUN` sampai implementasi yang diotorisasi.

## 8. Technical Finding Register

| ID | Temuan |
|---|---|
| FAV-T01 | Coverage KMSITRouting |
| FAV-T02 | Kontrak optimizer multi-stop |
| FAV-T03 | Konflik stok offline |
| FAV-T04 | Sinkronisasi setelah closing |
| FAV-T05 | Pencegahan pembayaran fee ganda |
| FAV-T06 | Pencegahan BIOP ganda |
| FAV-T07 | Koreksi dan rekonsiliasi historis |
| FAV-T08 | Pemindahan pelanggan dengan order aktif |
| FAV-T09 | Permission Registry |
| FAV-T10 | Database constraints dan API contract |
| FAV-T11 | Aset asli dan visual alignment |
| FAV-T12 | Backup dan restore |

Seluruh temuan tetap `OPEN` sampai evidence penutupan tersedia. Pengujian yang mensyaratkan implementasi dicatat sebagai pekerjaan belum dijalankan, bukan lulus/gagal.

## 9. Referensi dan evidence gap

Sumber yang dipakai untuk konsolidasi ini adalah register GAP dan baseline `doc/` yang disebut eksplisit di atas, ditambah isi register NKA-DOC-SOURCE-001 yang disampaikan sebagai konsolidasi. Sumber primer/verbatim persetujuan Owner dan daftar asli 24 gate FAV tidak tersedia dalam workspace. DDL, physical ERD, OpenAPI lengkap, permission per aksi dan spesifikasi UI rinci tidak dibuat dari asumsi; kebutuhan teknis tetap pada CP/FAV yang sudah ada. Status VPS routing dan bukti aktual hanya sebagaimana dicatat pada Technical Finding Register dan laporan audit terkait.

## 10. Keputusan Owner CP-130 — 2026-12-08

Sumber: memo Owner `NKA-DMS — IMP-010 FINAL INTEGRATED REMEDIATION & ACCEPTANCE` yang disampaikan pada sesi implementasi 2026-12-08. Keputusan late sync yang berlaku:

1. Transaksi offline yang diterima setelah closing tetap dipertahankan dan masuk antrean verifikasi Admin.
2. Tanggal transaksi dan versi harga mengikuti waktu transaksi asli.
3. Closing yang sudah final tetap tercatat dan tidak dibuka kembali.
4. Setelah Admin memverifikasi, transaksi diterapkan melalui canonical sale, pergerakan stok, koreksi final dan audit yang sudah tersedia.
5. Omzet serta fee Sales dan Cabang dikoreksi pada tanggal asal dengan versi fee efektif saat itu; fee progresif dihitung ulang untuk keseluruhan volume harian.
6. Setoran dan kewajiban historis direkonsiliasi dengan mekanisme pencatatan yang sudah tersedia. Riwayat pembayaran tidak dihapus atau diubah.
7. Pemrosesan dan pengiriman ulang idempotent: tidak boleh menggandakan transaksi atau efek finansial/stok.

Keputusan ini tidak mengubah kebijakan persetujuan, arsitektur atau scope modul.

## 11. Amendment Owner — Sales Retail dan Manifest — 2026-12-11

Sumber: `NKA-DMS — OWNER DIRECTIVE — Penambahan Role Sales Retail dan Penyempurnaan Manifest Sales`.

1. Role Sales yang telah ada tetap memakai identifier internal `SALES` dan bernama **Sales Toko** pada antarmuka. Role baru memakai identifier `SALES_RETAIL` dan terhubung dengan satu cabang.
2. Sales Retail mencatat penjualan langsung ke cabang melalui canonical sales engine, tanpa pelanggan toko. Cabang dan identitas Sales diambil dari konteks autentikasi. Harga berasal dari katalog; tidak ada harga atau keuntungan pribadi.
3. Sales Retail tidak memperoleh pelanggan, rute, kunjungan, fee pribadi, BIOP atau reimbursement. Fee pribadi Retail adalah Rp0; volume Retail tetap masuk perhitungan fee Cabang sesuai kebijakan yang sudah berlaku.
4. Sales Toko dan Retail berbagi Manifest canonical. Barang bawaan dan tambahan bukan mutasi stok. Barang terjual dihitung dari transaksi canonical yang terkait manifest dan sesuai cabang, Sales serta SKU. Sisa dihitung dari barang bawaan/tambahan dikurangi barang terjual.
5. Gudang mengonfirmasi jumlah barang kembali aktual per SKU. Selisih dicatat pada Manifest; konfirmasi barang kembali tidak mengubah stok, omzet atau fee dan bukan workflow retur pelanggan.
6. Perubahan berlaku untuk Web, Android dan iOS dengan menu/hak akses yang sesuai. Keputusan ini tidak menambah role atau fitur lain di luar amendment.

## 12. Amendment Owner — Definition of Done teknis — 2026-12-11

Sumber: [`NKA-TECHNICAL-COMPLETION-001`](../13-AUDIT-VERIFICATION/NKA-TECHNICAL-COMPLETION-001.md). Amendment ini mengatur tata kelola status implementasi; tidak mengubah keputusan bisnis pada GAP/Locked Decision Register.

1. `DONE` pada Implementation/Checkpoint Registry berarti implementasi teknis sesuai scope telah lengkap dan lolos pemeriksaan teknis yang relevan. Tidak adanya pengujian fungsional, platform, E2E, visual atau UAT Owner bukan alasan `PARTIAL`.
2. Status VG/FAV yang mengukur acceptance fungsional tetap berdasarkan evidence aktual. Build/static check bukan bukti PASS untuk gate fungsional. VG-040 tetap keputusan Owner dan dicatat terpisah dari CP-162.
3. Codex dapat melakukan source/schema/contract inspection, build, typecheck, lint, static analysis dan validasi konfigurasi yang diizinkan. Codex tidak menjalankan business workflow melalui UI/API/emulator untuk pengujian acceptance.
4. Checklist Owner disimpan di `doc/13-AUDIT-VERIFICATION/OWNER-ACCEPTANCE-CHECKLIST-001.csv`; hasil diisi oleh Owner.

## 13. Amendment Owner — Nama aplikasi mobile — 2026-12-11

Sumber: Owner directive `NKA — MOBILE APPLICATION NAMING AMENDMENT`.

1. Nama tampilan resmi aplikasi Android dan iOS adalah **Niaga Kita**. Nama ini digunakan pada launcher/home screen, metadata aplikasi, login/loading, permission prompt dan informasi aplikasi yang ditampilkan kepada pengguna.
2. Nama perusahaan tetap **Niaga Kita Abadi**. Motto tetap **“Dari Kita, Oleh Kita dan Untuk Kita”**. Logo resmi yang disetujui tidak berubah.
3. `NKA-DMS` tetap menjadi nama teknis proyek/repository. Expo slug, URL scheme, Android application ID, iOS bundle identifier, Expo project identity dan integrasi yang ada tetap dipertahankan.
4. Tetap satu aplikasi universal untuk seluruh role. Amendment ini hanya mengubah nama tampilan/metadata, bukan desain, fitur, arsitektur atau aturan bisnis.
