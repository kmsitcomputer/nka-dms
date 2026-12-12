# Panduan Admin & Finance Cabang — NKA-DMS

Admin Cabang mengelola verifikasi dan keuangan dalam cabangnya. Setelah login, gunakan **Verifikasi**, **Penjualan**, **Pesanan Mitra**, **Pelanggan**, **Akun Mitra**, **Persediaan**, **BIOP**, **Fee**, **Setoran & rekonsiliasi**, **Manifest**, **Retur**, **Laporan**, dan **Status sinkronisasi** sesuai menu role.

## Verifikasi, closing, dan koreksi

1. Buka **Verifikasi** dan periksa detail barang, harga, total, pembayaran serta cabang sebelum menyetujui transaksi.
2. **Closing harian** hanya dapat difinalisasi setelah transaksi yang diwajibkan sudah selesai diverifikasi. Periksa tanggal bisnis cabang dan ringkasan terlebih dahulu.
3. Untuk mengoreksi transaksi final, buka detail transaksi dan pilih koreksi. Masukkan alasan, periksa item/harga/pembayaran baru dan pastikan total pembayaran sama dengan nilai transaksi.
4. Konfirmasi sekali setelah memeriksa dampak stok, omzet, fee, histori dan setoran. Koreksi memiliki jejak before/after dan tidak menghapus transaksi asal. Persetujuan Pusat tidak menjadi langkah tambahan.

Gunakan halaman **Closing Harian** untuk memilih tanggal, meninjau jumlah draft/menunggu verifikasi/terverifikasi/final, memperbaiki isu yang tercantum, lalu finalisasi setelah ringkasan siap. Aplikasi meminta konfirmasi karena transaksi terverifikasi pada hari tersebut menjadi final.

## Keuangan cabang

- **Fee** menampilkan hasil dan saldo fee. Pencairan harus sesuai outstanding dan rekening yang diizinkan.
- **BIOP** menampilkan pengeluaran. Verifikasi hanya setelah kategori, nilai, tanggal dan bukti yang tersedia diperiksa. Reimbursement hanya untuk pengeluaran dan periode yang memenuhi aturan; kewajiban Sales adalah penyelesaian terpisah.
- **Setoran & rekonsiliasi** mencakup setoran Sales dan Cabang sesuai tindakan yang tersedia. Pilih rekening aktif, cocokkan nominal dan jangan verifikasi setoran yang sama dua kali.
- Koreksi setelah closing bisa mengubah rekonsiliasi historis melalui ledger koreksi. Jangan membuka ulang closing atau mengubah snapshot lama.

## Operasi cabang dan sinkronisasi

**Akun Gudang & Sales** mengelola akun sesuai cabang. **Manifest** mencatat jumlah barang per produk dalam karton dan PCS; manifest sendiri bukan mutasi stok. **Pesanan Mitra** dapat ditugaskan kepada Sales aktif cabang. **Status sinkronisasi** menampilkan antrean/perlu tinjauan; konflik data lapangan harus diselesaikan lewat tindakan yang disediakan, bukan dengan menghapus antrean.

Izin backend tetap menjadi batas terakhir meskipun menu terlihat. Jika tindakan ditolak, periksa cabang, status closing, saldo, dan permission; jangan mengulang mutasi sebelum memeriksa hasil percobaan pertama.
