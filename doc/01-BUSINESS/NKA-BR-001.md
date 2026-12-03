# Master Business Requirements — konsolidasi baseline
**Status:** keputusan bisnis LOCKED; register BR asli bernomor lengkap tidak tersedia. Rujukan utama: GAP-REGISTER.csv dan NKA-FBA-001. Referensi konsolidasi tambahan: `NKA-LOCKED-DECISION-REGISTER.md`; dokumen tersebut bukan transkrip verbatim persetujuan Owner dan tidak mengganti rincian existing.

## Produk, volume dan harga
Produk awal Ultra Jaya dan Mayora. Setiap SKU memiliki PCS per Karton sendiri; harga Karton dan PCS terpisah ditetapkan Pusat. Kuantitas canonical PCS integer. Tampilan laporan per SKU = jumlah PCS dibagi isi karton (hasil bagi bulat dan sisa PCS). Tidak menjumlahkan sisa PCS lintas SKU seolah satu karton fisik; angka ekuivalen pecahan hanya internal fee. Harga historis dan konversi pada transaksi lama dipertahankan. Tidak ada promo/diskon/bonus/voucher/negosiasi.

## Fee
Volume harian ekuivalen = jumlah PCS terjual per SKU / PCS per Karton SKU, dijumlah secara eksak untuk lingkup fee terkait. Fee progresif: setiap tier hanya dikenakan terhadap volume dalam tier tersebut, bukan seluruh volume pada tarif tier tertinggi. Contoh ilustratif 30 karton pertama Rp1.500, berikutnya Rp2.000; 40,5 ekuivalen = Rp66.000. Bukan tarif resmi. Pembulatan half-up sekali pada total harian. Fee Sales berdasarkan volume Sales sendiri; fee Cabang berdasarkan seluruh volume cabang. Keduanya independen dan ditanggung Pusat. Bulanan/tahunan = jumlah fee harian, bukan penghitungan ulang tier dari volume bulanan. Realisasi Mitra yang lunas juga menghasilkan kedua fee. Fee resmi setelah closing. Fee belum dicairkan terakumulasi; pencairan fleksibel, diverifikasi Admin; cegah pembayaran ganda. Fee Sales dibayar cabang atas nama Pusat jika memungkinkan, fee cabang dibayar terpisah oleh Pusat. Tarif berlaku awal hari, versi historis tetap. Koreksi historis menghitung penyesuaian, termasuk fee telah dibayar. Retur penukaran tidak mengubah fee. Pencairan parsial fee tidak ditetapkan sebagai kebijakan baru.

## Pelanggan dan penjualan
Wajib nama, alamat lengkap, titik koordinat, telepon, foto. Sales mendaftarkan pelanggan, pelanggan menjadi milik cabang, bukan Sales. Pelanggan wajib dipilih untuk transaksi. Sales dapat melihat dan memperbarui semua pelanggan cabang sendiri, hanya laporan penjualan/fee pribadi. Sales dapat merevisi transaksi sendiri sampai final; jika sudah diverifikasi maka harus diverifikasi ulang. Setelah final hanya Admin (termasuk Owner dengan role Admin) mengoreksi dengan alasan dan audit sebelum/sesudah; Pusat memonitor. Pembayaran lunas cash/transfer; foto bukti opsional; tidak ada invoice digital, nomor bon tidak wajib. Mitra terkait master pelanggan, tanpa pendaftaran publik. Order ditugaskan atau diklaim; realisasi hanya Sales pada kunjungan.

## Rute
Peta pelanggan, rute multi-stop mobil/motor, optimasi, jadwal berulang, manual order, simpan/pakai ulang, jarak/waktu, GPS navigation, check-in/out, kunjungan tanpa transaksi, histori dan laporan target/visited/unvisited, konversi, jarak, omzet. GPS warning, alasan di luar radius; radius aktual konfigurasi Pusat, bukan angka contoh. KMSITRouting Bandung Raya sebagai provider utama; manual fallback di luar cakupan. Tidak membatasi wilayah bisnis.

## Keuangan
Omzet = penjualan aktual, bukan setoran. Kewajiban cabang ke Pusat = omzet dikurangi BIOP terverifikasi dan fee Sales yang telah dibayarkan. Fee cabang dibayar terpisah. Setoran cabang terkonfirmasi mengurangi saldo kewajiban, fleksibel/parsial. Sales wajib setoran harian; BIOP dikurangi dari hasil Sales, tidak mengurangi omzet/fee. Jika kurang, reimburse atau catat kewajiban cabang kepada Sales, tidak menunda closing, tidak dihitung dua kali. Saldo awal kas/bank, mutasi, rekonsiliasi, arus kas. Tidak ada COA/jurnal/GL/laporan neraca/laba rugi/HPP/pajak/piutang pelanggan/utang supplier.

## Persediaan dan retur
Stok awal manual/Excel; opname per SKU termasuk barang bawaan; alasan selisih, penyesuaian terverifikasi. Barang rusak/hilang/kedaluwarsa sederhana, tanpa batch/FEFO/expiry tracking. Penukaran melalui Pusat, bukan refund, penjualan baru atau fee baru. Tidak ada transfer antarcabang.

## Out of scope
HPP, harga pembelian, valuasi, pajak, akuntansi formal, piutang/kredit, utang supplier, promo, voucher/cashback, payment gateway, deposit Mitra, invoice digital, gudang virtual Sales, transfer antarcabang, batch/FEFO, pembatasan wilayah, registrasi publik, kurir terpisah, payroll/HR kompleks, AI, microservices/Kubernetes, external object storage/backup.
