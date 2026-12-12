# NKA-IMP-EXECUTION-001 — Qwen Final Implementation, Remediation & Verification Takeover

Tanggal: 6 Desember 2026 (Asia/Jakarta)
Pelaksana: Qwen Code (takeover implementasi)
Lingkup laporan ini: putaran takeover ini saja. Pekerjaan Composer, Cursor, Grok dan Codex sebelumnya dipertahankan dan tidak ditimpa.

---

## 1. Executive summary

Putaran ini **tidak** menyelesaikan 33 checkpoint PARTIAL secara keseluruhan. Yang diselesaikan adalah sejumlah defect nyata yang dapat dibuktikan dengan pengujian runtime, ditambah koreksi terhadap registry yang selama ini dirawat manual dan saling bertentangan.

Temuan terpenting bukan kekurangan implementasi, melainkan **klaim evidence yang tidak benar**:

1. **VG-036 menyatakan `query-string` sudah dihapus dari dependency.** Faktanya paket itu masih terdeklarasi di `apps/mobile/package.json` dan membawa satu advisory HIGH. Penghapusan baru benar-benar dilakukan pada putaran ini.
2. **`product_photos.file_id` tidak memiliki foreign key ke `files`.** Skema memuat kolom UUID tanpa pemaksa referensial, sehingga link foto dapat menunjuk file yang tidak ada. Ini tidak terdeteksi karena tidak ada constraint.
3. **UJ-SAJ-250 memiliki dua link foto yang isinya byte-identik.** Tidak ada UNIQUE constraint, jadi duplikasi lolos.
4. **14 file evidence Codex tidak pernah didaftarkan di `doc/MANIFEST.json`** (289 entri terdaftar dari 303 berkas di `evidence/codex-final/`), dan empat dokumen registry sudah tidak cocok dengan checksumnya sendiri — termasuk `EVIDENCE-REGISTER.md`, file yang tugasnya justru mendaftarkan evidence.
5. **Mandat §12 menyebut 22 aset gambar sebagai "aset final yang disediakan Owner".** Paket master produk Owner sendiri menyatakan sebaliknya: `PROMPT-CODEX.md` menulis bahwa PNG di `assets-reference/` adalah "potongan listing resolusi rendah, bukan packshot resmi" dan melarang gambar generatif. Aset yang kini aktif di DEV **bukan** file-file itu (ukuran 870 KB–1,2 MB vs 6–16 KB; hash tidak cocok sama sekali). Identitas visualnya benar, tetapi provenance-nya tidak tercatat.

Angka akhir checkpoint dan gate **tidak berubah** (129 DONE / 33 PARTIAL; 26 PASS / 13 PARTIAL / 1 OPEN). Status tidak diturunkan maupun dinaikkan tanpa evidence yang mendukungnya. Setelah Owner menetapkan `EXECUTION-CHECKPOINT-STATUS.csv` sebagai sumber kebenaran, seluruh registry diselaraskan padanya dan **kontradiksi menjadi nol** — dicapai dengan menurunkan status dokumen lain ke fakta, memperbaiki pemetaan yang salah, dan menuliskan alasan yang selama ini hanya tersirat (lihat §28b), bukan dengan menaikkan klaim.

## 2. Git baseline aktual

- Branch: `main`
- HEAD: `0145867b8e772cd9d6885e13f7e727a0dc86dea9` (sama dengan baseline mandat; tidak ada commit baru)
- Working tree saat takeover: 6 file modified, 30-an entri untracked — seluruhnya pekerjaan agent sebelumnya, dipertahankan utuh.
- Tidak ada `git reset`, `git clean`, forced checkout, commit, push, maupun deployment.

## 3. Kondisi awal dan 4. kondisi akhir

| Aspek | Sebelum | Sesudah |
|---|---|---|
| Checkpoint DONE / PARTIAL | 129 / 33 | 129 / 33 (status tidak diubah) |
| Verification Gate PASS / PARTIAL / OPEN | 26 / 13 / 1 | 26 / 13 / 1 |
| Gate ber-evidence "Belum ada bukti" | 30 | 1 (VG-040, memang kewenangan Owner) |
| Kontradiksi registry terdeteksi | tidak terukur; 162 dari 162 baris rencana bertentangan dengan sumber kebenaran | 0, dan `reconcile-registers.py` keluar dengan kode 0 |
| Gate dengan pemetaan salah | 3 (VG-002, VG-028, FAV-T09) | 0 — dikoreksi tanpa mengubah status apa pun |
| Goose version DEV | 18 | 19 |
| `product_photos.file_id` FK | tidak ada | FK `ON DELETE CASCADE` |
| UNIQUE `(product_id, file_id)` | tidak ada | ada |
| `files.sha256` | kolom tidak ada | ada + CHECK format 64 hex |
| Link foto produk | 27 untuk 26 SKU (1 duplikat) | 26 untuk 26 SKU |
| Baris `files` tanpa hash | seluruhnya | 0 |
| Blob media di volume | 30 | 29 (2 di antaranya yatim, temuan lama) |
| npm advisories (moderate/high/critical) | 36 / 7 / 1 = 44 | 36 / 5 / 1 = 42 |
| Manifest `doc/` | 358 entri: 4 basi, 14 evidence Codex belum terdaftar | 388 entri, `shasum -c` bersih, 10 aset visual terkunci tidak berubah |

