# Master Produk Ultra Jaya

## Status implementasi — 26 SKU aktif di DEV, 26 foto terhubung

Pada 5 Desember 2026, 26 SKU Ultra Jaya ada di database DEV melalui API canonical. Semua 26 SKU kini aktif, memiliki harga PCS/karton yang valid, dan masing-masing memiliki foto pada media storage. Semua enam varian Teh Kotak dicatat sebagai 300 ml sesuai koreksi Owner; kode SKU usulan `UJ-TK-200-*` tetap tidak berubah sebagai identifier internal. Aktivasi dilakukan sesudah pemeriksaan foto, harga, dan konversi. Aktivasi tidak mengubah stok awal dan tidak membuat transaksi.

Seluruh harga PCS mengikuti keputusan Owner: harga karton ÷ isi karton, dibulatkan ke rupiah terdekat (setengah naik). Staging menyimpan nilai eksak dan nilai pembulatan untuk audit. Harga karton tetap dipertahankan tepat sesuai katalog Owner.

## Pemeriksaan DEV

- Database `nka_dms` pada service DEV diperiksa read-only sebelum perubahan. Terdapat 1 produk QA Codex yang tidak terkait Ultra Jaya; query SKU dan nama Ultra Jaya menghasilkan 0 baris.
- Tidak ditemukan duplikasi untuk 26 kode SKU usulan. Kode tersebut tetap berstatus usulan internal, bukan kode produsen.
- Ada 8 kelompok produk/ukuran sesuai listing Owner. Konversi dan harga karton dipertahankan; harga PCS dihitung dengan rumus Owner. Empat belas SKU menghasilkan pecahan rupiah dan dibulatkan ke rupiah terdekat, setengah ke atas. Staging menyimpan hasil bagi exact untuk audit.
- Snapshot database DEV dibuat sebelum mutasi dan diuji restore pada database sementara terisolasi. Tidak ada layanan production yang disentuh.
- API canonical menerima `isActive:false` saat pembuatan. Pada pemeriksaan terakhir, 26/26 SKU Ultra Jaya aktif dan 26/26 memiliki `photoFileId`; harga PCS, harga karton dan konversi terisi. Akun Mitra membaca 26 SKU dari `/api/v1/pricing/catalog`. Foto yang belum memiliki provenance sumber/lisensi tercatat terpisah dan tetap memerlukan peninjauan hak penggunaan di luar DEV.
- Nama produk menyertakan ukuran dan varian agar 26 SKU terbaca berbeda; merek dan kategori ditautkan melalui endpoint master canonical.

## Pemeriksaan sumber foto

Semua 26 SKU kini memiliki foto yang terhubung ke media storage DEV dan tampil pada katalog. Semua 26 PNG di `assets-reference/` adalah potongan listing Owner berukuran rendah dan berstatus `REFERENCE_ONLY`; tidak digunakan sebagai packshot. Empat packshot diverifikasi dari gambar resmi produsen: Ultra Milk Full Cream 125 ml, 250 ml, 1000 ml, dan Ultra Sari Kacang Ijo 250 ml. Keempatnya telah ditautkan ke media storage DEV dan checksum unduhan terautentikasi cocok dengan aset staging. Untuk 22 SKU lainnya, hubungan foto pada DEV terverifikasi, tetapi provenance sumber/lisensi individualnya belum terdokumentasi penuh; ini kekurangan provenance, bukan foto katalog kosong.

