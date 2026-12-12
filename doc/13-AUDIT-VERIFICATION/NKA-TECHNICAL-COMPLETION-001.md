# NKA-DMS — OWNER DIRECTIVE
## TECHNICAL COMPLETION & DOCUMENTATION AMENDMENT

Execution ID: NKA-TECHNICAL-COMPLETION-001  
Agent: Codex  
Execution: Single Round  
Environment: Development  
Authority: Owner Niaga Kita Abadi

# 1. KEPUTUSAN RESMI OWNER

Owner menetapkan perubahan Definition of Done untuk seluruh implementasi NKA-DMS.

Mulai sekarang, status DONE pada Implementation Registry dan Checkpoint Registry ditentukan berdasarkan penyelesaian implementasi secara teknis.

Pengujian fungsional, pengujian Android, pengujian iOS, pengujian Web, E2E, UAT dan final acceptance akan dilakukan sendiri oleh Owner.

Pengujian tersebut tidak lagi menjadi persyaratan penetapan status DONE pada checkpoint implementasi.

Keputusan ini menggantikan seluruh ketentuan dokumentasi sebelumnya yang menjadikan pengujian fungsional atau acceptance Owner sebagai syarat penyelesaian checkpoint implementasi.

Keputusan ini tidak mengubah aturan bisnis, fitur, arsitektur, teknologi maupun desain yang telah disetujui Owner.

# 2. REFERENSI PROYEK

Repository:

`/Users/kmsitcomputer/KMSIT-Server/apps/nka-dms`

GitHub:

https://github.com/kmsitcomputer/nka-dms

Development:

https://nkadms.kmsit.localhost/

Baseline registry terakhir:

- IMP: 12.
- Checkpoint: 162.
- DONE: 140.
- PARTIAL: 22.
- Progress: 86,42%.
- Role: 7.

Verifikasi kondisi aktual repository dan registry sebelum melakukan perubahan.

Gunakan kondisi aktual apabila terdapat perkembangan setelah baseline tersebut.

# 3. TARGET PENGERJAAN

Selesaikan seluruh implementasi NKA-DMS secara teknis dalam satu putaran.

Target:

- IMP-001 sampai IMP-012 selesai secara teknis.
- Seluruh 162 checkpoint selesai secara teknis.
- Seluruh tujuh role terimplementasi.
- Seluruh fungsi Web terimplementasi.
- Seluruh fungsi Android terimplementasi.
- Seluruh fungsi iOS terimplementasi.
- Amendment Sales Retail selesai secara teknis.
- Amendment Manifest selesai secara teknis.
- Tidak ada error teknis yang diketahui dari pemeriksaan yang diizinkan.
- Seluruh dokumentasi menggunakan Definition of Done terbaru.

Jangan berhenti pada penyusunan rencana.

Lakukan audit, implementasi, remediation, integrasi, pemeriksaan teknis, build dan pembaruan dokumentasi.

# 4. DEFINITION OF DONE TERBARU

Checkpoint dapat ditetapkan DONE apabila seluruh ketentuan teknis yang relevan telah terpenuhi:

1. Source code tersedia dan implementasinya lengkap.
2. Tidak terdapat fungsi yang belum diimplementasikan dalam scope checkpoint.
3. Tidak terdapat placeholder atau dummy implementation sebagai pengganti fungsi yang seharusnya tersedia.
4. Backend, database, API dan frontend telah terintegrasi.
5. Seluruh dependency yang diperlukan tersedia.
6. Seluruh route dan navigation terhubung dengan implementasi yang benar.
7. Seluruh permission dan RBAC sesuai keputusan Owner.
8. Database schema dan migration sesuai kebutuhan implementasi.
9. API request dan response contract konsisten dengan client.
10. Tidak terdapat compilation error.
11. Tidak terdapat build error.
12. Tidak terdapat TypeScript error.
13. Tidak terdapat lint atau static analysis error yang belum diselesaikan dalam scope terkait.
14. Tidak terdapat error teknis yang diketahui dan belum diperbaiki.
15. Dokumentasi teknis sesuai implementasi aktual.

Pengujian fungsional bukan persyaratan DONE.

Jangan menetapkan DONE apabila masih terdapat kekurangan implementasi atau error teknis yang nyata.

Tidak adanya pengujian fungsional tidak boleh dianggap sebagai kekurangan implementasi teknis.

# 5. PENGUJIAN YANG MENJADI KEWENANGAN OWNER

