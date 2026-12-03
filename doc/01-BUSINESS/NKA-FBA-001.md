# NKA-FBA-001 — Final Business Architecture V1.0

Baseline logis LOCKED. Satu organisasi NKA, multi-cabang, operasional cabang independen, Pusat mengendalikan master produk, harga dan fee. Bentuk badan hukum tidak ditetapkan dalam paket ini.

| ID | Modul |
| --- | --- |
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

## Alur canonical
- Supplier → Pusat atau langsung cabang; penerimaan kuantitas. Distribusi pusat mengurangi stok saat kirim; cabang bertambah saat terima aktual. Manifest tidak mutasi stok. Penjualan aktual mengurangi stok cabang satu kali.
- Pelanggan milik cabang; semua Sales cabang dapat mengelola pelanggan, tetapi hanya melihat dan mengedit transaksi milik sendiri sebelum final. Pusat dapat memindahkan pelanggan; histori tidak berpindah. Tidak ada pembatasan geografis.
- Canvassing/TO dan order Mitra → kunjungan fisik → penjualan aktual lunas → verifikasi Admin → closing → fee harian resmi. Order bukan penjualan. Koreksi Admin pasca final berdampak pada tanggal asal, stok, omzet, pembayaran, fee serta saldo terkait, dengan audit.
- Fee Sales dan Cabang terpisah, nominal progresif, berdasarkan ekuivalen karton harian. BIOP dan setoran mengikuti GAP029/038–041. Retur penukaran tidak mengurangi omzet/fee.
- Pusat, Pemilik Cabang, Admin & Finance, Gudang, Sales, Mitra: seluruhnya Web/Android/iOS, satu web dan satu codebase mobile; role dapat dirangkap sesuai hak.
