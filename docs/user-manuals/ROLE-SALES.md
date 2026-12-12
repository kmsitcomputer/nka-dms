# Panduan Sales — NKA-DMS

Sales mencatat aktivitas lapangan untuk dirinya sendiri dan pelanggan cabang. Login tidak meminta pilihan role; sistem memuat izin dan cabang dari akun. Di Web gunakan **Pelanggan**, **Peta Pelanggan**, **Penjualan**, **Pesanan Mitra**, **BIOP**, **Retur**, **Laporan Saya**, dan **Notifikasi**. Di Android/iOS tab **Menu** menyediakan **Rencana Rute Mingguan**, **Peta & Kunjungan**, **Registrasi Warung**, **Manifest**, **Setoran Sales**, dan **Sinkronisasi**.

## Rute, peta, dan kunjungan

1. Pada **Rencana Rute Mingguan**, pilih hari Senin–Minggu dan atur pelanggan yang akan dikunjungi.
2. Buka **Peta & Kunjungan**, muat lokasi perangkat dan pilih pelanggan yang memiliki koordinat. Minta rute untuk melihat jalur jalan; jika rute belum tersedia, jangan menganggap garis lurus sebagai navigasi jalan.
3. Saat mulai kunjungan, gunakan GPS perangkat. Server memeriksa jarak terhadap radius yang dikonfigurasi Pusat. Jika berada di luar radius, masukkan alasan yang benar.
4. Selesaikan kunjungan setelah aktivitas di toko selesai. Riwayat menunjukkan status dan waktu yang dikirim.

## Pelanggan dan penjualan

- Gunakan **Registrasi Warung** untuk memasukkan identitas toko dan posisi lokasi. Pastikan pin sesuai sebelum menyimpan.
- Pada **Penjualan**, pilih pelanggan, jenis transaksi, SKU, satuan PCS/karton, kuantitas, pembayaran dan foto bukti bila diperlukan. Harga karton memakai harga karton resmi; jangan menghitungnya dari subtotal PCS. Penjualan wajib lunas dan tidak memakai kredit.
- Periksa total dan bukti pembayaran sebelum simpan. Status yang masih menunggu verifikasi bukan berarti transaksi gagal.
- Pada **Pesanan Mitra**, lihat pesanan yang tersedia untuk cabang, klaim satu kali, lalu realisasikan sebagai penjualan setelah barang dan pembayaran benar. Pesanan yang belum direalisasikan bukan omzet.

## Manifest, BIOP, setoran, dan retur

- **Manifest** mencatat karton serta PCS per produk yang dibawa, tambahan dan sisa. Manifest bukan mutasi stok.
- Catat **BIOP** untuk biaya operasi sesuai kategori, tanggal, nominal dan bukti yang tersedia. Status verifikasi/penyelesaian dapat dilihat di riwayat.
- **Setoran Sales** mencatat dana yang benar-benar diserahkan; simpan bukti dan jangan kirim ulang sebelum memeriksa status.
- **Retur** membuat permintaan tukar barang. Stok/omzet tidak berubah hanya karena permintaan diajukan.

## Offline dan sinkronisasi

Jika jaringan terputus, gunakan draft/antrean offline yang tersedia. Buka **Sinkronisasi** setelah jaringan pulih dan periksa status tiap entri. Data konflik atau terlambat setelah closing harus ditangani melalui alur Admin; jangan menghapus atau membuat duplikasi transaksi.