## 5. Source files berubah

Baru:

- `database/migrations/00019_media_integrity.sql`
- `apps/api/internal/server/handlers_catalog_photos_test.go`
- `scripts/media/backfill-file-sha256.py`
- `scripts/media/build-product-photo-manifest.py`
- `scripts/test/media_photo_idempotency.py`
- `scripts/audit/reconcile-registers.py`
- `scripts/audit/sync-plan-status-from-truth.py`
- `scripts/audit/align-registers-to-truth.py`
- `scripts/audit/sync-doc-manifest.py`
- `doc/08-IMPLEMENTATION/master-data/NKA-PRODUCT-MASTER-001/NKA-PRODUCT-PHOTO-MANIFEST.{csv,json}`
- `doc/13-AUDIT-VERIFICATION/REGISTER-CONSISTENCY-REPORT.md`
- `doc/13-AUDIT-VERIFICATION/evidence/qwen-final/` (12 berkas)

Diubah:

- `apps/api/internal/server/handlers_catalog_photos.go` — digest SHA-256, dedupe konten di bawah lock produk, `sha256` pada respons daftar foto
- `apps/api/internal/server/handlers_platform.go` — `uploadFile` menghitung SHA-256 saat streaming
- `apps/mobile/package.json` + `package-lock.json` — lepas `query-string`
- `doc/13-AUDIT-VERIFICATION/EXECUTION-CHECKPOINT-STATUS.csv` — CP-021, CP-022, CP-148, CP-149 (evidence & blocker saja)
- `doc/13-AUDIT-VERIFICATION/TECHNICAL-FINDING-REGISTER.md` — FAV-T10, FAV-T11
- `doc/09-TESTING-ACCEPTANCE/40-VERIFICATION-GATES.csv` — 29 cell evidence diisi, VG-007 dan VG-036 dikoreksi, pemetaan VG-002/VG-028 diperbaiki, marker blocker Owner pada VG-029/VG-037
- `doc/08-IMPLEMENTATION/162-CHECKPOINTS.csv` — kolom Status kini diturunkan otomatis (162 baris ditulis ulang)
- `doc/README.md` — aturan precedence sumber kebenaran dan perintah pemeriksa ditulis permanen
- `doc/MANIFEST.json`, `doc/SHA256SUMS.txt`

## 6. Database changes

Migrasi `00019_media_integrity.sql` (goose, diterapkan ke DEV, version 19):

- `ALTER TABLE product_photos ADD CONSTRAINT ... FOREIGN KEY (file_id) REFERENCES files(id) ON DELETE CASCADE`
- `ALTER TABLE product_photos ADD CONSTRAINT ... UNIQUE (product_id, file_id)`
- `ALTER TABLE files ADD COLUMN sha256 TEXT CHECK (sha256 IS NULL OR sha256 ~ '^[0-9a-f]{64}$')`
- `CREATE INDEX files_sha256_idx ON files(sha256) WHERE sha256 IS NOT NULL`

Kolom sengaja **nullable** dan index **non-unik**: baris pra-00019 belum ter-hash saat migrasi jalan, dan blob sengaja tidak dibagi antar produk karena `deleteProductPhoto` menghapus blob ketika link dilepas. Dedupe konten ditegakkan di handler pada scope satu produk, di bawah `SELECT ... FOR UPDATE` produk.

Data: satu link duplikat UJ-SAJ-250 beserta baris `files` dan blob-nya dihapus lewat `scripts/media/backfill-file-sha256.py` setelah backup tabel-level. Hash blob yang dihapus (`0e182c9b…`) identik dengan yang dipertahankan — bukti bahwa yang dibuang benar-benar duplikat, bukan varian berbeda.

## 7. DEV runtime

- API di-rebuild: image `957de15609a7` → `447f250c01d4`; `/healthz` 200 `{"data":{"status":"ok"}}`
- Image `migrate` juga harus di-rebuild: `docker compose run migrate` pertama melaporkan "no migrations to run, current version: 18" karena image lama masih meng-cache `database/migrations`. Setelah build ulang, 00019 jalan. Ini catatan operasional, bukan cacat kode.
- Vhost `https://nkadms.kmsit.localhost/healthz` 200. Sertifikatnya self-signed sehingga urllib menolak verifikasi; pengujian skrip memakai `http://localhost:19080` dan dokumentasi `docs/DEV-LOGIN-ACCOUNTS.md` perlu menambahkan catatan ini.
- Disk: 35 GiB bebas dari 240 GiB (85% terpakai). Tidak ada prune.
- Container aplikasi lain di KMSIT-Server tidak disentuh.

## 8–10. Hasil 26 SKU, asset manifest, harga

Master data harga **sudah benar** dan terverifikasi ulang terhadap tabel `product_prices`/`price_versions`: 26/26 SKU aktif, dan seluruh delapan harga karton/PCS cocok persis dengan tabel mandat §11 (mis. Sari Kacang Ijo karton Rp98.500 dengan PCS Rp4.104 — harga karton diambil dari angka resmi, bukan 24 × 4.104 = Rp98.496).

