# Akun login DEV (Owner)

Identitas berikut hanya dipakai untuk pengujian role di development. Password tidak disimpan dalam repository; minta atau kelola melalui kanal lokal yang aman. **Jangan gunakan akun DEV di production.**

| Role | Identitas login (username / email / HP) | Cabang DEV |
|------|------------------------------------------|------------|
| Pusat (superadmin) | `admin@niagakitaabadi.com` | Pusat (lintas cabang) |
| Owner Cabang | `cabang1@niagakitaabadi.com` | TST1 — Cabang Uji 1 |
| Admin Cabang | `adm1@niagakitaabadi.com` | TST1 |
| Gudang | `warehouse@niagakitaabadi.com` | TST1 |
| Sales | `sales@niagakitaabadi.com` | TST1 |
| Mitra | `toko@niagakitaabadi.com` | Terikat akun mitra di DEV |

Pada database development yang masih kosong, bootstrap user `pusat` / `pusat@nka.local` hanya dibuat bila `NKA_DEV_BOOTSTRAP_PASSWORD` diberikan secara lokal. Password bootstrap tidak dicatat di Git.

API login menerima field JSON `username` dengan nilai username, email, atau nomor HP terdaftar (`POST /api/v1/auth/login`).

Web DEV: https://nkadms.kmsit.localhost — setelah deploy image web terbaru, form login membaca nilai autofill lewat `FormData` pada submit.
