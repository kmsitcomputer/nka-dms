# Security Specification — baseline FDR

| ID | Kontrol |
| --- | --- |
| SEC-01 | HTTPS/TLS |
| SEC-02 | Secure password hashing |
| SEC-03 | Role-Based Access Control |
| SEC-04 | Branch-level data isolation |
| SEC-05 | Secure session dan token |
| SEC-06 | Session revocation |
| SEC-07 | Rate limiting |
| SEC-08 | Server-side input validation |
| SEC-09 | SQL injection protection |
| SEC-10 | CSRF dan XSS protection |
| SEC-11 | Protected file access |
| SEC-12 | Upload validation |
| SEC-13 | Audit trail |
| SEC-14 | Transaction idempotency |
| SEC-15 | Database transaction integrity |
| SEC-16 | Secret management |
| SEC-17 | Backup verification |
| SEC-18 | Restore verification |
| SEC-19 | Historical data protection |
| SEC-20 | Offline data protection |

Pusat mengontrol harga, fee, cabang dan transfer pelanggan; Owner scope cabang, dapat rangkap Admin/Gudang; Admin scope cabang, verifikasi/closing/koreksi; Gudang scope penempatan; Sales hanya transaksi pribadi, semua pelanggan cabang; Mitra akun terkait pelanggan sendiri. Hak akses rekening dibatasi sesuai hak finansial. Matriks aksi lengkap belum tersedia. Tidak mengandalkan penyembunyian menu untuk authorization.