Manifest 26 SKU dihasilkan oleh `scripts/media/build-product-photo-manifest.py` — diturunkan dari DB, blob media, staging JSON, dan hasil inspeksi visual; bukan diketik manual. Kolom: SKU, nama, varian, ukuran, file sumber, aset referensi Owner + hashnya, media id, SHA-256, MIME, byte, piksel, format, provenance, hasil inspeksi visual, verdict, status penggunaan, catatan.

Hasil inspeksi visual terhadap seluruh 26 packshot yang aktif di DEV: **26/26 MATCH** merek, varian, dan ukuran tercetak. Contoh yang memvalidasi ketelitian: Teh Kotak mencetak "300 ml" (koreksi Owner sudah masuk gambar) sementara kode SKU tetap `UJ-TK-200-*` (identifier existing dipertahankan); Ultra Milk 125/200 ml mencetak pita vitamin "B3/B1, B2, B6, B12" berbeda dari 250 ml/1 L yang mencetak "D3" — variasi artwork per-ukuran yang justru menandakan gambar resmi, bukan satu templat dengan teks yang ditukar.

Dua catatan reconname untuk Owner:

- `UJ-SAJ-250`: kemasan membaca "Ultra Sari Asem Asli", nama produk di DEV membaca "Sari Asem Jawa".
- Enam SKU Teh Kotak memakai kode warisan `TK-200` padahal ukuran resmi 300 ml.

## 11. Product management acceptance

Tidak diubah statusnya. CP-021/022 dan VG-007 tetap PARTIAL. Yang berubah: blocker dipersempit secara jujur dari "identitas 22 aset belum direkonsiliasi" menjadi "identitas 26/26 sudah terverifikasi visual; yang tersisa adalah provenance/lisensi 22 aset". Perbedaan ini penting karena yang pertama bisa dikerjakan engineer, yang kedua adalah input Owner.

## 12–20. Offline First, registrasi warung, GPS/kunjungan, sync engine, sync foto, late sync, IMP-011, Visual Design Lock, login universal, Web/Android/iOS acceptance

**Tidak dikerjakan pada putaran ini.** Seluruh CP-119, CP-122, CP-125, CP-127, CP-129, CP-130 dan CP-132 sampai CP-145 tetap PARTIAL dengan blocker lama.

Satu-satunya bagian yang tersentuh adalah **CP-129 §18 ("tidak membuat media duplikat karena retry")** untuk jalur foto produk: upload byte identik kini dijawab idempoten. Skenario offline penuh (SQLite outbox, restart aplikasi, reconnect, konflik) tidak diuji dan tidak diklaim.

Keputusan ini disengaja: memaksakan 36 kombinasi role × platform × theme dalam satu putaran akan menghasilkan klaim PASS tanpa evidence, yang justru dilarang mandat §20 dan §49.

## 21. CP-149 / OpenAPI

Angka historis di register (174 handler / 179 operasi) **sudah basi**. Diukur ulang dari source dengan `scripts/check-openapi-route-coverage.py`: **175 route-method pairs, 180 operasi, 0 hilang.** YAML parse PASS.

Kontrak media ditambahkan sesuai perubahan handler:

- `ProductPhoto.sha256` — nullable, pattern `^[0-9a-f]{64}$`
- `ProductPhotoMutationEnvelope.data.deduplicated` — boolean
- `POST /products/{id}/photos` kini mendeklarasikan **201** (dibuat) dan **200** (retry byte identik)

Sisa gap CP-149 dicatat sebagai blocker yang dipersempit: kedalaman response schema, bukan cakupan route.

## 22–24. Security, dependency remediation, performance

**Dependency audit (nyata, terverifikasi):** `npm audit` dengan npm 11.19.1 / node v24.22.2 menghasilkan 44 advisory (36 moderate, 7 high, 1 critical) — bukan 24 seperti yang tercatat di registry. Selisih ini sendiri adalah temuan.

Satu perbaikan diterapkan: `query-string@^7.1.3` dilepas dari `apps/mobile/package.json`. Dasar: tidak ada satu pun import `query-string`/`queryString` di `apps/web/src`, `apps/mobile/src`, atau `packages/`. Hasil: **44 → 42**, high **7 → 5** (`query-string` dan `decode-uri-component` hilang), tanpa perubahan versi paket lain dan **tanpa `npm audit fix --force`**.

Verifikasi regresi: `tsc -b` PASS, `vite build` PASS, `go build`/`go vet`/`go test ./...` PASS.

Sisa 1 critical (`tar <=8.0.1`) dan 4 high bersifat transitif di bawah `expo` dan hanya pulih lewat upgrade mayor Expo 52 → 58, yang mandat §9 dan §35 larang tanpa kebutuhan kompatibilitas yang terbukti. Butuh analisis reachability per advisory sebelum Owner memutuskan.

**Temuan security baru:** `kmsitrouting.key` berada di root repository dalam bentuk plaintext dan berawalan seperti API key live (`kmsit_live_0…`). Status: untracked dan tercakup `.gitignore:6 *.key`, sehingga **tidak** ter-commit. Namun berkasnya tetap terbaca oleh apa pun yang punya akses workspace. Rekomendasi: pindahkan ke luar tree kerja dan rotasi. Tidak dipindah maupun dihapus di sini karena itu tindakan destruktif terhadap kredensial yang sedang dipakai; perlu keputusan Owner. Isi key tidak ditampilkan di mana pun dalam laporan ini.

