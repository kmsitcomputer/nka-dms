# NKA-DOC-REMED-001 — Documentation Remediation

- **Tanggal:** 3 Desember 2026 (Asia/Jakarta)
- **Acuan:** `NKA-DOC-AUDIT-001.md`, dokumentasi yang tersedia pada workspace `doc/`, dan pemeriksaan read-only `ssh kmsit`.
- **Batas:** remediasi dokumentasi saja. Tidak ada perubahan aplikasi, desain, migrasi, commit, push, deployment atau mutasi layanan VPS. Logo/mockup terkunci, GAP, modul, IMP, CP dan acceptance gate tidak diubah.
- **Status:** Remediasi dokumentasi yang didukung bukti dilakukan; evidence gap yang memerlukan sumber Owner atau artefak implementasi tetap terbuka.

## Perubahan yang dilakukan

| File | Perubahan | Dasar/bukti |
|---|---|---|
| `doc/07-VISUAL-ASSETS/README.md` | Ditambahkan tabel pemetaan 8 sumber ke path relatif dan pemakaian yang disebut design lock; dijelaskan bahwa gambar raster tidak menjadi kontrak aksi dan aset pendukung yang tidak tersedia tetap evidence gap. | `ASSET-REGISTRY.csv`; `NKA-UIUX-001-DESIGN-LOCK.md:4-25`; pemeriksaan file lokal. Tidak ada aset yang diubah atau dibuat. |
| `doc/08-IMPLEMENTATION/REQUIREMENT-TRACEABILITY.csv` | Ditambahkan kolom `Verification gate terkait`; relasi diturunkan hanya dari irisan CP yang telah tercatat di baris GAP dan registry 40 VG. Catatan menjelaskan bahwa mapping tetap domain-level dan bukan traceability per aksi. | Requirement traceability lama, `MODULE-TRACEABILITY.csv`, `162-CHECKPOINTS.csv`, `40-VERIFICATION-GATES.csv`; aturan irisan ID CP. Tidak ada relasi aksi bisnis baru yang ditetapkan. |
| `doc/13-AUDIT-VERIFICATION/NKA-FAV-001.md` | Diperjelas bahwa 24 gate adalah angka rencana FAV konseptual dan 40 gate adalah registry acceptance IMP/UAT yang berbeda; sumber primer 24 gate tidak tersedia. | Teks konsolidasi FAV:2; registry VG berisi VG-001–VG-040; tidak tersedia daftar primer 24 gate. |
| `doc/13-AUDIT-VERIFICATION/TECHNICAL-FINDING-REGISTER.md` | Catatan SSH lama diganti catatan bertanggal yang membedakan runtime OSRM/gateway dari coverage, API, autentikasi, rate limit dan optimization yang belum terbukti. FAV-T01–T12 tetap OPEN. | Pemeriksaan `ssh kmsit`; Docker inspect; runtime request; `/opt/kmsit-routing/smoke.sh`, compose, release env dan proxy config yang dibaca saja. |
| `doc/13-AUDIT-VERIFICATION/PACKAGE-AUDIT.md` | Catatan SSH yang sudah kedaluwarsa diberi hasil pemeriksaan lanjutan; keterbatasan sumber ditegaskan sebagai ketiadaan dalam workspace paket. | Hasil SSH saat remediasi dan status sumber yang benar-benar tersedia di workspace. |
| `doc/MANIFEST.json` | Diperbarui untuk semua file dokumentasi setelah remediasi, termasuk dua laporan audit/remediasi dan perubahan berkas di atas. Metadata jumlah baseline dipertahankan. | Inventaris aktual `doc/` setelah penghapusan tiga `.DS_Store`. |
| `doc/SHA256SUMS.txt` | Dibuat ulang untuk semua file manifest dan memasukkan checksum `MANIFEST.json`; self-checksum tidak dimasukkan ke dalam file manifest itu sendiri. | Hash SHA-256 aktual file setelah semua konten ditulis. |

## File yang dihapus

