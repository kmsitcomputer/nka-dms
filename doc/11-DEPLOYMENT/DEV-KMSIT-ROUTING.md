# KMSITRouting — konfigurasi DEV lokal

Backend NKA-DMS mem-proxy routing; API key tidak boleh ditanam di web/mobile.

**Keputusan integrasi:** seluruh perencanaan/rute jalan aplikasi NKA-DMS memakai layanan **KMSITRouting** (gateway dan OSRM milik KMSIT), melalui API backend NKA-DMS. Jangan menggantinya dengan OSRM publik atau endpoint lokal lain. Rute tidak boleh memanggil gateway langsung dari Web/Android/iOS.

## Gateway credentials

Simpan API key KMSITRouting hanya pada `deploy/docker/.env` lokal yang diabaikan Git, dengan permission file `0600`; jangan cetak key ke log, screenshot, source atau image layer. Public edge dapat menampilkan halaman Cloudflare 403 dari jaringan tertentu; itu tidak membuktikan key ditolak oleh gateway internal. Uji DEV 2026-12-07 membuktikan key lokal diterima oleh gateway melalui SSH tunnel. Jangan menonaktifkan TLS verification pada koneksi HTTPS.

## Gateway KMSITRouting melalui SSH (DEV)

Gateway pada host KMSITRouting menerima `GET /api/v1/routes`, header `X-API-Key`, `profile=car|motorcycle`, dan koordinat berformat `lon,lat;lon,lat`. Untuk meneruskan koneksi dari API container DEV ke gateway internal host, buka tunnel lokal read-only. Listener harus dapat dijangkau dari Docker Desktop; bind `127.0.0.1` saja **tidak cukup** untuk `host.docker.internal`:

```bash
ssh -N -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 \
  -L 0.0.0.0:15002:127.0.0.1:8080 kmsit
```

Atur `NKA_KMSIT_ROUTING_BASE_URL=http://host.docker.internal:15002` dan `NKA_KMSIT_ROUTING_API_KEY` dari key yang Owner sediakan pada `.env` lokal. Terapkan hanya pada DEV. Directions menggunakan gateway utama; optimasi multi-stop menggunakan OSRM Trip KMSITRouting melalui tunnel profil di bawah. Respons NKA wajib membungkus geometri dalam `{ "data": ... }` agar sesuai dengan `apiFetch` Web/Mobile.

## Tunnel OSRM lokal (DEV)

Jika akses SSH `kmsit` tersedia, jalankan tunnel lokal ke container OSRM yang sehat pada remote host. Tentukan alamat IP container terkini dengan inspeksi read-only `docker inspect` pada host routing, lalu forward profile car dan motorcycle ke port 15000 dan 15001. Listener juga harus dapat dijangkau dari Docker Desktop:

```bash
ssh -N -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 \
  -L 0.0.0.0:15000:<osrm-car-ip>:5000 -L 0.0.0.0:15001:<osrm-motorcycle-ip>:5000 kmsit
```

Biarkan proses SSH aktif. Karena IP container dapat berubah setelah recreate, periksa lagi sebelum membuka tunnel. Di sesi terminal lain, tulis environment DEV yang tidak di-commit:

```dotenv
NKA_KMSIT_ROUTING_OSRM_CAR_URL=http://host.docker.internal:15000
NKA_KMSIT_ROUTING_OSRM_MOTORCYCLE_URL=http://host.docker.internal:15001
```

Di Docker Desktop, `host.docker.internal` menghubungkan API container ke listener host. Bind `0.0.0.0` membuat port tunnel terjangkau pada interface host; gunakan hanya selama DEV dibutuhkan dan batasi akses dengan firewall host. Jangan menggunakan konfigurasi ini untuk service production. Terapkan hanya pada stack DEV:

```bash
docker compose --env-file deploy/docker/.env -f deploy/docker/docker-compose.dev.yml up -d api
```

Verifikasi capability dan alur dengan sesi Sales DEV:

```bash
curl -sS -H "Authorization: Bearer <token-sales>" http://127.0.0.1:19080/api/v1/routing/capabilities
```