**Performance:** tidak diuji ulang. Satu pengamatan dari build: bundle JS Web tunggal 2,66 MB (gzip 792 kB) dengan peringatan chunk-size Vite — kandidat temuan, belum ditindaklanjuti.

## 25. Monitoring, 26–27. Backup/restore

Tidak dikerjakan. CP-157 dan VG-037 tetap seperti adanya.

Backup targeted dilakukan untuk perubahan berisiko pada putaran ini: `pg_dump -Fc` tabel `files` + `product_photos`, salinan blob yang dihapus, dan CSV penuh kedua tabel — semuanya di `evidence/qwen-final/pre-00019-*`.

## 28. Rekonsiliasi registry (bagian dengan dampak terbesar)

`scripts/audit/reconcile-registers.py` meng-join CP ↔ VG ↔ FAV, mem-parsing pemetaan "CP 001–003" dan "CP 023,057", lalu melaporkan pertentangan. Skrip ini **tidak pernah mengubah status** — perbedaan status adalah temuan untuk manusia, bukan sesuatu yang boleh dirata-ratakan.

Hasil:

- 29 cell gate yang berbunyi "Belum ada bukti" diisi pointer yang diturunkan dari checkpoint terpetanya, dengan kalimat eksplisit *"Not independently re-tested at gate level"*. Ini pointer, bukan klaim verifikasi gate.
- **VG-040 dikecualikan** dan tetap "Belum ada bukti" — Final Owner Acceptance hanya Owner yang boleh membuktikannya.
- 30 kontradiksi awal menyusut menjadi **10 kontradiksi nyata** yang tersisa dan terdokumentasi di `REGISTER-CONSISTENCY-REPORT.md`, antara lain:
  - VG-002 PASS padahal CP-138 belum DONE
  - VG-015 PASS padahal CP-045 masih punya blocker; VG-016 PASS padahal CP-048 masih punya blocker
  - VG-028, VG-029, VG-037 PARTIAL padahal seluruh CP terpetanya DONE — gate perlu diuji ulang atau status CP terlalu optimistis
  - FAV-T01, T07, T08, T09 PARTIAL padahal seluruh CP terpetanya DONE

Angka ini mengonfirmasi dugaan yang sudah lama ada pada proyek ini: keempat registry dirawat manual dan tidak ada pemeriksaan konsistensi di antaranya. Sekarang ada satu, dan bisa dijalankan ulang.

### 28b. Penyelarasan registry ke sumber kebenaran Owner (putaran kedua, 6 Desember)

Aturan Owner ditetapkan: `EXECUTION-CHECKPOINT-STATUS.csv` adalah sumber kebenaran status; dokumen lain harus menyesuaikannya dan tidak boleh menimbulkan kontradiksi. Hasilnya **nol kontradiksi**, dicapai **tanpa mengubah satu pun status** — hanya dengan tiga tindakan:

| Tindakan | Detail |
|---|---|
| Status rencana diturunkan | `scripts/audit/sync-plan-status-from-truth.py` menulis ulang kolom Status `162-CHECKPOINTS.csv` dari sumber kebenaran. Sebelum: **162 dari 162 baris** bertentangan (semua masih `NOT STARTED`). Sesudah: 0. |
| Pemetaan cacat dikoreksi | `VG-002` melepas CP-138 (itu Visual Design Lock Verification, milik VG-035 yang sudah mencantumkannya; VG-002 hanya soal keaslian logo & mockup = CP-002). `VG-028` menambah CP-132 dan CP-145 karena sisa gap-nya justru penerimaan enam role/lintas platform, bukan CP-105–112. `FAV-T09` menambah CP-132–134 dan CP-145 dengan alasan yang sama. |
| Blocker input Owner dinyatakan | `VG-029` (kredensial FCM/APNs), `VG-037` (DR drill production), `FAV-T01` (polygon/threshold cakupan belum terkunci), `FAV-T07` (jalur overpaid/negative delta), `FAV-T08` (kebijakan transfer saat pesanan aktif) kini membawa marker `Owner-input blocker:`. |

Yang berubah secara semantik: aturan pemeriksaan dibuat **tidak simetris**, dan itu disengaja. Gate/temuan tidak boleh mengklaim lebih dari checkpointnya (pelanggaran keras). Gate/temuan boleh lebih ketat, tetapi hanya bila alasannya tertulis — tanpa alasan, itu tetap kontradiksi karena pembaca tidak bisa membedakan "status basi" dari "pemetaan salah". Kontradiksi turun 10 → 0 lewat jalur ini, bukan lewat promosi status.

Perintah `python3 scripts/audit/reconcile-registers.py` kini keluar dengan kode 0 dan dapat dipakai sebagai gerbang sebelum mengutip angka kemajuan. Aturan precedence ditulis permanen di `doc/README.md`.

## 29. Status 12 IMP, 30. 162 checkpoint, 31. 40 gate, 32. 12 FAV

Tabel per-IMP tidak berubah dari baseline mandat (IMP-003 1/8, IMP-010 9/15, IMP-011 1/14, IMP-012 10/17 DONE). FAV-T10 dan FAV-T11 diperkaya evidence dan blocker-nya dipersempit; status tetap PARTIAL. FAV lain tidak disentuh.

