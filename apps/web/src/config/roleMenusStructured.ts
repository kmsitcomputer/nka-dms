import type { RoleCode } from "@nka/shared-types";

export type MenuItem = { label: string; path: string };
export type MenuGroup = { label: string; items: MenuItem[]; defaultOpen?: boolean };

export const roleMenuLabel: Record<RoleCode, string> = {
  CENTRAL: "PUSAT",
  BRANCH_OWNER: "OWNER CABANG",
  BRANCH_ADMIN: "ADMIN",
  WAREHOUSE: "GUDANG",
  SALES: "SALES TOKO",
  SALES_RETAIL: "SALES RETAIL",
  PARTNER: "MITRA",
};

/** Navigasi selaras mockup Visual Design Lock (label mockup → path implementasi). */
export const roleMenuGroups: Record<RoleCode, MenuGroup[]> = {
  CENTRAL: [
    {
      label: "Utama",
      defaultOpen: true,
      items: [
        { label: "Dashboard Pusat", path: "/" },
        { label: "Monitoring Cabang", path: "/branches" },
        { label: "Akun Karyawan", path: "/employees" },
        { label: "Penjualan & Distribusi", path: "/sales" },
        { label: "Fee & Insentif", path: "/fees" },
        { label: "BIOP & Setoran", path: "/biop" },
        { label: "Rekonsiliasi Setoran", path: "/remittances" },
        { label: "Kas, Bank & Arus Dana", path: "/financial" },
        { label: "Stok & Persediaan", path: "/inventory" },
        { label: "Distribusi Stok", path: "/distribution" },
        { label: "Supplier & Penerimaan", path: "/suppliers" },
        { label: "Manifest Sales", path: "/manifests" },
        { label: "Profil Perusahaan", path: "/company" },
        { label: "Konfigurasi GPS kunjungan", path: "/system-settings" },
        { label: "Audit & Backup", path: "/audit-backup" },
      ],
    },
    {
      label: "Master Data",
      items: [
        { label: "Produk", path: "/products" },
        { label: "Pelanggan", path: "/customers" },
        { label: "Transfer Pelanggan", path: "/customers/transfer" },
        { label: "Akun Mitra", path: "/partner-accounts" },
        { label: "Peta Pelanggan", path: "/customers/map" },
      ],
    },
    {
      label: "Analitik & Laporan",
      items: [
        { label: "Laporan Penjualan", path: "/reports" },
        { label: "Notifikasi & Alert", path: "/notifications" },
        { label: "Retur", path: "/returns" },
      ],
    },
  ],
  BRANCH_OWNER: [
    {
      label: "Kinerja Cabang",
      defaultOpen: true,
      items: [
        { label: "Dashboard Cabang", path: "/" },
        { label: "Closing Harian", path: "/daily-closing" },
        { label: "Kelola Tim Cabang", path: "/employees" },
        { label: "Penjualan", path: "/sales" },
        { label: "Pelanggan", path: "/customers" },
        { label: "Pesanan Mitra", path: "/orders" },
        { label: "Persediaan", path: "/inventory" },
        { label: "Distribusi Stok", path: "/distribution" },
        { label: "Supplier & Penerimaan", path: "/suppliers" },
        { label: "Manifest Sales", path: "/manifests" },
        { label: "Fee", path: "/fees" },
        { label: "BIOP", path: "/biop" },
        { label: "Setoran Cabang", path: "/remittances" },
        { label: "Kas & Arus Dana", path: "/financial" },
        { label: "Laporan", path: "/reports" },
        { label: "Notifikasi", path: "/notifications" },
        { label: "Retur", path: "/returns" },
      ],
    },
  ],
  BRANCH_ADMIN: [
    {
      label: "Operasi Keuangan",
      defaultOpen: true,
      items: [
        { label: "Dashboard Admin", path: "/" },
        { label: "Closing Harian", path: "/daily-closing" },
        { label: "Admin Gudang & Sales", path: "/employees" },
        { label: "Verifikasi Penjualan", path: "/verifications" },
        { label: "Penjualan", path: "/sales" },
        { label: "Pesanan Mitra", path: "/orders" },
        { label: "BIOP", path: "/biop" },
        { label: "Setoran & Fee", path: "/fees" },
        { label: "Rekonsiliasi Setoran", path: "/remittances" },
        { label: "Kas & Arus Dana", path: "/financial" },
        { label: "Pelanggan", path: "/customers" },
        { label: "Persediaan", path: "/inventory" },
        { label: "Distribusi Stok", path: "/distribution" },
        { label: "Supplier & Penerimaan", path: "/suppliers" },
        { label: "Manifest Sales", path: "/manifests" },
        { label: "Laporan", path: "/reports" },
        { label: "Notifikasi", path: "/notifications" },
        { label: "Retur", path: "/returns" },
      ],
    },
  ],
  WAREHOUSE: [
    {
      label: "Smart Inventory",
      defaultOpen: true,
      items: [
        { label: "Dashboard Gudang", path: "/" },
        { label: "Produk", path: "/products" },
        { label: "Stok", path: "/inventory" },
        { label: "Distribusi Stok", path: "/distribution" },
        { label: "Supplier & Penerimaan", path: "/suppliers" },
        { label: "Manifest Sales", path: "/manifests" },
        { label: "Penjualan", path: "/sales" },
        { label: "Retur", path: "/returns" },
        { label: "Laporan", path: "/reports" },
        { label: "Notifikasi", path: "/notifications" },
      ],
    },
  ],
  SALES: [
    {
      label: "Lapangan",
      defaultOpen: true,
      items: [
        { label: "Dashboard Sales", path: "/" },
        { label: "Pelanggan", path: "/customers" },
        { label: "Peta & Navigasi", path: "/customers/map" },
        { label: "Rencana rute mingguan", path: "/routes" },
        { label: "Manifest", path: "/manifests" },
        { label: "Registrasi Warung", path: "/customers/register" },
        { label: "Penjualan", path: "/sales" },
        { label: "Pesanan Mitra", path: "/orders" },
        { label: "BIOP", path: "/biop" },
        { label: "Setoran Sales", path: "/remittances" },
        { label: "Laporan Saya", path: "/reports" },
        { label: "Notifikasi", path: "/notifications" },
        { label: "Retur", path: "/returns" },
      ],
    },
  ],
  SALES_RETAIL: [
    {
      label: "Penjualan Retail",
      defaultOpen: true,
      items: [
        { label: "Dashboard Retail", path: "/" },
        { label: "Produk & Harga", path: "/products" },
        { label: "Transaksi Retail", path: "/sales" },
        { label: "Manifest", path: "/manifests" },
        { label: "Setoran", path: "/remittances" },
        { label: "Laporan Saya", path: "/reports" },
        { label: "Notifikasi", path: "/notifications" },
      ],
    },
  ],
  PARTNER: [
    {
      label: "Belanja B2B",
      defaultOpen: true,
      items: [
        { label: "Beranda Mitra", path: "/" },
        { label: "Katalog Produk", path: "/products" },
        { label: "Pesanan Saya", path: "/orders" },
        { label: "Notifikasi", path: "/notifications" },
        { label: "Retur", path: "/returns" },
      ],
    },
  ],
};
