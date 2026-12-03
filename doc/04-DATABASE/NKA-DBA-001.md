# NKA-DBA-001 — Database Architecture V1.0
**Status:** LOCKED secara logis. DDL fisik, daftar tabel/kolom DBA001–030 dan 16 proposed views asli belum tersedia utuh; tidak direka ulang.

## Kelompok entitas logis (FDR)
| Domain | Cakupan |
|---|---|
| Organization | Perusahaan, cabang, profil, rekening |
| Identity | User, karyawan, role, permission, sesi |
| Product/Pricing | Produk, merek, kategori, satuan, harga dan versi |
| Procurement/Distribution | Supplier, receipt, request, dispatch, receipt cabang, selisih |
| Inventory | Saldo, mutasi, stok awal, opname, adjustment |
| Manifest | Bawaan, tambahan, pengembalian, verifikasi |
| Customer | Master pelanggan, alamat, GPS, foto, histori cabang, akun Mitra |
| Routing | Rute, stop, template, kunjungan |
| Sales/Mitra | Transaksi aktual, item, pembayaran, order, penugasan, realisasi |
| Closing | Verifikasi, finalisasi, koreksi historis |
| Fee | Policy, tier, versi, hasil harian, pencairan, adjustment |
| BIOP/Finance | Kategori, expense, reimbursement, rekening, mutasi, saldo, setoran, kewajiban, rekonsiliasi |
| Return | Pengajuan, verifikasi, penukaran |
| Notification | Notifikasi, perangkat, pengumuman |
| Sync/Governance | Idempotency, antrean, konflik, settings, audit, backup |

## Relasi domain logis (bukan nama tabel fisik)
- Perusahaan → cabang → karyawan/penempatan, customer, saldo persediaan, transaksi, rekening.
- Produk → konversi SKU dan versi harga; transaksi item dan mutasi merujuk produk.
- Customer → histori cabang, kunjungan, order Mitra dan transaksi; transaksi mempertahankan cabang dan Sales historis.
- Supplier → penerimaan; pengiriman Pusat → penerimaan cabang; opname/adjustment/retur/realisasi sale → mutasi terkait; manifest tidak membuat mutasi carry/return.
- Rute → stop pelanggan → kunjungan; order Mitra → assignment/claim → penjualan aktual.
- Transaksi → pembayaran, verifikasi, closing, koreksi; closing → fee harian; payout/adjustment → fee terkait. BIOP dan fee dibayar → setoran/kewajiban terkait; rekonsiliasi mempertahankan histori.

## DB-V01–15
1. Kuantitas dasar integer PCS.
2. Konversi Karton per SKU.
3. Nilai uang eksak.
4. Fee tanpa error floating-point; half-up sekali harian.
5. Harga historis.
6. Versi dan tanggal berlaku tarif.
7. Mutasi stok atomik.
8. Pencegahan transaksi ganda.
9. Isolasi cabang.
10. Histori koreksi.
11. Pencegahan pencairan fee ganda.
12. BIOP tidak dihitung ganda.
13. Setoran internal bukan omzet.
14. Histori pelanggan setelah transfer.
15. Tidak menghapus transaksi final permanen.

**Terbuka:** physical ERD/DDL/constraints, precision dan concurrency, mekanisme koreksi dan konflik offline. Jangan menganggap skema ini lengkap. FAV-T03/04/05/06/07/08/09/10.