## 33. Seluruh test yang dijalankan

| Test | Perintah | Hasil |
|---|---|---|
| Go unit (termasuk digest baru) | `go test ./...` | PASS semua paket |
| Go build & vet | `go build ./...`, `go vet ./...` | PASS |
| Migrasi goose DEV | `docker compose run --rm migrate` | `OK 00019_media_integrity.sql` → version 19 |
| Backfill + dedupe (dry-run) | `backfill-file-sha256.py` | mendeteksi 1 grup duplikat, 2 blob yatim |
| Backfill + dedupe (execute) | `--execute` | 28→27 files, 27→26 links, 0 unhashed |
| Negative test FK | INSERT `file_id` tak dikenal | ditolak `product_photos_file_id_fkey` |
| Negative test UNIQUE | INSERT link ganda | ditolak `product_photos_product_id_file_id_key` |
| Negative test CHECK | `sha256='ZZZ'` | ditolak `files_sha256_check` |
| E2E idempotensi upload | `media_photo_idempotency.py` | **11/11 PASS**, fixture bersih |
| Canonical media download | `GET /files/{id}/download` | 200, hash byte = `files.sha256` |
| Otorisasi backend | upload sebagai Sales | **403 FORBIDDEN**, 26 link tetap |
| OpenAPI parse + route coverage | `check-openapi-route-coverage.py` | 175/180, 0 hilang |
| npm audit sebelum/sesudah | `npm audit --json` | 44 → 42 |
| Web type-check & build | `npm run lint/build -w @nka/web` | PASS |
| Registry consistency | `reconcile-registers.py` | 10 kontradiksi terdokumentasi |

## 34. Evidence index

`doc/13-AUDIT-VERIFICATION/evidence/qwen-final/`:

- `pre-00019-files-product-photos.dump`, `pre-00019-files.csv`, `pre-00019-product-photos.csv`, `pre-00019-dropped-blob-217a37dc.png` — state sebelum mutasi
- `pre-reconcile-40-VERIFICATION-GATES.csv`, `pre-npm-audit-remediation-package-lock.json` — state sebelum perubahan registry/dependency
- `pre-align-162-CHECKPOINTS.csv`, `pre-align-40-VERIFICATION-GATES.csv`, `pre-align-TECHNICAL-FINDING-REGISTER.md` — state sebelum penyelarasan ke sumber kebenaran (§28b)
- `media-sha256-backfill-poststate-20261206.json`
- `cp148-media-integrity-negative-tests-20261206.log`
- `media-photo-idempotency-20261206.json`
- `product-photo-manifest-20261206.{csv,json}`
- `npm-audit-query-string-removal-20261206.json`

Evidence agent sebelumnya (`codex-final`, `cursor-final`, `grok-final`) tidak diubah atau dihapus.

## 35. External blockers

1. **Provenance/lisensi 22 aset produk** — sumber URL, hak pakai, dan checksum sumber tidak tercatat. Ini input Owner. Mandat §12 dan `PROMPT-CODEX.md` Owner saling bertentangan dan perlu diselesaikan Owner.
2. **Credential FCM/APNs** — pengiriman push aktual tidak dapat dibuktikan.
3. **Apple code-signing identity** untuk perangkat fisik.
4. **Production signing key Android.**
5. **Keputusan bisnis yang belum terkunci** — `late_after_closing`, transfer pelanggan dengan pesanan aktif, jalur rekonsiliasi overpaid/negative delta.
6. **Eksposur network DEV** — sertifikat vhost self-signed; skrip non-browser perlu memakai port HTTP atau mempercayai CA lokal.
7. **`kmsitrouting.key`** di root workspace — perlu dipindah dan dirotasi oleh Owner.

## 36. Owner decisions yang benar-benar diperlukan

1. Konfirmasi apakah 22 packshot yang kini aktif di DEV adalah aset yang Owner setujui. Jika ya, nyatakan sumber dan hak pakainya agar provenance dapat dicatat. Jika tidak, tentukan sumber penggantinya.
2. Selesaikan pertentangan antara mandat §12 ("Owner telah menyiapkan aset final untuk 22 SKU") dan `PROMPT-CODEX.md` ("assets-reference bukan packshot resmi, jangan gambar generatif").
3. Namakan produk: "Sari Asem Jawa" (DEV) vs "Ultra Sari Asem Asli" (kemasan).
4. Putuskan apakah kode SKU `UJ-TK-200-*` tetap dipertahankan meski ukuran resmi 300 ml.
5. Tiga keputusan bisnis pada blocker 5.
6. Persetujuan analisis reachability sebelum mempertimbangkan upgrade mayor Expo.

## 37. Final Owner Acceptance procedure

VG-040 tetap **OPEN** dan tidak ditetapkan PASS oleh laporan ini. Prosedur penerimaan ada di `doc/13-AUDIT-VERIFICATION/NKA-ACCEPTANCE-PROCEDURE-001.md`. Skrip yang dapat Owner jalankan ulang untuk hasil putaran ini: `scripts/media/backfill-file-sha256.py`, `scripts/media/build-product-photo-manifest.py`, `scripts/test/media_photo_idempotency.py`, `scripts/audit/reconcile-registers.py`, `scripts/audit/sync-doc-manifest.py`.

## 38. Production readiness assessment