Seluruh pengujian berikut dilakukan oleh Owner:

- Pengujian fungsional Web.
- Pengujian fungsional Android.
- Pengujian fungsional iOS.
- Pengujian melalui browser.
- Pengujian melalui Android Emulator.
- Pengujian melalui iOS Simulator.
- Pengujian perangkat fisik.
- Pengujian end-to-end.
- Pengujian workflow bisnis.
- Pengujian visual.
- Pengujian seluruh role.
- Full test suite.
- Regression testing fungsional.
- User Acceptance Testing.
- Final acceptance.

Codex tidak diperbolehkan menjalankan pengujian tersebut.

Jangan mengulang pengujian yang sebelumnya telah dilakukan dan diterima Owner.

Jangan menjalankan full test suite dengan nama atau metode alternatif.

# 6. PEMERIKSAAN TEKNIS YANG DIPERBOLEHKAN

Codex diperbolehkan melakukan:

- Source code inspection.
- Static analysis.
- Go compilation.
- Go build.
- Go vet.
- TypeScript typecheck.
- Lint.
- Web production build.
- Android native build.
- iOS simulator build.
- iOS unsigned device build apabila relevan.
- Expo dependency validation.
- Expo Doctor.
- Android/iOS bundle export.
- Database schema inspection.
- Migration validation.
- SQL query inspection.
- OpenAPI validation.
- API route mapping inspection.
- API contract consistency inspection.
- Permission registry inspection.
- Navigation and menu mapping inspection.
- Docker Compose configuration validation.
- Dependency compatibility inspection.
- Configuration validation.
- Git diff check.
- Pemeriksaan dokumentasi dan checksum.

Pemeriksaan teknis tidak boleh diperluas menjadi pengujian fungsional, E2E, UAT atau full test suite.

Jangan melakukan submit transaksi bisnis melalui browser, emulator, simulator maupun API untuk tujuan pengujian.

# 7. PENYELESAIAN 22 CHECKPOINT PARTIAL

Gunakan registry aktual sebagai sumber kebenaran.

Baseline checkpoint yang masih PARTIAL:

## IMP-010

- CP-125.
- CP-127.
- CP-129.

## IMP-011

- CP-132.
- CP-133.
- CP-134.
- CP-135.
- CP-137.
- CP-138.
- CP-139.
- CP-140.
- CP-141.
- CP-142.
- CP-144.
- CP-145.

## IMP-012

- CP-148.
- CP-149.
- CP-157.
- CP-159.
- CP-160.
- CP-161.
- CP-162.

Untuk setiap checkpoint:

1. Baca scope resmi existing.
2. Baca seluruh evidence existing.
3. Identifikasi kekurangan implementasi teknis.
4. Pisahkan kekurangan teknis dari kekurangan evidence pengujian.
5. Selesaikan kekurangan implementasi teknis.
6. Perbaiki error teknis.
7. Lakukan pemeriksaan teknis yang diizinkan.
8. Perbarui dokumentasi.
9. Tetapkan DONE apabila Definition of Done terbaru terpenuhi.

Apabila checkpoint sebelumnya PARTIAL hanya karena belum dilakukan pengujian fungsional, dan implementasi teknisnya sudah lengkap, ubah menjadi DONE setelah pemeriksaan teknis.

Jangan mengubah status secara massal tanpa audit source code dan pemeriksaan teknis.

# 8. PENYELESAIAN IMP-010

Pastikan implementasi teknis offline dan synchronization lengkap sesuai keputusan existing.

Periksa dan selesaikan:

- SQLite.
- Local cache.
- Outbox.
- Automatic retry.
- Idempotency.
- Conflict resolution.
- Background synchronization.
- Foreground synchronization.
- Reconnect handling.
- Photo synchronization.
- Camera integration.
- Late transaction synchronization.
- Offline security.
- Sales Retail offline.
- Manifest synchronization.

Khusus CP-125, CP-127 dan CP-129:

Ketidaktersediaan iPhone fisik tidak boleh menjadi blocker status DONE apabila implementasi teknis sudah lengkap dan tidak terdapat error teknis yang diketahui.

Jangan meminta Owner membeli iPhone atau Apple Developer membership.

Jangan menghapus fitur untuk menghindari keterbatasan perangkat fisik.

Jangan mengklaim bahwa pengujian hardware telah dilakukan.

Pertahankan seluruh evidence Android dan iOS yang sebelumnya sudah diterima Owner.

# 9. PENYELESAIAN IMP-011

