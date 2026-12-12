import type { UserContext } from "./api";

export const roleTitles: Record<UserContext["roleCode"], { title: string; subtitle: string }> = {
  CENTRAL: { title: "Executive Command Center", subtitle: "Pusat — komando operasional" },
  BRANCH_OWNER: { title: "Business Performance Center", subtitle: "Pemilik Cabang" },
  BRANCH_ADMIN: { title: "Financial Operations", subtitle: "Admin & Finance" },
  WAREHOUSE: { title: "Smart Inventory", subtitle: "Gudang & stok" },
  SALES: { title: "Sales Toko", subtitle: "Kunjungan & transaksi" },
  SALES_RETAIL: { title: "Sales Retail", subtitle: "Penjualan langsung ke cabang" },
  PARTNER: { title: "Premium B2B", subtitle: "Mitra — katalog & pesanan" },
};