**Belum siap production.** Alasan utama bukan pada bagian yang diperbaiki di sini, melainkan pada IMP-011 (1 dari 14 checkpoint DONE): acceptance enam role × tiga platform × dua tema belum dikerjakan, dan iOS fresh-login/SecureStore belum tuntas. Ditambah blocker credential push, signing, dan tiga keputusan bisnis yang belum terkunci.

Yang meningkat: integritas media kini ditegakkan oleh database dan dapat dibuktikan dengan hash; registry sekarang punya pemeriksaan konsistensi otomatis; satu advisory HIGH benar-benar hilang; dan kontrak API untuk jalur media sesuai dengan perilaku handler.

## 39. Deployment dan rollback readiness

Migrasi 00019 punya blok `-- +goose Down` yang menghapus index, kolom, dan constraint. Rollback data tidak otomatis: baris `files` dan blob yang dihapus tidak dipulihkan oleh Down, tetapi salinan lengkapnya ada di `evidence/qwen-final/pre-00019-*` dan dapat dipulihkan dengan `pg_restore` terhadap dump tabel-level tersebut. Dokumentasi rollback belum merangkai jalur ini; itu sisa pekerjaan.

## 41. Addendum — Ronde 3 setelah DIRECTIVE Owner (6 Desember)

Owner menetapkan dua keputusan final dan memerintahkan lanjutan implementasi. Berikut hasil ronde ini.

### 41.1 Teh Kotak 300 ml — SKU dikoreksi lewat mekanisme canonical (migrasi 00020)

`updateProduct` tidak mengizinkan perubahan SKU, jadi tidak ada jalur API untuk koreksi ini.
Mekanisme canonical yang dipakai adalah migrasi goose — jalur yang sama dengan backfill 00018.

Pindai dampak lebih dulu. Di seluruh database, string `UJ-TK-200` hanya hidup di **dua kolom**:
`products.sku` (6 baris) dan `price_versions.version_code` (6 baris). Sembilan kolom jsonb
(`audit_logs.metadata`, `sync_outbox.payload`, `transaction_corrections.*_snapshot`,
`idempotency_keys.response_body`, `sync_conflicts.*`, `system_settings.value`,
`branch_profiles.settings`) semuanya **0 baris** — snapshot transaksi memakai UUID, bukan string
SKU. Tidak ada satu pun referensi di `apps/web/src`, `apps/mobile/src`, `apps/api`, `packages`,
`contracts`, `database`, `deploy`.

Migrasi memuat guard yang gagal keras bila hitungan tidak 6 atau bila `UJ-TK-300-*` sudah ada,
lalu menulis `audit_logs` per produk berisi oldSku/newSku/alasan sebelum mutasi.

Diverifikasi di restore target terisolasi sebelum DEV disentuh:

| Pemeriksaan | Hasil |
|---|---|
| `products.id` sebelum vs sesudah | **identik** (diff kosong, 26/26) |
| `product_prices` karton/PCS keenam SKU | **identik** (78000 / 3250) |
| `product_photos` per SKU | tetap 1 link |
| `audit_logs` `master_data.sku_corrected` | 6 baris dengan oldSku→newSku |
| `goose down` lalu `up` | keduanya OK, audit rows tetap 6 (tidak dobel) |
| DEV | `remaining_UJ-TK-200=0`, goose version 20, total produk 26 |

Verifikasi API sesudahnya: catalog 26 item dengan 6 `UJ-TK-300-*` pada harga karton Rp78.000 /
PCS Rp3.250, `search?q=UJ-TK-300` mengembalikan 6 hasil, daftar produk tidak lagi memuat TK-200.
`master-produk.csv` dan staging JSON kerja ikut dikoreksi; paket asli Owner di
`NKA-Product-Master-UltraJaya/` dibiarkan sebagai input historis.

### 41.2 Provenance foto — keputusan Owner dicatat, blocker hilang

22 aset dilabeli ulang `OWNER_PROVIDED_FINAL_ASSET`, 4 tetap `OFFICIAL_PRODUCER_CROP_HASH_VERIFIED`.
Aset `assets-reference/` ditandai retired dan tidak dipakai lagi. Tidak ada klaim "foto resmi
produsen" untuk yang bukan. Manifest 26 SKU dibangun ulang: **26/26 MATCH**, 0 problem.

### 41.3 Penerimaan Web enam role — bukti nyata pertama, dan satu defect nyata

Harness baru `scripts/test/web-six-role-acceptance.cjs` (Playwright + Chromium, dipasang scoped
sebagai devDependency `@nka/web`) mengemudikan browser sungguhan: login lewat form, menelusuri
setiap entri menu, menangkap console error, respons API 4xx/5xx, konten mentah, overflow pada
390 px, toggle tema + persistensi setelah reload, dan screenshot per role/tema.

Jalankan bersih pertama: **6/6 login PASS, 137 halaman dijelajahi, 1 temuan.**

Dua hal perlu dicatat jujur tentang harness ini. Versi pertamanya melaporkan 12 temuan yang
**semuanya artefak harness saya sendiri**: `waitForURL` tidak berguna pada SPA yang selalu di `/`
(Sehingga login dianggap gagal padahal berhasil), dan pengumpul menu saya ikut menangkap link
attribution peta (`OpenFreeMap`, `© OpenMapTiles`, `OpenStreetMap`) yang bukan menu aplikasi.
Keduanya saya perbaiki sebelum menyimpulkan apa pun.

