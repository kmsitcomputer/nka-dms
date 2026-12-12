# NKA-IMP-EXECUTION-001 — Codex Takeover Status

**Tanggal:** 2026-12-03 (Asia/Jakarta)  
**Workspace:** `/Users/kmsitcomputer/KMSIT-Server/apps/nka-dms`  
**Baseline:** `main` at `0145867b8e772cd9d6885e13f7e727a0dc86dea9`  
**Status:** implementasi berlanjut; **belum siap produksi; VG-040 OPEN**.

## Ringkasan

Codex melanjutkan pekerjaan Composer yang ada tanpa reset, clean, checkout paksa, commit, push, atau deployment. Dokumentasi baseline tetap tidak disentuh; manifest dan checksum dipakai untuk memverifikasi dokumen/aset sumber. Aplikasi dan dokumen eksekusi Composer yang sebelumnya untracked tetap dipertahankan. Perubahan Codex pada API saat ini juga belum di-commit.

Pemeriksaan API terbaru lulus `go test ./...`, `go vet ./...`, dan `go build -o /tmp/nka-api-takeover ./cmd/api`. `docker compose ... config -q` lulus, dan stack DEV yang sudah berjalan terlihat menyediakan API pada `:19080`, PostgreSQL sehat, serta Redis. Smoke login/health yang tercatat sebelumnya menguji binary container sebelum perubahan terbaru; tidak diklaim sebagai smoke untuk source terkini.

## Perubahan lanjutan pada API

Perubahan yang dibuat untuk memperbaiki batas otorisasi, validasi, dan integritas operasi meliputi:

- Session memuat gabungan permission dari seluruh role pengguna; pemilihan konteks utama ditulis secara transaksional.
- Pengetatan akses pelanggan dan transaksi berdasarkan cabang/karyawan, validasi transfer pelanggan, check-in/out, revisi, verifikasi, dan closing.
- Penjualan memvalidasi karyawan/pelanggan aktif, harga, jumlah, total pembayaran, dan stok; pembayaran dan mutasi stok dikerjakan dalam transaksi database. Idempotency-Key wajib dan deduplikasi dibatasi ke transaksi milik sales yang sama.
- Penanganan impor Excel dan stock opname, serta scope cabang pada beberapa alur ekspor dan sinkronisasi.
- BIOP reimbursement dan payout fee diberi penguncian/validasi cabang dan idempotensi pada jalur yang tersedia.
- Penerimaan barang, permintaan/distribusi, penerimaan cabang, adjustment, serta manifest diberi pemeriksaan status, kuantitas, cabang, dan transaksi atomik pada jalur yang diperbarui.
- Koreksi transaksi final dicatat sebagai usulan/audit before-after; endpoint tidak mengubah transaksi final atau menyatakan rekonsiliasi selesai.

Ini bukan bukti bahwa seluruh business flow sudah benar. Jalur yang belum diuji terhadap DB DEV serta risiko state transisi tetap dicatat PARTIAL.

## Pemeriksaan dan hasil

| Pemeriksaan | Hasil |
|---|---|
| Go test seluruh paket API | PASS, 2026-12-03 |
| Go vet seluruh paket API | PASS, 2026-12-03 |
| Build binary API dari source terkini | PASS, output `/tmp/nka-api-takeover` |
| Compose DEV config validation | PASS |
| Status layanan DEV | API/PostgreSQL/Redis aktif; API dipetakan ke `19080` |
| API smoke login/health/me/branches | PASS pada evidence sebelumnya; binary runtime belum memuat perubahan terkini |
| Build Web | Tidak dijalankan: Node/npm tidak tersedia |
| Build Android/iOS | Tidak dijalankan: Android SDK/dependensi native/signing belum tersedia |
| Backup dan restore | Script ada; eksekusi dan pemulihan belum dibuktikan |
| Production deploy | Tidak dilakukan |

## Registry

Status rinci berada di [EXECUTION-CHECKPOINT-STATUS.csv](EXECUTION-CHECKPOINT-STATUS.csv). Registry mempertahankan seluruh 162 checkpoint asli. Rekap saat laporan ini dibuat:

| Status CP | Jumlah |
|---|---:|
| DONE | 6 |
| PARTIAL | 109 |
| NOT_STARTED | 43 |
| BLOCKED | 4 |

Status gate rinci berada di `doc/09-TESTING-ACCEPTANCE/40-VERIFICATION-GATES.csv`; definisi 40 gate tidak diubah. Hasil saat ini: 1 PASS (VG-002 aset), 11 PARTIAL, 4 BLOCKED, 23 NOT RUN, dan VG-040 OPEN. Gate lain tetap NOT RUN bila pemeriksaan penerimaan belum dijalankan. Dua temuan routing tercermin sebagai blocker VG-016, bukan klaim integrasi.