Harapan: `configured` dan kedua profil `car` serta `motorcycle`. Gunakan `/api/v1/routing/directions` dan `/api/v1/routing/optimize` untuk uji API terarah. Jangan mengubah container remote atau layanan production.

## Catatan runtime DEV 2026-12-07

API DEV sebelumnya gagal menghubungi `host.docker.internal:15001` karena SSH tunnel OSRM tidak aktif dan gateway URL/API key belum masuk ke environment container. Tunnel sementara dengan gateway port 15002 serta OSRM car/motor port 15000/15001 dipulihkan menggunakan SSH `kmsit`. Key lokal diterima gateway internal: car HTTP 200 (12,327.3 m / 849.9 s), motorcycle 200 (12,023.5 m / 852.9 s). Pemeriksaan UI menemukan mismatch tambahan: proxy directions mengirim body KMSITRouting tanpa envelope `data`, sehingga Web/Mobile membaca geometri sebagai `undefined`. Proxy diperbaiki mengikuti kontrak NKA dan DEV API dibangun ulang. Image API sekarang `sha256:ab8a41a384e75d9b5c98a2d0ee4857713e74adc5a012f35c86ac98e1c278ed12`. Directions dan optimize untuk kedua profil mengembalikan `data.geometry.type=LineString`; Web Sales menghitung 10.5 km/14 menit dan merender garis oranye. Bukti: `doc/13-AUDIT-VERIFICATION/evidence/qwen-final/cp122-kmsit-routing-runtime-20261207.json` dan `cp122-kmsit-routing-web-ui-20261207.png`. Tidak ada konfigurasi/data KMSITRouting remote atau data bisnis yang diubah. Local SSH tunnel tetap diperlukan selama DEV memakai alamat-forward ini.

## UI

Web: `/customers/map` — lokasi sekarang, pilih marker pelanggan, rute motor/mobil, optimasi multi-stop. Mobile Sales: tab `Kunjungan` memakai MapLibre native, pelanggan geolokasi, posisi perangkat, profil kendaraan dan garis hasil routing API. Android HTTP hanya diizinkan pada build DEV dengan `NKA_ALLOW_DEV_HTTP=1`; gunakan HTTPS untuk release/perangkat fisik.

## Insiden koneksi DEV 2026-12-10

API container berjalan dengan URL yang menunjuk ke forward lokal KMSITRouting: gateway `host.docker.internal:15002`, OSRM mobil `:15000`, dan OSRM motor `:15001`. Saat error `connect: connection refused` dilaporkan, ketiga port lokal tidak listening; inspeksi read-only via `ssh kmsit` menunjukkan gateway dan OSRM KMSITRouting sehat. Penyebabnya tunnel SSH lokal berakhir, bukan aplikasi berpindah provider atau layanan routing remote down. Tunnel read-only DEV dipulihkan ke gateway `127.0.0.1:8080`, OSRM car `10.201.0.36:5000`, dan motorcycle `10.201.0.34:5000`; alamat OSRM diperoleh dari inspeksi Docker remote saat itu dan dapat berubah setelah recreate. Proses SSH lokal tidak otomatis hidup kembali setelah sesi berakhir atau Mac restart, walaupun konfigurasi API tetap menunjuk ke port tersebut. Sebelum menyatakan routing pulih, verifikasi ketiga port dan jalankan probe API terautentikasi. Untuk persistensi lintas restart, kelola tunnel sebagai LaunchAgent lokal dengan SSH keepalive dan pemeriksaan target; jangan mengubah konfigurasi layanan KMSITRouting remote. Tidak ada konfigurasi/data KMSITRouting remote atau production yang diubah.

## Investigasi ulang `connection refused` dari API container — 2026-12-10

Pada laporan terbaru, proses SSH ternyata **masih hidup** dan port `15002` terlihat listening di Mac, tetapi listener hanya terikat ke `127.0.0.1`/`::1`. API container mengakses `host.docker.internal` (IPv4 Docker Desktop `192.168.65.254`), bukan loopback Mac; karena itu koneksi container ke port `15000`, `15001`, dan `15002` ditolak walaupun SSH tunnel tampak aktif di host. Gateway dan kedua container OSRM KMSITRouting terpantau sehat pada host remote. Jadi akar masalah kali ini adalah alamat bind tunnel lokal yang tidak dapat dijangkau Docker, bukan perubahan provider, API key, geometri, atau layanan KMSITRouting remote.