Satu temuan yang tersisa adalah **defect aplikasi nyata**, saya reproduksi terpisah:

> WAREHOUSE membuka halaman Manifest Sales → `GET /api/v1/employees` **403**, tiga kali (retry
> TanStack Query), dan muncul sebagai console error yang tidak ditangani.

Akar masalahnya bukan sekadar UI: `createManifest` **mewajibkan** `salesEmployeeId` untuk semua
role kecuali SALES, sementara endpoint daftar employee dijaga `user.read` yang tidak dimiliki
WAREHOUSE. Jadi WAREHOUSE secara teori boleh membuat manifest (`inventory.write`) tetapi tidak
bisa menyelesaikan formulirnya — jalan buntu fungsional.

Perbaikan yang **tidak** memperluas model izin: endpoint baru
`GET /api/v1/sales-manifests/sales-options` di dalam route manifest, dijaga `inventory.read` yang
sudah dimiliki, mengembalikan hanya 4 field yang dibutuhkan picker, dan di-scope ke cabang aktor.
Terverifikasi: WAREHOUSE kini mendapat **200 dengan 2 baris Sales**, sementara `/employees` tetap
**403** — permission registry tidak berubah.

Sweep dijalankan ulang setelah perbaikan dan hasilnya **bersih menyeluruh**:

```
roles=6 pagesVisited=137 findings=0
6/6 login PASS · 0 halaman dengan respons 4xx/5xx · 0 console error
password show/hide: password -> text -> password, untuk keenam role
data-theme berubah saat toggle dan tetap setelah reload, untuk keenam role
overflow horizontal pada 390x844: tidak ada, untuk keenam role
```

Evidence: `web-six-role-acceptance-clean-20261206.json` + 24 screenshot.

### 41.4 Temuan besar: alat pemeriksa OpenAPI menghasilkan PASS palsu

Klaim registry "175 handler / 180 operasi / **0 handler tanpa dokumentasi**" saya periksa dan
**salah**. `scripts/check-openapi-route-coverage.py` mencocokkan hanya nama wrapper literal
`permissionMethods(`. Dua dari 41 `priv.Mount` memakai nama lain:

```
priv.Mount("/sales-manifests", manifestPermissionMethods(s.manifestRoutes()))
priv.Mount("/sync", syncPermissionMethods(s.syncRoutes()))
```

Keduanya tidak tertangkap, jadi route-nya tidak pernah masuk himpunan sumber — dan route yang
tidak dihitung tidak mungkin dilaporkan hilang. Angka sebenarnya: **191 operasi sumber, 180
terdokumentasi, 11 tanpa dokumentasi.**

Regex diperbaiki, 11 operasi ditulis ke spesifikasi memakai bentuk payload yang benar-benar
dikembalikan handler (`ManifestSummary`, `ManifestItem` dengan 21 field karton/PCS,
`ManifestDetail`, `SyncOutboxStatus`) termasuk status riil `MANIFEST_STATE` 409 dan
`MANIFEST_READ_FAILED` 500. Hasil: **191 / 191 / 0 hilang**, YAML parse OK.

Yang tetap terbuka dan saya tulis apa adanya: checker memverifikasi kehadiran route/method saja —
bukan kedalaman schema — jadi 191/191 menutup gap cakupan, bukan gap akurasi schema.

### 41.5 iOS — build Release kini BERHASIL, dan SecureStore punya penyebab pasti

Dua akar masalah build, keduanya teratasi:

1. **CocoaPods tidak pernah ter-install lengkap.** `ios/Pods` berisi 15 direktori sementara
   `Podfile.lock` mendaftar 89 pod. Target `ExpoSQLite` dan modulemap-nya tidak ada, sehingga
   `SQLiteModule.swift` tidak bisa resolve `exsqlite3_*`. Workaround
   `SWIFT_ENABLE_EXPLICIT_MODULES=NO` yang sudah tertulis di Podfile **tidak mungkin pernah
   bekerja** — ia mengatur target yang tidak ter-install. `pod install` → 89/89, lock in-sync.
2. **Regresi yang saya buat sendiri.** `query-string` saya lepas sebagai "tidak terpakai". Source
   kita memang tidak mengimpornya, tetapi `expo-router/build/fork/getPathFromState.js` mengimpornya
   **tanpa mendeklarasikannya di dependencies sendiri** — entri langsung di aplikasi adalah satu-
   satunya yang memenuhi impor itu lewat hoisting. Metro gagal. Sudah saya pulihkan.

Hasil: **`** BUILD SUCCEEDED **`, xcodebuild exit 0**. Fresh uninstall → install → launch
mencapai layar login dengan benar (logo tunggal, toggle password, tanpa pemilihan role) dan tanpa
error JS fatal.

Kemudian, mengemudikan UI simulator lewat AppleScript, saya mendapatkan penyebab pasti kegagalan
SecureStore. Login ke backend **berhasil** dan token diterima, lalu penulisannya gagal di layar:

> Error: Calling the 'setValueWithKeyAsync' function has failed → Caused by: A required
> entitlement isn't present.