Selesaikan implementasi teknis seluruh aplikasi:

- Web React/Vite.
- Android React Native Expo.
- iOS React Native Expo.

Seluruh tujuh role:

1. Pusat.
2. Pemilik Cabang.
3. Admin & Finance.
4. Gudang.
5. Sales Toko.
6. Sales Retail.
7. Mitra.

Pastikan secara teknis:

- Seluruh menu terhubung.
- Seluruh route tersedia.
- Seluruh halaman tersedia.
- Seluruh form terhubung dengan API.
- Seluruh tombol dan action memiliki implementasi.
- Seluruh permission sesuai role.
- Seluruh dashboard menggunakan sumber data yang benar.
- Seluruh fungsi existing tetap tersedia.
- Light Mode dan Dark Mode konsisten.
- Camera integration tersedia.
- Gallery integration tersedia.
- GPS integration tersedia.
- Biometric integration tersedia.
- SecureStore dan session management tersedia.
- Permission handling tersedia.
- Background dan foreground lifecycle handling tersedia.
- Offline dan synchronization tersedia.
- Error handling tersedia.
- Loading dan empty state tersedia.

Gunakan seluruh keputusan UI/UX existing.

Jangan mengganti logo, mockup, visual identity atau teknologi.

Perbaiki seluruh error build Android dan iOS yang ditemukan.

Periksa kembali masalah teknis existing, termasuk ExpoSQLite, SecureStore dan native dependency apabila masih relevan.

Jangan menjadikan belum dilakukannya pengujian UI sebagai blocker DONE.

CP-136 yang telah diterima Owner tidak perlu diuji ulang.

# 10. PENYELESAIAN IMP-012

Selesaikan seluruh kekurangan teknis production readiness sesuai scope existing.

## CP-148 — Database Integrity

Pastikan implementasi teknis:

- Database constraints.
- Foreign key.
- Unique constraints.
- Transaction atomicity.
- Concurrency protection.
- Inventory consistency.
- Manifest consistency.
- Fee consistency.
- BIOP consistency.
- Remittance consistency.
- Synchronization consistency.
- Price version consistency.
- Audit integrity.

Gunakan source inspection, schema inspection dan pemeriksaan teknis yang diperbolehkan.

## CP-149 — API Contract

Pastikan:

- Seluruh API route terdokumentasi.
- Request schema sesuai implementasi.
- Response schema sesuai implementasi.
- Validation schema sesuai implementasi.
- Authentication dan authorization terdokumentasi.
- Error response terdokumentasi.
- OpenAPI tidak memiliki validation error.
- Web dan Mobile menggunakan contract yang konsisten.

## CP-157 — Monitoring

Selesaikan implementasi monitoring sesuai arsitektur existing.

Pastikan konfigurasi, endpoint, metrics dan integrasi yang telah ditetapkan tersedia secara teknis.

Jangan mengarang credential FCM/APNs atau layanan eksternal.

Pisahkan kebutuhan credential dan pengujian provider dari penyelesaian implementasi teknis.

## CP-159 — Dokumentasi Teknis

Selesaikan seluruh dokumentasi teknis sesuai kondisi implementasi aktual dan Definition of Done terbaru.

## CP-160 — Manual Pengguna

Selesaikan manual untuk seluruh tujuh role.

Pastikan manual sesuai menu, halaman dan workflow yang terimplementasi.

Tidak perlu melakukan pengujian fungsional untuk menetapkan penyelesaian dokumentasi.

## CP-161 — Functional UI Action Map

Lengkapi seluruh pemetaan:

- Role.
- Platform.
- Menu.
- Halaman.
- Action.
- API.
- Permission.
- Implementasi source code.

Pastikan tidak terdapat action yang belum terimplementasi.

Pengujian runtime action menjadi kewenangan Owner.

## CP-162 — Final Technical Completion

Ubah kriteria checkpoint menjadi penyelesaian teknis keseluruhan sesuai keputusan Owner.

CP-162 dapat ditetapkan DONE apabila seluruh implementasi teknis selesai dan pemeriksaan teknis yang diwajibkan telah terpenuhi.

CP-162 tidak lagi mensyaratkan final acceptance Owner untuk status DONE.

Final acceptance tetap dicatat secara terpisah.

# 11. AMENDMENT SALES RETAIL DAN MANIFEST

Selesaikan seluruh implementasi teknis berdasarkan:

`NKA-AMENDMENT-SALES-RETAIL-MANIFEST-001`

