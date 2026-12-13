# NKA-LANDING-PAGE-001 — Implementasi Landing Page Publik

**Status:** implemented and deployed to local DEV
**Tanggal:** 13 Desember 2026 (Asia/Jakarta)
**Local URL:** https://nkadms.kmsit.localhost/
**Acceptance:** belum dilakukan Owner; build/health checks bukan acceptance.

## Ringkasan

Landing page perusahaan dibangun sebagai route publik di aplikasi React/Vite yang sama. Pengunjung tanpa sesi melihat landing page di `/`; `/login` tetap memakai universal login. Sesi terautentikasi tetap diarahkan ke dashboard di `/`. Guard role dan route dashboard yang ada tidak diubah.

UI mengikuti prototipe Owner di folder `landing/`: hero hijau emerald dan emas, logo perusahaan, ilustrasi produk, katalog interaktif, panel perusahaan/cabang, kontak, mode terang/gelap, dan layout responsif. Seluruh aset prototipe dipertahankan byte-for-byte dan disalin ke `apps/web/public/landing-products/`. Ilustrasi prototipe diberi label “Ilustrasi kemasan”; halaman tidak mengklaimnya sebagai foto resmi produsen. Katalog mengutamakan foto yang tersimpan pada master produk NKA.

## Data dan privasi API publik

Empat endpoint GET baru tersedia di `/api/v1/public`:

- `GET /profile` mengembalikan nama perusahaan, tagline, motto, alamat, dan telepon saja. NPWP, email, ID internal, dan data operasional tidak dibuka.
- `GET /branches` hanya mengembalikan cabang aktif dengan nama tampilan, alamat, telepon, dan koordinat tersimpan bila tersedia. ID dan kode cabang internal tidak dibuka.
- `GET /catalog` hanya mengembalikan produk aktif dengan harga karton positif yang sudah berlaku, PCS per karton, merek/kategori, SKU, dan URL foto yang terhubung.
- `GET /catalog/{productID}/photo` hanya mengirim gambar yang terkait produk aktif; endpoint tidak menerima ID file arbitrer.

Semua route publik hanya menerima GET dan dibatasi 120 permintaan per menit per alamat IP dalam proses API. Respons dibatasi cache publik dengan TTL singkat. Endpoint perusahaan, cabang, produk, pricing, dan file yang lama tetap dilindungi autentikasi. Kontrak empat endpoint dicatat di OpenAPI.

Landing memakai satuan harga karton dan PCS per karton. Tidak menampilkan harga PCS, stok, barcode, atau harga statis dari katalog prototipe. Angka harga hanya dibaca dari versi harga canonical yang efektif.

### Koreksi foto landing

Tindak lanjut Owner mengidentifikasi empat aset fallback prototipe yang tidak cocok dengan foto produk master. Aset asli prototipe tidak diubah; empat foto terverifikasi dari `official-photos/` ditambahkan di `apps/web/public/landing-products/official-master/` sebagai fallback SKU yang sesuai. Manifest master menandai keempat foto `OFFICIAL_PRODUCER_CROP_HASH_VERIFIED`.

URL foto API sekarang memuat UUID berkas foto sebagai versi cache. Endpoint hanya menyajikan foto berkas tersebut bila masih tertaut ke produk aktif. Ini mencegah cache per-product URL menahan foto lama setelah gambar master diganti. Keempat respons foto pada vhost DEV telah diunduh dan SHA-256-nya cocok dengan aset master.

## Data DEV dan lokasi

Pemeriksaan baca-saja DEV mendapatkan 26 produk aktif; semuanya memiliki harga karton positif yang berlaku. Dua cabang aktif memiliki koordinat tersimpan, sehingga map cabang memakai koordinat tersebut. Tidak ada cabang yang ditambahkan atau diubah.

Profil perusahaan DEV belum memuat alamat maupun nomor telepon. Landing memakai fallback persis yang diberikan Owner: `Jl. Santosa Asih I No. 18` dan `082113571217`. Tidak ada koordinat HQ terverifikasi; pin tidak ditebak. Link peta kantor pusat membuka pencarian alamat, dan UI menjelaskan bahwa titik koordinat belum diverifikasi. Cabang yang belum punya koordinat tetap memiliki kartu informasi dan tidak diberi marker palsu.

Map menggunakan MapLibre serta style OpenFreeMap; peta hanya dimuat jika tersedia koordinat cabang. Link pencarian alamat dan kontak dibuka atas tindakan pengguna.

## SEO dan aksesibilitas

- Metadata judul/deskripsi, Open Graph, Twitter card, canonical landing, `robots.txt`, dan sitemap root ditambahkan.
- HTML awal mengatur `noindex,nofollow`; landing mengubah metadata saat route publik dimuat. Route login dan aplikasi internal tetap noindex.
- Navigasi keyboard/native anchor, label kontrol pencarian, alt gambar, kontras tema, layout mobile, serta pengurangan gerak mengikuti preferensi sistem ditangani.

## Perubahan berkas utama

- `apps/web/src/pages/PublicLandingPage.tsx`
- `apps/web/src/pages/public-landing.css`
- `apps/web/src/App.tsx`
- `apps/api/internal/server/public_handlers.go`
- `apps/api/internal/server/server.go`
- `contracts/openapi/nka-api-v1.yaml`
- `apps/web/index.html`
- `apps/web/public/robots.txt`
- `apps/web/public/sitemap.xml`
- `apps/web/public/landing-products/` (salinan aset prototipe, sumber tetap di `landing/`)

## Verifikasi

Build Web dan API, TypeScript, parser OpenAPI, HTTP HEAD vhost lokal, health endpoint API lokal, dan pencocokan SHA-256 empat foto runtime berhasil. Detail perintah/hasil tersimpan di `evidence/landing-page-001/`.

Pemeriksaan ini tidak menjalankan tes browser fungsional, mobile, atau acceptance Owner. Tidak ada migrasi database. Pada penyelesaian awal local DEV belum ada perubahan production. Owner kemudian secara eksplisit memerintahkan commit, push dan deployment production; rincian akhir ada di `NKA-PRODUCTION-DEPLOYMENT-LANDING-001-REPORT.md`.

Build memperingatkan bundle JavaScript besar pada aplikasi yang sudah memuat MapLibre di beberapa halaman; build tetap berhasil. Docker `npm ci` juga melaporkan advisories dari dependency tree terkunci; dependency tidak diubah pada pekerjaan ini.

## Acceptance Owner

Acceptance visual, navigasi, pencarian/filter, tampilan peta, konten dan pengalaman di browser tetap menunggu pemeriksaan Owner pada local DEV. Status ini tidak dinyatakan PASS hanya berdasarkan build atau health endpoint.
