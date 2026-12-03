# Deployment & Infrastructure baseline
Single VPS Debian 13, Docker Compose, Nginx HTTPS, Web/API/worker, PostgreSQL/PostGIS, Redis, persistent volume DB/media/config/backup. Backup otomatis harian DB dan file, internal VPS saja; restore verification, health/readiness, rollback. Risiko kerusakan VPS/disk yang sama dapat menghilangkan data dan backup. Tidak menambah storage eksternal/layanan berbayar sebagai syarat awal.

Estimasi sebelumnya: minimum 4 vCPU/8 GB/160 GB SSD, rekomendasi 8 vCPU/16 GB/320 GB NVMe, belum benchmark. Tidak menganggap kapasitas sebagai hasil uji. Android APK/AAB, iOS build/signing memerlukan toolchain lokal. FCM/APNs diuji nyata; credential/signing belum diverifikasi. Tidak ada deployment tanpa persetujuan Owner.