Tunnel DEV diganti agar listener menerima koneksi dari Docker Desktop (`0.0.0.0`) menuju gateway `127.0.0.1:8080` dan OSRM car/motor container yang sedang sehat (`10.201.0.36:5000` / `10.201.0.34:5000`). Dari API container, gateway mengembalikan HTTP 200 untuk koordinat contoh dan LineString; probe NKA DEV terautentikasi `/api/v1/routing/directions` juga HTTP 200, provider capability menyatakan `KMSITRouting`, serta geometri `LineString` dengan 2 titik, 0.8 m dan 0.1 s. Tidak ada perubahan image/container aplikasi, konfigurasi/data remote, atau production. Tunnel berjalan pada sesi lokal aktif dan perlu dijalankan kembali bila sesi berakhir atau Mac restart. Karena bind `0.0.0.0` membuka listener pada interface host, batasi dengan firewall dan hentikan tunnel saat tidak dipakai. Evidence tersanitasi: `doc/13-AUDIT-VERIFICATION/evidence/imp011/kmsit-routing-docker-bind-fix-20261210.json`.

## Follow-up request failure on gateway port — 2026-12-11

Error yang dilaporkan berasal dari API container saat membuka TCP ke `host.docker.internal:15002` (`192.168.65.254:15002`). Port `15002` adalah forward lokal menuju **gateway KMSITRouting** (`127.0.0.1:8080` di host remote); itu bukan endpoint OSRM langsung. `connect: connection refused` terjadi sebelum HTTP/API-key diproses: pada saat request, tidak ada listener yang dapat dicapai di alamat/port host tersebut. Konfigurasi API tetap menunjuk ke KMSITRouting, jadi error ini sendiri bukan bukti pergantian provider atau key ditolak. Tunnel adalah proses SSH lokal yang sementara; ia dapat berhenti/terputus atau bind-nya tidak dapat dijangkau setelah sesi/restart, sementara URL di container tetap sama. Ini menjelaskan mengapa rute sempat berfungsi lalu gagal lagi.

Saat tindak lanjut, inspeksi read-only menemukan SSH forward aktif pada wildcard interface untuk `15000`/`15001`/`15002`; konfigurasi berjalan mengarah ke gateway dan kedua container OSRM KMSITRouting yang sehat. Dari container API DEV dengan key yang sudah tersedia di environment (nilainya tidak dicatat), request persis ke gateway untuk koordinat dan profile motorcycle yang dilaporkan menghasilkan HTTP 200 dan GeoJSON `LineString`. Probe OSRM motorcycle dari container juga berhasil mengembalikan HTTP 200. Request tanpa key menerima HTTP 401, yang mengonfirmasi port/gateway dapat dijangkau sebelum autentikasi. Tidak ada source aplikasi, key, konfigurasi/data KMSITRouting remote, atau production yang diubah.

Untuk diagnosis berikutnya, bedakan tiga lapisan secara berurutan: (1) listener host `15002` terikat ke interface yang dapat dicapai Docker, (2) gateway menerima koneksi dan key, (3) API NKA mengembalikan geometri. Jika lapisan pertama gagal, pulihkan SSH forward DEV sesuai perintah di atas; jangan mengganti provider atau mengarahkan aplikasi ke OSRM publik. Bukti probe tersanitasi: `doc/13-AUDIT-VERIFICATION/evidence/imp011/kmsit-routing-followup-20261211.json`.

## Recurrence and recovery — 2026-12-11