| Path | Dasar |
|---|---|
| `doc/.DS_Store` | Metadata tampilan folder macOS; bukan dokumen, evidence, atau aset pada baseline. |
| `doc/07-VISUAL-ASSETS/.DS_Store` | Metadata tampilan folder macOS; bukan dokumen, evidence, atau aset pada baseline. |
| `doc/07-VISUAL-ASSETS/mockups-locked/.DS_Store` | Metadata tampilan folder macOS; bukan dokumen, evidence, atau aset pada baseline. |

Tidak ada file resmi, histori, bukti, atau aset terkunci yang dihapus.

## Telusur sumber Owner dan batas evidence

Sumber keputusan Owner yang dapat ditemukan dalam workspace adalah dokumen konsolidasi GAP register, NKA-BR/FBA/FSA/DBA/API/FS, design lock, FAV/FDR/ADL/IMP dan laporan audit. BR:2 menyatakan register BR asli bernomor tidak tersedia; FSA:2, DBA:2, FS-UI:3, FAV/FDR dan `PACKAGE-AUDIT.md` menjelaskan bahwa sumber lengkap/verbatis tidak ikut paket. Tidak ada berkas approval asli yang dapat dicocokkan secara independen. Karena itu tidak ditambahkan kutipan, referensi eksternal, atau detail keputusan baru. Konten GAP dan keputusan yang tersedia dipertahankan.

## KMSITRouting — pemeriksaan read-only

`ssh -o BatchMode=yes -o ConnectTimeout=8 kmsit` terhubung ke `kmsitcomputer.com`. `docker ps` dan `docker inspect` pada waktu pemeriksaan menunjukkan gateway, OSRM car dan OSRM motorcycle berstatus `Up/healthy`. Runtime gateway image tercatat `kmsit-routing-gateway:rc3` dengan digest `sha256:b94d74626b782cd82ed321fd0ddd6ef3fa551308c7289f35dceca64020019ba3`. Release env menyebut build dataset `c14-20261101-0773c9b8`; Compose menghubungkan dua profile OSRM dan health-check memakai OSRM route. Route request tiga koordinat berhasil dalam kedua container, tetapi ini hanya bukti routing OSRM beberapa titik, bukan bukti optimizer mengurutkan stop.

`/opt/kmsit-routing/smoke.sh` menyebut endpoint `POST /api/v1/route` untuk request tanpa auth, tetapi tidak menyimpan response sukses. Request aktual pada path itu dan path capabilities/coverage yang diperiksa selama audit menghasilkan 404. Nginx proxy config hanya membuktikan forwarding ke gateway. Source Go tidak tersedia sebagai source file pada host yang diperiksa; image memuat binary gateway. Dataset bernama Bandung Raya serta kandidat `20km` tidak memberikan polygon atau hasil coverage test. Credential/API contract untuk menguji auth dan rate limit tidak tersedia dan tidak dicoba. Jadi endpoint gateway, autentikasi, rate limiting, cakupan Bandung Raya aktual dan multi-stop optimization tetap evidence gap. Tidak ada konfigurasi diubah, restart atau deployment.

## Hal yang sengaja tidak diremediasi dengan asumsi

- DDL, ERD fisik, OpenAPI lengkap, permission per aksi dan UI page/form/action detail tidak dibuat karena sumber teknis yang cukup tidak tersedia. Dokumen existing tetap menunjukkan gap tersebut.
- 24 gate FAV tidak direkonstruksi satu-per-satu karena daftar primernya tidak tersedia. Hanya pemisahan kelompok 24 FAV vs 40 IMP/UAT didokumentasikan.
- Mockup raster tidak diubah. Isi implementasi yang ditunjukkan teks/angka ilustratif harus ditentukan dari requirement tertulis yang tersedia; audit ini tidak menetapkan detail layar baru.
- Checkpoint tetap `NOT STARTED`; 40 gate tetap `NOT RUN`; FAV-T01–T12 tetap `OPEN`.

Lihat `NKA-DOC-REAUDIT-001.md` untuk pemeriksaan hasil setelah perubahan.