- Ultra Milk Flavour: [halaman resmi Ultra Jaya](https://www.ultrajaya.co.id/products/ultra-milk-flavour/car) dan [foto grup resmi 2026](https://www.ultrajaya.co.id/images/ultramilk_flavour_2026.png). Halaman mengonfirmasi varian 200 ml, namun gambar adalah komposisi beberapa karton/ukuran, bukan packshot individual yang dapat dipetakan aman ke semua SKU.
- Ultra Mimi Kids: [halaman resmi Ultra Jaya](https://www.ultrajaya.co.id/products/ultra-mimi/ind) dan [foto grup resmi 2026](https://www.ultrajaya.co.id/images/ultra_mimi_2026.png). Gambar memuat beberapa rasa sekaligus dan saling tumpang tindih, maka tidak dipotong menjadi aset SKU yang berpotensi memuat kemasan varian lain.
- Teh Kotak rasa: [halaman resmi Ultra Jaya](https://www.ultrajaya.co.id/products/teh-kotak-flavored-tea//ind) menjelaskan ukuran 300 ml. Owner mengoreksi bahwa kemasan yang dimaksud adalah 300 ml; nilai ini sekarang dipakai pada nama master dan dokumentasi kanonis. Listing dan CSV paket asli dipertahankan apa adanya sebagai sumber awal. Kode SKU usulan lama tetap sebagai kode internal.
- Sari Kacang Ijo: [halaman resmi Ultra Jaya](https://www.ultrajaya.co.id/products/sari-kacang-ijo//ind) menyebut 250 ml dan 150 ml. Foto grup resmi yang tersedia menunjukkan kedua ukuran, sehingga belum layak dipakai sebagai satu foto 250 ml.
- Sari Asem: foto resmi yang ditemukan berlabel “Ultra Sari Asem Asli”, sedangkan listing Owner menyebut “Sari Asem Jawa”. Identitas produk belum cukup untuk mengikatnya ke SKU tanpa konfirmasi kemasan yang tepat.

Laporan produsen resmi mendeskripsikan varian/ukuran Ultra Milk dan menampilkan beberapa foto kelompok, tetapi selain empat crop yang diverifikasi tidak cukup untuk mengikat masing-masing kemasan ke SKU/ukuran. Hasil kueri produk berlisensi pihak ketiga tidak ditemukan; gambar retail tidak digunakan. Sumber resmi tidak menyatakan lisensi reuse terpisah, jadi penggunaan aset di aplikasi DEV dicatat sebagai official source dan izin publikasi eksternal tetap perlu ditinjau pemilik aset.

Dimensi file PNG referensi Owner antara 38–64 px lebar dan 61–121 px tinggi; tidak layak untuk gambar katalog. Listing Owner JPEG 672×1005 adalah daftar produk, bukan 26 foto kemasan. Empat hasil crop yang lolos verifikasi memiliki resolusi 146×230, 155×335, 250×515, dan 260×610; tersimpan melalui media storage DEV. Izin reuse eksternal terpisah tidak tercantum oleh halaman produsen; aset hanya dipakai untuk pengujian katalog internal DEV.

## Akses kanal dan dampak

- Hak tulis master produk dan harga dimiliki Pusat; middleware API memberi `product.write` dan `pricing.write` sesuai role. Cabang memperoleh akses baca katalog tanpa kewenangan membuat atau mengubah harga.
- API master Pusat menampilkan 26 SKU; katalog jual menampilkan 26 SKU Ultra Jaya aktif. Build dan screenshot katalog dengan foto terverifikasi berhasil pada Web Pusat, Android Sales, dan iOS Simulator. Bukti terbaru alur POS Mitra Android tersimpan di `doc/13-AUDIT-VERIFICATION/evidence/codex-final/android-partner-order-pos-current-20261205.png`. Sales dapat mengunduh foto SKU aktif (HTTP 200), Cabang dapat membaca harga PCS/karton, sedangkan upload foto dan perubahan harga oleh Cabang ditolak (HTTP 403).
- Web memiliki formulir master responsif dengan metadata, satuan, harga, konversi dan tindakan CRUD; Mobile memiliki katalog aktif dengan foto dan form master native khusus Pusat. Import 26 SKU ke DEV telah diverifikasi melalui API canonical; semua 26 SKU sekarang aktif dan foto tampil pada katalog. Empat foto mempunyai bukti sumber/hash lama; 22 foto lainnya perlu pelengkapan provenance/lisensi. UI checkout Mitra Web dan Mobile menampilkan ringkasan pesanan, memakai harga karton langsung dari `price_carton` dan harga PCS dari `price_pcs`; backend menyimpan snapshot harga agar total checkout tetap sama saat pesanan direalisasikan.

## Bukti dan status CP-021–028

Evidence import, idempotensi, permission, dan guard aktivasi/penghapusan foto tersedia di `doc/13-AUDIT-VERIFICATION/evidence/codex-final/ultrajaya-dev-api-verification-20261205.json`; tangkapan layar Web, Android, dan iOS berada di direktori evidence yang sama. Image API DEV terverifikasi sebagai `sha256:58725d3ccdc588c99cb61c02b0605f3d5550eb950c5001050b33c2d8d5c65487`; image Web DEV terverifikasi sebagai `sha256:79714f4f4b08e6f5c16f08910034e6094c583485e3c7b3771e5a817cc187e342`; vhost membalas HTTP 200.

Fungsi generik CP-021–028 dan import master diuji terarah, tetapi checkpoint tetap `PARTIAL`: provenance/lisensi untuk 22 foto belum terdokumentasi penuh. API menolak aktivasi produk tanpa foto (409), penghapusan foto terakhir produk aktif (409), dan pembuatan produk aktif tanpa foto (409); bukti ada di `evidence/codex-final/product-photo-activation-guards-20261205.json`. Katalog Mitra DEV menampilkan seluruh 26 SKU beserta foto dan harga. Empat sumber foto tetap memiliki bukti hash/source sebelumnya; provenance/lisensi foto lainnya belum terdokumentasi penuh sehingga CP tetap PARTIAL dan IMP-003 belum lulus.

### Kesiapan import

Manifest memuat 26 SKU yang telah ada di database DEV, harga PCS sesuai pembulatan Owner, barcode kosong, status aktif aktual, dan 26 `app_media_file_id`. Importer idempotent ada di `scripts/import_ultrajaya_dev.py`; dry-run tidak menulis data dan eksekusi DEV memerlukan env var konfirmasi khusus. Eksekusi importer pada saat pertama kali dilakukan tidak mengubah stok atau membuat transaksi; status operasional kini 26 SKU aktif. Tidak ada stok/transaksi.

| SKU usulan | Produk | Ukuran | Varian | PCS/karton | Harga karton (IDR) | Harga PCS | Foto |
|---|---|---:|---|---:|---:|---:|---|
| UJ-UM-1000-FULL-CREAM | Susu Ultra UHT | 1 Liter | Full Cream | 12 | 217.500 | 18.125 | Terhubung di DEV |
| UJ-UM-1000-COKLAT | Susu Ultra UHT | 1 Liter | Coklat | 12 | 217.500 | 18.125 | Linked DEV* |
| UJ-UM-250-FULL-CREAM | Susu Ultra UHT | 250 ml | Full Cream | 24 | 145.000 | 6.042 | Terhubung di DEV |
| UJ-UM-250-COKLAT | Susu Ultra UHT | 250 ml | Coklat | 24 | 145.000 | 6.042 | Linked DEV* |
| UJ-UM-250-STROBERI | Susu Ultra UHT | 250 ml | Stroberi | 24 | 145.000 | 6.042 | Linked DEV* |
| UJ-UM-200-FULL-CREAM | Susu Ultra UHT | 200 ml | Full Cream | 24 | 112.500 | 4.688 | Linked DEV* |
| UJ-UM-200-COKLAT | Susu Ultra UHT | 200 ml | Coklat | 24 | 112.500 | 4.688 | Linked DEV* |
| UJ-UM-200-STROBERI | Susu Ultra UHT | 200 ml | Stroberi | 24 | 112.500 | 4.688 | Linked DEV* |
| UJ-UM-200-CARAMEL | Susu Ultra UHT | 200 ml | Caramel | 24 | 112.500 | 4.688 | Linked DEV* |
| UJ-UM-200-TARO | Susu Ultra UHT | 200 ml | Taro | 24 | 112.500 | 4.688 | Linked DEV* |
| UJ-UM-200-BLUEBERRY | Susu Ultra UHT | 200 ml | Blueberry | 24 | 112.500 | 4.688 | Linked DEV* |
| UJ-UM-200-BUTTERSCOTCH | Susu Ultra UHT | 200 ml | Butterscotch | 24 | 112.500 | 4.688 | Linked DEV* |
| UJ-UM-125-FULL-CREAM | Susu Ultra UHT | 125 ml | Full Cream | 40 | 117.500 | 2.938 | Terhubung di DEV |
| UJ-UM-125-COKLAT | Susu Ultra UHT | 125 ml | Coklat | 40 | 117.500 | 2.938 | Linked DEV* |
| UJ-UM-125-STROBERI | Susu Ultra UHT | 125 ml | Stroberi | 40 | 117.500 | 2.938 | Linked DEV* |
| UJ-MIMI-125-FULL-CREAM | Ultra Mimi UHT | 125 ml | Full Cream | 40 | 119.000 | 2.975 | Linked DEV* |
| UJ-MIMI-125-COKLAT | Ultra Mimi UHT | 125 ml | Coklat | 40 | 119.000 | 2.975 | Linked DEV* |
| UJ-MIMI-125-STROBERI | Ultra Mimi UHT | 125 ml | Stroberi | 40 | 119.000 | 2.975 | Linked DEV* |
| UJ-TK-200-JASMINE | Teh Kotak UHT | 300 ml | Jasmine | 24 | 78.000 | 3.250 | Linked DEV* |
| UJ-TK-200-LECI | Teh Kotak UHT | 300 ml | Leci | 24 | 78.000 | 3.250 | Linked DEV* |
| UJ-TK-200-MANGGA | Teh Kotak UHT | 300 ml | Mangga | 24 | 78.000 | 3.250 | Linked DEV* |
| UJ-TK-200-LEMON | Teh Kotak UHT | 300 ml | Lemon | 24 | 78.000 | 3.250 | Linked DEV* |
| UJ-TK-200-APEL | Teh Kotak UHT | 300 ml | Apel | 24 | 78.000 | 3.250 | Linked DEV* |
| UJ-TK-200-BLACKCURRANT | Teh Kotak UHT | 300 ml | Blackcurrant | 24 | 78.000 | 3.250 | Linked DEV* |
| UJ-SKH-250 | Sari Kacang Hijau | 250 ml | — | 24 | 98.500 | 4.104 | Terhubung di DEV |
| UJ-SAJ-250 | Sari Asem Jawa | 250 ml | — | 24 | 123.000 | 5.125 | Linked DEV* |

`* Linked DEV` membuktikan media foto terhubung pada produk; label ini tidak menyatakan bahwa provenance dan izin reuse untuk 26 foto telah diverifikasi. Status 26 SKU, harga, ukuran Teh Kotak, dan tautan foto diperbarui dari respons API DEV pada 5 Desember 2026.
