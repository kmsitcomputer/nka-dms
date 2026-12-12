# Panduan Gudang — NKA-DMS

Role Gudang bekerja dengan produk dan persediaan pada cabang yang ditugaskan. Menu Mobile menyediakan **Produk**, **Persediaan**, **Manifest**, **Retur & Penukaran**, **Laporan**, dan **Status Sinkronisasi**; menu Web mengikuti permission akun.

## Pemeriksaan stok

1. Buka **Produk** untuk mencari SKU dan melihat nama/kemasan. Merek, kategori, harga dan foto master dikelola Pusat; Gudang tidak mengubahnya.
2. Buka **Persediaan** dan pilih produk untuk melihat saldo. Jumlah disimpan sebagai PCS; tampilan karton dan sisa PCS mengikuti isi karton produk.
3. Gunakan tindakan persediaan yang tampil dan diizinkan untuk penerimaan, distribusi, opname atau penyesuaian. Pilih cabang/produk yang benar, masukkan kuantitas PCS, alasan bila diminta, lalu tinjau ringkasan sebelum konfirmasi.
4. Jangan membuat pemasok dari layar stok. Menu saldo gudang bukan pengelolaan pemasok.

## Manifest dan retur

- **Manifest** mencatat bawaan Sales, tambahan, barang terjual/tersisa dan pengembalian per produk. Isikan karton dan PCS lepas dengan teliti. Manifest tidak mengubah saldo stok dengan sendirinya.
- **Retur & Penukaran** menampilkan permintaan sesuai lingkup. Barang baru masuk persediaan setelah pemeriksaan dan penerimaan retur melalui proses yang diizinkan.

## Keselamatan transaksi stok

Periksa status dan saldo terbaru sebelum mengulang permintaan yang timeout. Jika aplikasi offline, ikuti status antrean sinkronisasi dan tunggu hasil server; konflik tidak boleh diselesaikan dengan membuat mutasi pengganti yang sama. Akses silang cabang akan ditolak.

Daftar tindakan persediaan belum memiliki bukti penerimaan lengkap pada semua perangkat dan role. Jika formulir/action tidak tersedia di perangkat Anda, jangan gunakan menu lain untuk membuat perubahan stok yang sama; catat halaman dan status yang muncul untuk pelaporan.
