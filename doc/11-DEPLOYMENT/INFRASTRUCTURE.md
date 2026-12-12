# Deployment & Infrastructure baseline
Single VPS Debian 13, Docker Compose, Nginx HTTPS, Web/API/worker, PostgreSQL/PostGIS, Redis, persistent volume DB/media/config/backup. Backup otomatis harian DB dan file, internal VPS saja; restore verification, health/readiness, rollback. Risiko kerusakan VPS/disk yang sama dapat menghilangkan data dan backup. Tidak menambah storage eksternal/layanan berbayar sebagai syarat awal.

Estimasi sebelumnya: minimum 4 vCPU/8 GB/160 GB SSD, rekomendasi 8 vCPU/16 GB/320 GB NVMe, belum benchmark. Tidak menganggap kapasitas sebagai hasil uji. Android APK/AAB, iOS build/signing memerlukan toolchain lokal. FCM/APNs diuji nyata; credential/signing belum diverifikasi. Tidak ada deployment tanpa persetujuan Owner.

## DEV database dan media backup/restore

Gunakan hanya `scripts/backup/nka-backup-full.sh` untuk satu paket PostgreSQL custom archive (`pg_dump -Fc`), media volume dan SHA-256. Simpan backup pada direktori internal yang ditentukan `NKA_BACKUP_DIR`; jangan menaruh arsip DEV atau dump database pada Git. Periksa checksum sebelum membaca atau memulihkan arsip:

```sh
shasum -a 256 -c nka_dms_<timestamp>.dump.sha256
shasum -a 256 -c nka_media_<timestamp>.tar.gz.sha256
docker exec -i docker-postgres-1 pg_restore --list < nka_dms_<timestamp>.dump
```

Untuk pemulihan uji, buat nama database dan target media yang baru dan unik. Jangan arahkan `pg_restore` atau skrip media ke database/volume aktif. Contoh database terisolasi:

```sh
docker exec docker-postgres-1 createdb -U nka nka_restore_<run-id>
docker exec -i docker-postgres-1 pg_restore -U nka -d nka_restore_<run-id> --no-owner --no-privileges < nka_dms_<timestamp>.dump
docker exec docker-postgres-1 psql -U nka -d nka_restore_<run-id> -v ON_ERROR_STOP=1 -c '\dt'
```

Pulihkan media ke direktori kosong yang hanya digunakan untuk verifikasi atau ke volume khusus yang belum dipakai aplikasi. Bandingkan jumlah file dan SHA-256 per file terhadap sumber. Setelah verifikasi, hapus hanya database/volume uji yang dibuat untuk `run-id` tersebut. Catat checksum, target terisolasi, jumlah tabel/data/media, hasil referential-integrity check, dan pembersihan target pada evidence. Jangan menganggap uji DEV sebagai disaster-recovery drill production.

Dump database dan media tidak memuat seluruh konfigurasi deployment atau secret. Untuk pemulihan service, gunakan konfigurasi environment/secret existing yang disetujui, periksa migration compatibility, lalu mulai service pada lingkungan terisolasi dan jalankan pemeriksaan readiness serta baca/tulis scoped sebelum mengalihkan trafik. Jangan menyalin secret ke evidence atau menjalankan prosedur ini pada production tanpa otorisasi terpisah.
