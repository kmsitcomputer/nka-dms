# Technical Finding Register

| ID | Temuan | IMP | CP | Status | Bukti yang dibutuhkan |
| --- | --- | --- | --- | --- | --- |
| FAV-T01 | Cakupan KMSITRouting | IMP-005 | CP 048 | OPEN | Bukti cakupan aktual Bandung Raya |
| FAV-T02 | API optimasi multi-stop | IMP-005 | CP 050 | OPEN | Kontrak aktual, mobil/motor, multi-stop, auth/rate limit, jarak/waktu |
| FAV-T03 | Konflik stok offline | IMP-010 | CP 128 | OPEN | Uji transaksi konflik dipertahankan dan resolusi Admin |
| FAV-T04 | Sinkronisasi setelah closing | IMP-010 | CP 130 | OPEN | Bukti alur koreksi data terlambat tanpa kehilangan histori |
| FAV-T05 | Pembayaran fee ganda | IMP-008 | CP 086–088 | OPEN | Uji retry, konkurensi, payout dan adjustment |
| FAV-T06 | Penghitungan BIOP ganda | IMP-008 | CP 091–092 | OPEN | Bukti reimbursement/setoran tanpa deduksi ganda |
| FAV-T07 | Rekonsiliasi dan koreksi historis | IMP-007–008 | CP 077,098 | OPEN | Bukti dampak tanggal asal dan saldo terkait |
| FAV-T08 | Pemindahan pelanggan dengan pesanan aktif | IMP-005–006 | CP 045,067–068 | OPEN | Verifikasi penanganan order aktif; jangan menetapkan kebijakan baru tanpa dasar |
| FAV-T09 | Permission Registry | IMP-002 | CP 016–019 | OPEN | Matriks per aksi, branch scope, negative tests |
| FAV-T10 | Database constraint dan API contract | IMP-012 | CP 148–149 | OPEN | DDL, constraint, atomisitas dan OpenAPI lengkap |
| FAV-T11 | Aset visual asli | IMP-001,011 | CP 002,138 | OPEN | Aset asli ditemukan dan checksum cocok; verifikasi aset pendukung dan alignment UI aktual tetap terbuka |
| FAV-T12 | Backup & Restore | IMP-012 | CP 154–156 | OPEN | Bukti backup dan pemulihan DB/media |

## Catatan verifikasi KMSITRouting (3 Desember 2026)

Akses `ssh kmsit` berhasil ke `kmsitcomputer.com`. `docker ps`/`docker inspect` menunjukkan `kmsit-routing-gateway-1`, `kmsit-routing-osrm-car-1` dan `kmsit-routing-osrm-motorcycle-1` berjalan `healthy`; gateway image `kmsit-routing-gateway:rc3` digest `sha256:b94d74626b782cd82ed321fd0ddd6ef3fa551308c7289f35dceca64020019ba3`. Release env menyatakan dataset build `c14-20261101-0773c9b8`; Compose memasang dataset car/motorcycle read-only dan health check menggunakan OSRM route. Smoke script `/opt/kmsit-routing/smoke.sh` berisi route probe langsung untuk kedua profile dan POST tanpa auth ke `/api/v1/route`, tetapi tidak menyimpan hasil response dari gateway. Saat audit, request route gateway `POST /api/v1/route` body `{}` dan beberapa path routing/capability yang diperiksa menghasilkan 404. OSRM route multi-titik tiga koordinat berhasil untuk kedua profile dari dalam container; ini bukan bukti optimizer yang mengurutkan stop. Konfigurasi Nginx hanya menunjukkan proxy ke gateway, bukan kontrak route. File image hanya binary gateway, source code tidak ditemukan dalam artefak host yang diinventarisasi. Dataset memiliki nama Bandung Raya dan file kandidat `20km`, tetapi polygon/hasil cakupan terukur tidak tersedia dalam bukti yang diperiksa. Tidak ada akses credential/API schema untuk menetapkan auth/rate limit.

Temuan FAV-T01/T02 tetap OPEN: runtime/profile dan route OSRM dasar terbukti, sementara cakupan operasional, route gateway yang sukses, auth/rate limit dan optimasi aplikasi belum terverifikasi. Tidak ada perubahan konfigurasi, restart, deployment atau mutasi data.
