# Panduan Sales Retail — NKA-DMS

Sales Retail mencatat penjualan langsung ke Cabang tanpa memilih pelanggan toko. Cabang dan Sales berasal dari sesi login. Buka **Penjualan** untuk transaksi, **Manifest** untuk barang bawaan, **Setoran Sales**, **Laporan Saya**, dan **Akun & Sinkronisasi**. Menu yang tersedia mengikuti izin akun pada Web, Android, dan iOS.

## Penjualan langsung

1. Buka **Penjualan** dan pilih produk dari katalog aktif.
2. Tambahkan satu atau beberapa baris. Untuk setiap produk pilih **PCS** atau **Karton** dan masukkan jumlah; kombinasi karton dan PCS diperbolehkan.
3. Harga diambil dari katalog resmi. Harga karton adalah harga karton tersimpan; harga PCS menggunakan nilai resmi per PCS. Sales Retail tidak menetapkan harga sendiri atau mencatat keuntungan pribadi.
4. Tinjau rincian, total dan pembayaran sebelum menyimpan. Penjualan menggunakan alur transaksi canonical yang sama dengan penjualan existing.
5. Periksa riwayat/status transaksi sebelum mengirim ulang jika koneksi terputus.

## Manifest

- **Manifest** menampilkan barang per SKU dalam karton dan PCS yang diserahkan Gudang. Barang bawaan dan tambahan Manifest bukan mutasi stok Cabang.
- Penjualan yang terhubung ke Manifest dihitung sebagai barang terjual; sisa dihitung otomatis dari barang tersedia dikurangi penjualan.
- Gudang mencatat jumlah kembali aktual. Selisih dicatat pada rekonsiliasi Manifest. Konfirmasi barang kembali tidak mengubah stok Cabang.

## Setoran, laporan dan sinkronisasi

- **Setoran Sales** mencatat dana yang benar-benar diserahkan. Periksa riwayat agar tidak mengirim ulang setoran yang sudah diterima.
- **Laporan Saya** menampilkan data yang tercakup untuk Sales Retail. Retail tidak menerima fee pribadi; volume penjualannya tetap menjadi bagian perhitungan fee Cabang sesuai ketentuan existing.
- Tanpa jaringan, transaksi/Manifest yang didukung dapat disimpan di antrean lokal. Setelah koneksi pulih, periksa **Akun & Sinkronisasi** dan status setiap entri. Jangan menghapus antrean atau mengirim ulang transaksi yang statusnya belum jelas.

Sales Retail tidak menggunakan pelanggan toko, rute/kunjungan, BIOP, fee pribadi, maupun pemrosesan retur. Bila menu atau tindakan di atas tidak tersedia pada akun, minta Admin Cabang memeriksa penempatan role dan izin akun.
