# DEV role cleanup — 2026-12-11

## Gejala
Login akun Sales (`sales@niagakitaabadi.com`, "Sales Uji") di aplikasi mobile menampilkan role **Gudang (WAREHOUSE)**. Dilaporkan juga "Network request failed" di emulator Android.

## Akar masalah (terverifikasi)
- Akun sales punya dua grant di `user_roles` (cabang TST1): WAREHOUSE `is_primary=true` dan SALES `is_primary=false`.
- API membangun konteks aktif dari role primary (`apps/api/internal/server/auth_handlers.go`), sehingga `GET /auth/me` mengembalikan `roleCode=WAREHOUSE`. Aplikasi menampilkan role apa adanya → Gudang. Bukan bug aplikasi/build.
- "Network request failed": container API DEV (`docker-api-1`) sempat restart/down; kini sehat (emulator → `10.0.2.2:19080` menjawab HTTP valid).

## Perubahan (DEV saja, transaksi, reversibel)
- Hapus grant WAREHOUSE milik sales (id `6c98eca0-f4c7-4657-9f08-8c5049904461`).
- Hapus grant SALES ekstra milik adm1 (id `086236e0-2ef1-4f4a-a2c1-5e3631d369f4`).
- Set grant SALES sales menjadi primary (id `8683cd5e-c41d-4c60-b299-3519d6d2f584`).
- Hasil: sales → SALES (primary, tunggal); adm1 → BRANCH_ADMIN (primary, tunggal).

## Verifikasi
- DB: `after.json`.
- API `/auth/me`: sales → `SALES` (`sales.write=true`); adm1 → `BRANCH_ADMIN`.

## Berkas
- `before.json` — state sebelum perubahan.
- `apply.sql` — transaksi cleanup yang diterapkan.
- `rollback.sql` — pemulihan state semula.
- `after.json` — state sesudah perubahan.
