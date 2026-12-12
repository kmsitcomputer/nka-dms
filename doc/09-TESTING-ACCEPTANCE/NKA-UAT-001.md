# Owner Acceptance Test Plan — baseline rencana

Dokumen ini adalah rencana acceptance Owner, bukan Definition of Done implementasi dan bukan hasil uji. Berdasarkan amendment Owner `NKA-TECHNICAL-COMPLETION-001` (2026-12-11), Codex tidak menjalankan pengujian fungsional, browser, Android/iOS UI, E2E, UAT, visual atau full suite. Status gate tetap mencatat evidence acceptance Owner yang benar-benar diberikan; jangan ubah NOT RUN/PARTIAL menjadi PASS berdasarkan build, static check atau implementasi teknis.

| VG | Pemeriksaan | CP terkait | Status | Evidence |
| --- | --- | --- | --- | --- |
| VG-001 | Dokumentasi dan baseline lengkap | CP 001–003 | NOT RUN | Belum ada bukti |
| VG-002 | Logo dan mockup asli terverifikasi | CP 002,138 | NOT RUN | Belum ada bukti |
| VG-003 | Foundation DEV berfungsi | CP 004–010 | NOT RUN | Belum ada bukti |
| VG-004 | Authentication dan session | CP 017,020 | NOT RUN | Belum ada bukti |
| VG-005 | Role dan permission registry | CP 016–019 | NOT RUN | Belum ada bukti |
| VG-006 | Isolasi data cabang | CP 019 | NOT RUN | Belum ada bukti |
| VG-007 | Master produk dan harga | CP 021–028 | NOT RUN | Belum ada bukti |
| VG-008 | Konversi Karton dan PCS | CP 023,057 | NOT RUN | Belum ada bukti |
| VG-009 | Supplier dan penerimaan | CP 029,031 | NOT RUN | Belum ada bukti |
| VG-010 | Distribusi Pusat ke Cabang | CP 032–034 | NOT RUN | Belum ada bukti |
| VG-011 | Integritas persediaan | CP 030,035–036 | NOT RUN | Belum ada bukti |
| VG-012 | Stock opname dan adjustment | CP 037–039 | NOT RUN | Belum ada bukti |
| VG-013 | Integritas manifest | CP 046–047 | NOT RUN | Belum ada bukti |
| VG-014 | Customer management | CP 041–044 | NOT RUN | Belum ada bukti |
| VG-015 | Customer branch transfer | CP 045 | NOT RUN | Belum ada bukti |
| VG-016 | KMSITRouting integration | CP 048,050 | NOT RUN | Belum ada bukti |
| VG-017 | Rute dan kunjungan | CP 049–054 | NOT RUN | Belum ada bukti |
| VG-018 | Canvassing dan Taking Order | CP 055–057 | NOT RUN | Belum ada bukti |
| VG-019 | Pembayaran lunas | CP 058–060 | NOT RUN | Belum ada bukti |
| VG-020 | Pesanan Mitra | CP 063–069 | NOT RUN | Belum ada bukti |
| VG-021 | Verifikasi dan closing | CP 070–075 | NOT RUN | Belum ada bukti |
| VG-022 | Koreksi transaksi final | CP 076–078 | NOT RUN | Belum ada bukti |
| VG-023 | Fee progresif harian | CP 079–085 | NOT RUN | Belum ada bukti |
| VG-024 | Independensi fee dan pencairan | CP 086–088 | NOT RUN | Belum ada bukti |
| VG-025 | BIOP dan reimbursement | CP 089–092 | NOT RUN | Belum ada bukti |
| VG-026 | Setoran dan rekonsiliasi | CP 093–100 | NOT RUN | Belum ada bukti |
| VG-027 | Retur dan penukaran | CP 101–104 | NOT RUN | Belum ada bukti |
| VG-028 | Dashboard dan laporan | CP 105–112 | NOT RUN | Belum ada bukti |
| VG-029 | Notifikasi internal dan push | CP 113–116 | NOT RUN | Belum ada bukti |
| VG-030 | Offline First dan sinkronisasi | CP 117–131 | NOT RUN | Belum ada bukti |
| VG-031 | Idempotency dan concurrency | CP 126,128,148 | NOT RUN | Belum ada bukti |
| VG-032 | Web acceptance enam role | CP 132,145 | NOT RUN | Belum ada bukti |
| VG-033 | Android acceptance enam role | CP 133,139–145 | NOT RUN | Belum ada bukti |
| VG-034 | iOS acceptance enam role | CP 134,139–145 | NOT RUN | Belum ada bukti |
| VG-035 | Visual Design Lock | CP 002,135–138 | NOT RUN | Belum ada bukti |
| VG-036 | Security dan performance | CP 147–150 | NOT RUN | Belum ada bukti |
| VG-037 | Backup dan restore | CP 154–156 | NOT RUN | Belum ada bukti |
| VG-038 | Dokumentasi dan rollback | CP 158–160 | NOT RUN | Belum ada bukti |
| VG-039 | Penyelesaian 12 temuan teknis | CP 161–162 | NOT RUN | Belum ada bukti |
| VG-040 | Final Owner Acceptance | CP 162 | NOT RUN | Belum ada bukti |

## Skenario bisnis yang wajib dibuktikan
- SKU berbeda isi karton; normalisasi per SKU, tidak mencampur PCS. Uji fee progresif lintas SKU dan lintas hari, setoran bukan omzet; fee dua lingkup independen.
- Barang bawaan 30 dari stok 100 tidak mengubah stok; jual 20 mengurangi stok ke 80; sisa 10 kembali tidak menambah stok. Distribusi dispatch/receipt aktual, opname termasuk barang bawaan.
- Transaksi Sales sendiri dapat direvisi sebelum closing; verifikasi batal; transaksi Sales lain ditolak; setelah closing Sales ditolak, Admin koreksi dengan audit dan dampak tanggal asal.
- Order Mitra tidak mutasi stok/fee; assignment/claim anti-duplikasi; realisasi aktual lunas menghasilkan dua fee.
- Pelanggan wajib nama/alamat/koordinat/telepon/foto; semua Sales cabang dapat mengakses pelanggan cabang; data transaksi Sales lain ditolak; transfer pelanggan mempertahankan histori asal.
- Fee payout ulang ditolak; BIOP reimbursement tidak dihitung dua kali; setoran Sales harian dan cabang fleksibel; retur penukaran tidak ubah omzet/fee.
- Offline data tersimpan saat koneksi putus, retry tidak menduplikasi; konflik stok tidak hilang; data terlambat sesudah closing tidak diam-diam mengubah histori.
- Routing actual via KMSITRouting, manual fallback, GPS warning; RBAC enam role × tiga platform; layout sama dengan desain terkunci; backup dan restore DB/media dengan bukti.

Skenario di atas adalah turunan aturan yang telah disetujui, bukan fitur tambahan. Detail test case per aksi tetap perlu disusun dan dijalankan.
