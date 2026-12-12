# Panduan Pusat — NKA-DMS

Pusat mengelola data perusahaan dan memantau operasi lintas cabang. Login memakai username dan kata sandi; aplikasi menentukan akses Pusat dari akun. Gunakan menu **Cabang**, **Akun Karyawan**, **Produk**, **Pelanggan**, **Persediaan**, **Penjualan**, **Fee**, **BIOP**, **Retur**, **Laporan**, dan **Pengaturan sistem**. Di Android/iOS, fitur tambahan ada pada tab **Menu**.

## Cabang dan pengguna

1. Buka **Cabang** untuk mencari dan memilih cabang. Periksa nama dan status sebelum menyimpan perubahan.
2. Buka **Akun Karyawan** untuk membuat atau mengelola pengguna. Pilih role dan cabang sesuai penugasan yang disetujui. Jangan membagikan kata sandi sementara.

## Produk dan harga

1. Buka **Produk** lalu pilih **Produk baru** untuk membuat SKU, nama, merek/kategori, satuan PCS per karton, harga PCS dan harga karton.
2. Tambahkan foto kemasan yang cocok dengan SKU dan variannya; tinjau pratinjau sebelum simpan.
3. Gunakan tindakan edit atau aktif/nonaktif pada produk yang ada. SKU harus unik. Cabang tidak berwenang mengubah harga.
4. Saat harga karton dibagi ke isi karton dan hasilnya pecahan rupiah, harga PCS mengikuti pembulatan terdekat Rp1 yang ditetapkan Owner.

## Pelanggan, penjualan, dan operasi

- **Pelanggan** menampilkan data dalam cakupan sistem. Periksa koordinat bila pelanggan digunakan pada peta atau check-in kunjungan.
- **Transfer Pelanggan** memindahkan pelanggan ke cabang tujuan yang aktif. Transfer ditolak jika masih ada pesanan aktif yang menghalangi; jangan menghapus pesanan untuk melewati penolakan.
- **Penjualan** menampilkan transaksi dan tindakan sesuai izin. Koreksi transaksi final oleh Admin Cabang mengikuti alasan dan histori koreksi; Pusat tidak perlu memberi persetujuan tambahan.
- **Persediaan**, **Fee**, **BIOP**, dan **Retur** mengikuti data serta status dari layanan. Tinjau detail sebelum tindakan yang mengubah saldo atau status.
- Di **Pengaturan sistem**, Pusat dapat mengatur radius toleransi GPS kunjungan Sales dalam meter. Nilai harus positif; alasan tetap diminta ketika check-in berada di luar radius.

## Laporan dan akses

Gunakan filter periode/cabang yang tersedia lalu unduh ekspor dari halaman laporan bila diperlukan. Akses lintas cabang tidak berarti semua tindakan tersedia di setiap halaman. Jika tombol tidak muncul atau API menolak tindakan, periksa role/permission dan cabang yang dipilih; jangan mengulangi transaksi keuangan tanpa memeriksa status sebelumnya.

Menu Web, Android dan iOS saat ini tidak seluruhnya memiliki cakupan aksi yang sama. Manual ini menjelaskan alur yang tersedia pada menu masing-masing; penerimaan penuh lintas platform masih mengikuti prosedur VG-032–035.