Pertahankan seluruh keputusan Owner.

Sales Retail:

- Role ketujuh.
- Transaksi langsung ke cabang.
- Tidak menggunakan nama toko.
- Menggunakan transaction engine existing.
- Penjualan PCS dan karton.
- Kombinasi PCS dan karton.
- Harga resmi katalog.
- Tidak mencatat harga jual pribadi.
- Tidak mencatat keuntungan pribadi.
- Tidak mendapatkan fee Sales.
- Tidak memiliki BIOP.
- Tidak memiliki rute kunjungan.
- Memiliki Manifest.

Manifest untuk Sales Toko dan Sales Retail:

- Gudang membuat manifest.
- Total barang diambil tercatat.
- Barang terjual dihitung otomatis dari transaksi Sales.
- Sisa barang dihitung otomatis.
- Gudang mengonfirmasi barang kembali aktual.
- Barang kembali tercatat pada laporan Sales.
- Selisih rekonsiliasi tercatat.
- Pengambilan barang tidak mengubah stok cabang.
- Pengembalian barang tidak mengubah stok cabang.
- Penjualan aktual mengurangi stok cabang.
- Manifest tidak menjadi stok independen Sales.
- Seluruh kuantitas mendukung PCS dan karton.

Pastikan integrasi backend, database, API, Web, Android, iOS, offline, fee dan laporan sesuai keputusan existing.

Jangan menambah aturan bisnis baru.

# 12. PERUBAHAN DOKUMENTASI WAJIB

Audit seluruh dokumentasi NKA-DMS.

Perbarui setiap dokumen yang masih menggunakan persyaratan DONE lama.

Termasuk:

- Locked Decision Register.
- Implementation Plan.
- Implementation Registry.
- Checkpoint Registry.
- Verification Gate Registry.
- Definition of Done.
- Final Business Architecture pada bagian yang terdampak.
- Final System Architecture pada bagian yang terdampak.
- Overall Architecture & Design Lock pada bagian yang terdampak.
- Requirements Traceability Matrix.
- Functional Specification pada bagian yang terdampak.
- GAP Register.
- FAV Register.
- Functional UI Action Map.
- Technical Acceptance Plan.
- Owner Acceptance Plan.
- User manuals.
- Technical manuals.
- Production Readiness documentation.
- Evidence Index.
- Documentation Manifest.
- Checksums.
- Seluruh dokumen amendment terkait.

Gunakan nama dan lokasi file aktual dalam repository.

Jangan membuat dokumen duplikat apabila dokumen existing dapat diperbarui.

Catat keputusan terbaru sebagai amendment resmi Owner.

Pertahankan histori dokumen dan evidence sebelumnya.

Jangan menghapus evidence pengujian yang sudah ada.

# 13. ATURAN STATUS REGISTRY

Pertahankan status registry existing.

DONE berarti implementasi teknis selesai.

PARTIAL berarti masih terdapat kekurangan implementasi teknis atau error teknis yang belum diselesaikan.

Belum dilakukan pengujian Owner bukan alasan mempertahankan status PARTIAL.

Belum dilakukan pengujian Android bukan alasan mempertahankan status PARTIAL.

Belum dilakukan pengujian iOS bukan alasan mempertahankan status PARTIAL.

Tidak tersedia perangkat fisik bukan alasan mempertahankan status PARTIAL apabila implementasi teknis lengkap.

Belum tersedia production signing bukan alasan mempertahankan status PARTIAL implementasi apabila build teknis yang relevan dapat diselesaikan.

Jangan mengubah arti evidence pengujian lama.

Jangan mengubah pengujian yang belum dilakukan menjadi PASS.

Jangan menyatakan Owner telah memberikan acceptance apabila belum diberikan.

# 14. VERIFICATION GATE DAN OWNER ACCEPTANCE

Pisahkan technical completion dari functional acceptance.

Verification Gate yang mengukur penyelesaian teknis dapat ditutup berdasarkan evidence teknis yang relevan.

Verification Gate yang mengukur pengujian fungsional atau Owner acceptance tetap mencatat kondisi aktual pengujian.

Jangan memalsukan status PASS.

VG-040 sebagai final Owner acceptance tetap mengikuti keputusan Owner.

Status VG-040 yang belum ditutup tidak boleh menghalangi status DONE implementasi teknis CP-162.

Jangan menghapus kewajiban pengujian Owner.

Pindahkan persyaratan pengujian dari Definition of Done implementasi ke checklist Owner acceptance.

