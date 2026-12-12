# NKA-DBA-001 — Database Architecture V1.0
**Status:** Baseline keputusan logis dipertahankan; physical baseline kini direkam dari DEV schema aktual. Snapshot aplikasi read-only Goose v24 (2026-12-11) mencakup 78 public tables, 532 columns, 78 primary keys, 43 unique constraints, 38 CHECK constraints dan 153 foreign-key constraints. SQL migrations tetap canonical; snapshot tidak menggantikan source DDL. PostGIS-owned `spatial_ref_sys` dan dua system views tidak dihitung sebagai tabel aplikasi.

Physical ERD: [`NKA-PHYSICAL-ERD-001.md`](NKA-PHYSICAL-ERD-001.md). Schema-only DDL, daftar kolom, foreign keys dan PK/UNIQUE/CHECK berada di [`generated/`](generated/README.md). Snapshot tidak berisi row data.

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

**Catatan audit:** nilai uang dan kuantitas menggunakan integer; batas positif/nonnegatif, referential integrity, unique/idempotency, immutable correction history, direction/sign, media integrity, manifest return dan Retail source tercermin dalam migrations 00001–00024 serta snapshot. Transaction/concurrency behavior tetap diaudit pada handler canonical; pengujian concurrency/business yang belum dilakukan dicatat sebagai acceptance Owner, bukan otomatis sebagai kegagalan implementasi.