Error yang sama muncul kembali pada request motorcycle `GET /api/v1/routes` ke `host.docker.internal:15002`. Pemeriksaan ulang menemukan environment API masih mengarah ke KMSITRouting (`:15002`, OSRM `:15000`/`:15001`) dan SSH read-only memastikan gateway serta OSRM car/motorcycle tetap `healthy` pada host KMSIT. Namun tidak ada socket lokal yang listening di ketiga port itu. Proses bernama `ssh kmsit` yang tampak di daftar proses adalah sesi SSH biasa, bukan proses `ssh -N` dengan port-forward; URL di API tetap tersimpan walaupun tunnel telah berakhir. Karena itu koneksi TCP ditolak sebelum request mencapai gateway, sehingga ini bukan masalah key, profile motorcycle, koordinat, atau perubahan provider.

Forward DEV dipulihkan menggunakan SSH keepalive dan alamat OSRM yang diperiksa ulang saat pemulihan: gateway `127.0.0.1:8080`, car `10.201.0.36:5000`, motorcycle `10.201.0.34:5000`. Verifikasi dari dalam container API berhasil: gateway menerima key dari environment container dan mengembalikan `LineString` dua titik untuk koordinat laporan (`distance_m=0.8`); endpoint OSRM motorcycle juga mengembalikan `code=Ok` dan geometri (`distance=0.8 m`). Nilai key tidak dimasukkan ke bukti atau output. Listener aktif sebagai proses latar `ssh -fN` dengan `ServerAliveInterval=30` dan `ServerAliveCountMax=3`; ini memulihkan DEV sekarang, tetapi tidak menjadikan tunnel permanen setelah Mac restart/logout. Sebelum mengulang pengujian UI, cek listener `15002`, kemudian probe dari container API. Jika tunnel dihentikan, jalankan kembali perintah tunnel pada bagian konfigurasi di atas; jangan mengubah setting layanan KMSITRouting remote.

Bukti tersanitasi untuk recurrence dan pemulihan ini: `doc/13-AUDIT-VERIFICATION/evidence/imp011/kmsit-routing-recurrence-recovery-20261211.json`. Perubahan hanya berupa proses SSH forwarding DEV di Mac dan dokumentasi/evidence; tidak ada deployment atau perubahan production.

## Supervisi tunnel DEV di macOS — 2026-12-11

Karena forward manual dapat berhenti tanpa mengubah environment API, NKA-DMS DEV pada Mac ini sekarang menjalankan tunnel melalui LaunchAgent `com.kmsit.nka-dms-routing-tunnel`. Sumbernya `deploy/dev/com.kmsit.nka-dms-routing-tunnel.plist` dan `scripts/dev/kmsit-routing-tunnel.sh`; salinan aktif ada di `~/Library/LaunchAgents/`. LaunchAgent menjaga proses tetap berjalan dalam sesi login pengguna dan memulai ulang proses yang keluar. Setiap start/restart lebih dulu membaca ulang alamat IP container OSRM car dan motorcycle memakai `ssh kmsit docker inspect` read-only, sehingga forward tidak terus memakai IP lama setelah container OSRM diganti. SSH memakai BatchMode dan keepalive 30 detik, gagal cepat jika forward tidak dapat dibuka.

Perbaikan diuji dengan menghentikan proses tunnel DEV yang sedang berjalan: LaunchAgent memulai proses SSH baru, ketiga port kembali listening, dan request motorcycle dari container API ke gateway KMSITRouting kembali menghasilkan `LineString`. Status service LaunchAgent dapat diperiksa dengan `launchctl print gui/$(id -u)/com.kmsit.nka-dms-routing-tunnel`; log lokal berada di `/tmp/nka-dms-kmsit-routing-tunnel.log`. Hentikan dengan `launchctl bootout gui/$(id -u)/com.kmsit.nka-dms-routing-tunnel`; aktifkan lagi dengan `launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.kmsit.nka-dms-routing-tunnel.plist`. Agent berjalan setelah pengguna login, bukan sebelum login. Ia tidak mengubah host KMSITRouting, image/API NKA, atau production. Listener tetap memakai bind `0.0.0.0` agar Docker Desktop dapat menjangkaunya; batasi akses port 15000–15002 dengan firewall Mac dan hentikan agent saat DEV tidak dipakai.

Bukti pemulihan otomatis: `doc/13-AUDIT-VERIFICATION/evidence/imp011/kmsit-routing-launchagent-recovery-20261211.json`.