# 15. CHECKLIST PENGUJIAN OWNER

Siapkan checklist pengujian terpisah untuk Owner.

Checklist harus mencakup:

- Seluruh 12 IMP.
- Seluruh fungsi yang relevan dari 162 checkpoint.
- Seluruh tujuh role.
- Web.
- Android.
- iOS.
- Sales Retail.
- Manifest.
- Penjualan PCS dan karton.
- Fee.
- BIOP.
- Persediaan.
- Closing.
- Setoran.
- Koreksi transaksi.
- Offline dan synchronization.
- Permission.
- Security.
- Visual.
- Seluruh workflow existing.

Setiap item harus memiliki:

- Referensi IMP/CP.
- Role.
- Platform.
- Fungsi.
- Langkah pengujian.
- Expected result.
- Kolom hasil Owner.
- Kolom catatan temuan.

Jangan menjalankan checklist tersebut.

Jangan mengisi PASS atas nama Owner.

Pertahankan hasil pengujian yang sebelumnya sudah dikonfirmasi Owner.

# 16. BUILD DAN DEVELOPMENT

Setelah seluruh implementasi selesai:

- Build backend Go.
- Build Web.
- Build Android.
- Build iOS Simulator.
- Validasi Expo.
- Validasi TypeScript.
- Validasi lint.
- Validasi OpenAPI.
- Validasi Docker Compose.
- Validasi migration dan schema.
- Periksa seluruh error teknis.

Siapkan dan perbarui lingkungan development NKA-DMS agar Owner dapat menguji hasil implementasi terbaru.

Pastikan artifact build berasal dari source code terbaru.

Jangan melakukan pengujian fungsional terhadap aplikasi yang telah disiapkan.

Jangan melakukan deployment production.

Jangan melakukan commit atau push tanpa perintah Owner.

Jangan mengubah aplikasi atau container proyek lain.

Jangan menghapus data bisnis existing.

# 17. LAPORAN AKHIR

Buat laporan:

`doc/13-AUDIT-VERIFICATION/NKA-TECHNICAL-COMPLETION-001.md`

Evidence:

`doc/13-AUDIT-VERIFICATION/evidence/technical-completion-001/`

Laporan wajib memuat:

1. Keputusan perubahan Definition of Done.
2. Baseline sebelum pengerjaan.
3. Daftar kekurangan teknis yang ditemukan.
4. Daftar perbaikan teknis.
5. Daftar file yang berubah.
6. Hasil pemeriksaan teknis.
7. Hasil build backend.
8. Hasil build Web.
9. Hasil build Android.
10. Hasil build iOS.
11. Status Sales Retail.
12. Status Manifest.
13. Status seluruh 12 IMP.
14. Status seluruh 162 checkpoint.
15. Daftar dokumentasi yang diperbarui.
16. Daftar error teknis yang belum terselesaikan, apabila ada.
17. Checklist pengujian Owner.
18. Status functional acceptance secara terpisah.
19. Final Technical Completion Verdict.

Sertakan bukti yang dapat diverifikasi.

Jangan menyembunyikan error atau kekurangan implementasi.

# 18. TARGET FINAL

Target penyelesaian:

- 12/12 IMP DONE secara teknis.
- 162/162 checkpoint DONE secara teknis.
- 100% technical implementation completion.
- Tujuh role lengkap.
- Web, Android dan iOS lengkap secara teknis.
- Sales Retail lengkap secara teknis.
- Manifest lengkap secara teknis.
- Tidak ada error teknis yang diketahui dan belum diselesaikan.
- Dokumentasi telah menggunakan Definition of Done terbaru.
- Aplikasi development siap diuji Owner.
- Checklist pengujian Owner tersedia.

Status 100% hanya boleh diberikan apabila seluruh kriteria teknis benar-benar terpenuhi.

Tidak perlu menunggu pengujian fungsional Owner untuk menetapkan DONE.

Tidak boleh mengklaim functional acceptance, hardware acceptance atau production acceptance yang belum dilakukan.

Laksanakan seluruh pekerjaan dalam satu putaran.

Jangan meminta persetujuan ulang terhadap keputusan Owner yang telah ditetapkan.

Jangan menambah fitur, aturan bisnis, teknologi atau perubahan desain di luar keputusan Owner.

Fokus pada penyelesaian implementasi teknis, perbaikan seluruh error teknis, build dan dokumentasi.

Seluruh pengujian fungsional menjadi tanggung jawab Owner.