Seluruh 12 temuan FAV di [TECHNICAL-FINDING-REGISTER.md](TECHNICAL-FINDING-REGISTER.md) tetap OPEN. Bukti terdahulu untuk server routing menunjukkan OSRM dasar hidup, tetapi route gateway yang diuji memberi 404; cakupan, auth/rate-limit, dan optimasi multi-stop belum terbukti. Konflik stok offline, sinkronisasi setelah closing, settlement/koreksi finansial, pemetaan izin lengkap, kontrak API/constraint DB, dan uji backup-restore juga belum ditutup.

## Batas dan langkah berikutnya

Implementasi yang dapat diuji lokal sudah diteruskan, tetapi otorisasi pemilik tidak menjadikan hasil parsial sebagai acceptance. Web/mobile enam role belum diterima; seluruh alur CP dan UAT belum selesai. Status ini bukan persetujuan untuk deployment atau penutupan gate. Pemilik tetap melakukan satu Human Stage Gate terakhir setelah evidence penerimaan lengkap.

## Continuation execution update — 3 Desember 2026

### Runtime DEV dan vhost

- API DEV dibangun ulang dari source terkini. Image lokal dan container berjalan cocok pada `sha256:fdf14daea77061b48f87941f6ef74aa3b17daa1cea32fef7c0376ee306098176`.
- `go test ./...`, `go vet ./...`, `go build -o /tmp/nka-api-takeover ./cmd/api` dan `scripts/test/api-smoke.sh` lulus untuk source/runtime terbaru.
- Vhost lokal `https://nkadms.kmsit.localhost` diprovisikan melalui `KMSIT-Server/scripts/site-add.sh`, dilayani service Web DEV, dan diverifikasi HTTPS 200 dengan CA lokal (`tls_verify=0`). API path `/healthz` juga 200 melalui proxy.
- Web menggunakan Node 22.23.5/npm 10.9.9; `npm run lint --workspace @nka/web` dan `npm run build:web` lulus. Build menghasilkan peringatan chunk JavaScript sekitar 2.4 MB.
- Expo Doctor 17/17, mobile TypeScript serta Expo export Android/iOS lulus. Android APK dan iOS Simulator pernah dibangun/dijalankan pada simulator lokal. Belum ada enam-role UAT, perangkat fisik, atau release signing.

### Bukti alur DEV terarah

- Mitra: order realization atomik menghasilkan sale/payment dan stok berubah 20→17; retry tidak menggandakan mutasi stok.
- Closing: status pending menghalangi closing, sale verified dapat difinalisasi, dan closing ganda ditolak.
- Koreksi final: item/qty 5→4, total/pembayaran 50→40, stok 45→46, dan histori koreksi tercatat. Delta fee, payout, remittance, dan saldo historis masih belum diterapkan.
- Sync: sentinel lintas pengguna tidak ikut dikembalikan; penerapan konflik kanonik dan late-sync setelah closing belum selesai.
- Dashboard/report: pemeriksaan scope role/cabang DEV yang tercatat lulus untuk kasus terpilih; belum mencakup semua role dan action.
- Backup PostgreSQL DEV berhasil dipulihkan ke database terisolasi dengan 74 tabel publik. Pemulihan media belum diuji.
- `npm audit` masih menunjukkan 26 advisories: 18 moderate, 7 high, 1 critical pada dependency tree mobile/Expo.

### Status register terkini

`EXECUTION-CHECKPOINT-STATUS.csv` memuat 162 CP: **8 DONE, 113 PARTIAL, 39 NOT_STARTED, 2 BLOCKED**. Status gate terkini: **1 PASS, 19 PARTIAL, 18 NOT RUN, 1 BLOCKED, VG-040 OPEN**. VG-040 tetap kewenangan Owner.

Pekerjaan yang belum lengkap meliputi keseluruhan UI enam role dan aksi bisnis pada Web/Android/iOS, fee/BIOP/setoran/reconciliation lanjutan, foto/offline cache dan late sync, penerapan delta koreksi transaksi pada fee/settlement, physical ERD/DDL/OpenAPI/permission/action-map yang lengkap, temuan routing yang memerlukan source/kontrak/hasil upstream, security/performance acceptance, media restore, serta validasi seluruh VG. Tidak ada bukti yang dibuat-buat dan tidak ada perubahan production, commit, atau push.

Laporan ini merupakan progres implementasi. Hasil build dan smoke saja tidak memenuhi acceptance dan tidak menutup stage gate Owner.
