# NKA-DMS production hosting di kmsit

Domain resmi: `https://niagakitaabadi.com` dan `https://www.niagakitaabadi.com`.
TLS berhenti di host BT nginx; stack aplikasi hanya bind ke localhost port 18087.
Sumber aplikasi ditempatkan di `/www/wwwroot/nka-dms/release`, sedangkan
maintenance page dan root-only production `.env` tetap di direktori induk.

## Topologi
```
Cloudflare (edge TLS) -> host BT nginx (TLS, Origin CA cert)
   -> 127.0.0.1:18087 = nginx container NKA (Dockerfile.web: SPA + /api/ -> api:8080)
      -> api (Go) -> postgres (PostGIS) / redis ; worker
```
TLS berhenti di vhost host BT. Container NKA hanya HTTP, bind localhost:18087
(port 80/443 host dimiliki BT nginx). Pola sama dengan cepatjual (18082).

## Berkas
- `niagakitaabadi.com.conf` — vhost BT (apex + www). Pasang ke
  `/www/server/panel/vhost/nginx/niagakitaabadi.com.conf`.
- `docker-compose.kmsit.yml` — stack adaptasi (nginx build Dockerfile.web, bind 18087).
- `maintenance.html` — halaman fallback saat upstream 18087 belum hidup
  (error_page 502/503/504). Pasang ke `/www/wwwroot/nka-dms/maintenance.html`.
- `.env.production.example` — template secret; salin ke `.env` dan isi nilai nyata.
- SSL: `deploy/ssl.cert` + `deploy/ssl.key` (Cloudflare Origin CA, SAN
  `*.niagakitaabadi.com` + apex, berlaku s/d 2041-12-07). `ssl.key` ter-ignore git.

## Status persiapan di server
- SSL terpasang: `/www/server/panel/vhost/ssl/niagakitaabadi.com/{ssl.cert,ssl.key}` (key 0600).
- Vhost aktif dengan fallback maintenance; domain menampilkan halaman maintenance
  sampai stack NKA dijalankan di 18087.

## Deployment, backup, dan rollback
- Compose project: `nka-dms-prod`; env: `/www/wwwroot/nka-dms/.env` (root:root, 0600).
- Compose file: `release/deploy/kmsit/docker-compose.kmsit.yml`.
- Migrasi dijalankan oleh service one-shot `migrate` sebelum API dan worker.
- Backup tersimpan di `/www/wwwroot/nka-dms/backups`, file mode 0600 dan checksum SHA-256.
- Backup mencakup dump PostgreSQL dan arsip media. Jangan menghapus backup otomatis;
  kebijakan retensi menunggu keputusan Owner.
- Untuk rollback aplikasi, stop hanya project `nka-dms-prod` agar vhost kembali
  menampilkan maintenance page. Jangan menjalankan `down -v` dan jangan menyentuh
  container, volume, network, atau nginx milik layanan lain.
- Database backup diverifikasi dengan restore ke database disposable lokal dalam
  stack yang sama; hasil restore tidak diarahkan ke production.

## Release mobile
- Android application ID dan iOS bundle ID tetap `com.niaga.kitaabadi.dms`.
- Release signing memakai environment `NKA_ANDROID_RELEASE_*` dan keystore resmi.
  Tanpa keystore resmi, APK/AAB sengaja unsigned dan bukan artefak Play Store.
- iOS distribusi memerlukan identity/provisioning resmi Apple; tanpa keduanya,
  hanya build unsigned yang dapat disiapkan dan tidak boleh dianggap siap App Store.
- Build mobile harus menggunakan `EXPO_PUBLIC_API_URL=https://niagakitaabadi.com`.

## Catatan kapasitas & risiko
- kmsit bersama: 4 vCPU / 11 GB RAM (~4.8 GB tersedia), disk ~67 GB bebas.
  Rekomendasi repo 8 vCPU/16 GB — pantau beban saat stack NKA naik.
- Apex `niagakitaabadi.com` sebelumnya jatuh ke catch-all cepatjual; vhost ini
  mengambil alih apex+www ke NKA (maintenance sampai deploy). Subdomain lain tetap.
- Rollback vhost: hapus `/www/server/panel/vhost/nginx/niagakitaabadi.com.conf`,
  `nginx -t && nginx -s reload` (domain kembali ke catch-all semula).