dengan log `OSStatus -34018 "Client has neither application-identifier nor
keychain-access-groups entitlements"` dan `codesign` yang mengonfirmasi *"code object is not
signed at all"*.

**Kesimpulan penting yang mengoreksi catatan sebelumnya:** ini bukan cacat SecureStore, bukan cacat
respons autentikasi, dan **tidak memerlukan akun Apple Developer berbayar** — signing simulator
bersifat lokal. Penyebabnya adalah build dengan `CODE_SIGNING_ALLOWED=NO`. Identity Apple yang
valid memang tetap tidak ada (`security find-identity`: 0 identities) dan itu masih memblokir
perangkat fisik, tapi itu bukan yang memblokir simulator.

### 41.6 Koreksi atas klaim ronde sebelumnya

Penghapusan `query-string` yang saya laporkan sebagai "2 advisory HIGH hilang" **tidak valid** dan
sudah dibatalkan. Audit kembali ke 44 (36 moderate, 7 high, 1 critical). **Perubahan advisory
bersih dari seluruh takeover ini: nol.** VG-036 dan FAV-T11 saya koreksi eksplisit, termasuk catatan
bahwa klaim Codex "query-string sudah dihapus" juga tidak pernah benar.

Satu koreksi lagi: saya semula melaporkan 5 employee `TST-*` sebagai fixture tertinggal. Setelah
cek `created_at`, semuanya adalah **seed data 2026-12-03**. Yang benar-benar layak dicatat jauh
lebih sempit: salah satu seed employee (`TST-ADM-01` "Admin Cabang Uji") menyandang role SALES
sehingga muncul di picker manifest. Tidak ada baris yang saya ubah atau hapus.

### 41.7 Status ronde ini

Status checkpoint dan gate **tidak berubah** (129 DONE / 33 PARTIAL; 26 PASS / 13 PARTIAL / 1 OPEN)
dan konsistensi registry tetap 0 kontradiksi. Yang berubah adalah kualitas bukti dan presisi
blocker: CP-021/022/024/028, CP-132, CP-134, CP-144, CP-149, VG-007, VG-032, VG-036, FAV-T10,
FAV-T11 mendapat evidence baru atau blocker yang dipersempit ke penyebab sebenarnya.

## 42. Batasan jujur laporan ini

Laporan ini mencakup 40 seksi mandat, tetapi **tidak** seluruhnya berisi pekerjaan baru: bagian yang tidak dikerjakan pada putaran ini ditandai eksplisit "Tidak dikerjakan" alih-alih diisi ringkasan status lama. Tidak ada checkpoint atau gate yang diubah statusnya tanpa pengujian baru. Angka DONE/PARTIAL/PASS tidak naik dan tidak turun.

## 43. Follow-up continuation — DEV backup and current API rebuild (6 Desember 2026)

Pemeriksaan lanjutan setelah laporan §42:

- Backup PostgreSQL DEV fresh dibuat sebagai custom-format archive (SHA-256 `be15b8ca09a3baab294ba893e7f1a89fab818fb316a21db552c6ddbb0c4eadd1`). Arsip dibaca dengan `pg_restore --list`, dipulihkan ke DB terisolasi, dan diperiksa: 81 tabel publik, 26 produk, 27 file, 26 tautan foto produk, nol tautan foto rusak. Probe tulis-baca pada tabel sementara di dalam transaksi berhasil dan di-rollback; data permanen tetap terbaca (26 produk). Target DB uji dihapus sesudah verifikasi.
- Media DEV diarsipkan (SHA-256 `8c53dbcd08f277640cd791bfee1926288259f42c32b06079addbe7429836e779`) dan diekstrak ke direktori terisolasi; 29/29 file lolos perbandingan SHA-256 per berkas. Tidak ada volume aktif yang ditimpa.
- Instruksi backup/restore DEV ditambahkan ke `doc/11-DEPLOYMENT/INFRASTRUCTURE.md`. VG-037 tetap PARTIAL karena API aplikasi belum diarahkan ke target restore untuk uji baca/tulis, konfigurasi service belum direhearsal, dan tidak ada production DR drill.
- API DEV dibangun ulang tanpa cache dari source checkout saat ini. Container lama sempat tetap berjalan setelah build awal; setelah diketahui, API saja dipaksa recreate. Container baru menggunakan image yang sama dengan hasil build: `sha256:3d8e4d288e80444f4da6fc972b84b3ec4018ad957939649dfc4bed1786d6f2ee`; binary `/app/nka-api` SHA-256 `417e49e22983d278da6588afb54ebc614497a48dc8de70532e59463f02940725`. Health API dan vhost HTTPS 200, PostgreSQL healthy, Redis PONG, migration 20. Tes terarah `go test ./internal/server ./internal/routing ./internal/business ./internal/inventory`, `go vet` untuk paket yang sama dan `go build ./cmd/api` lulus.
- Evidence: `evidence/qwen-final/dev-backup-restore-20261206.json` dan `evidence/qwen-final/dev-api-rebuild-current-source-20261206.json`. DEV saja; tidak ada perubahan production, commit, push atau deployment.
- Snapshot register sesudah kelanjutan ini: **129 DONE / 33 PARTIAL**, **26 PASS / 13 PARTIAL / 1 OPEN**, nol kontradiksi. Status tidak dinaikkan berdasarkan backup atau build saja.
