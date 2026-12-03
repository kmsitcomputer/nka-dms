
## Penelusuran sumber tambahan

Pencarian file bernama NKA/FAV/FDR/GAP/ERD di workspace `KMSIT-Server` dan direktori lokal Codex tidak menemukan salinan primer tambahan yang dapat dicocokkan. Pencarian teks NKA-DOC-AUDIT/REMED dan KMSITRouting pada lokasi tersebut juga tidak menemukan histori persetujuan atau naskah sumber lain. Direktori aplikasi lain mengandung dokumentasi/API, tetapi tidak ada bukti asal-usulnya sebagai sumber NKA; karenanya tidak dipakai. Pada VPS, source source gateway tidak muncul pada inventaris artefak `/opt/kmsit-routing` non-secret maupun listing file image yang diperiksa; konfigurasi, binary, release metadata dan smoke script tersedia.

## Batas pembaruan traceability

Kolom gate pada requirement matrix memuat VG hanya bila seluruh CP gate yang tercatat tercakup pada CP domain baris GAP itu. Satu baris, GAP-025 (M03: CP-014–015), tidak memiliki VG dengan rentang CP sepenuhnya di dalam mapping tersebut. Tidak dibuat gate baru atau hubungan parsial yang dapat terbaca sebagai coverage penuh. Baris itu ditandai evidence gap. Relasi aksi/acceptance yang lebih rinci tetap tidak dapat dibentuk tanpa requirement aksi atau daftar FAV gate sumber.

## Daftar penambahan dan perubahan dokumen sesi ini

- Ditambahkan `NKA-DOC-REMED-002.md` dan `NKA-DOC-REAUDIT-002.md` sebagai laporan remediasi putaran ini.
- Diperbarui `REQUIREMENT-TRACEABILITY.csv` agar gate terkait hanya menyatakan coverage penuh terhadap CP yang ditulis untuk GAP; GAP-025 ditandai evidence gap karena tidak ada gate yang seluruh CP-nya terkandung dalam mapping CP domain itu.
- Diperbarui `NKA-DOC-REAUDIT-001.md` untuk mengoreksi klaim traceability lama, mencatat penelusuran sumber tambahan, dan menjelaskan keterbatasan source gateway.
- Pembaruan README aset, FAV/Finding Register/Package Audit, penghapusan `.DS_Store`, serta pembaruan manifest/checksum telah dilakukan pada putaran NKA-DOC-REMED-001 sebelumnya dan diinventarisasi ulang di sini; bukan dilakukan ulang atau dihitung sebagai penghapusan baru.
