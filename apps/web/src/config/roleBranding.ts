import type { RoleCode } from "@nka/shared-types";

export type RoleBranding = {
  workspaceTitle: string;
  workspaceSubtitle: string;
  accentClass: string;
  heroGradient: string;
};

export const roleBranding: Record<RoleCode, RoleBranding> = {
  CENTRAL: {
    workspaceTitle: "Executive Command Center",
    workspaceSubtitle: "Pusat — visibilitas lintas cabang dan komando operasional",
    accentClass: "from-emerald-600 via-emerald-500 to-amber-400",
    heroGradient: "bg-gradient-to-br from-emerald-600/90 via-emerald-500/80 to-amber-500/70",
  },
  BRANCH_OWNER: {
    workspaceTitle: "Business Performance Center",
    workspaceSubtitle: "Pemilik Cabang — kinerja bisnis dan pelanggan",
    accentClass: "from-emerald-700 via-gold-brand to-orange-brand",
    heroGradient: "bg-gradient-to-br from-emerald-700/90 via-amber-600/70 to-orange-500/60",
  },
  BRANCH_ADMIN: {
    workspaceTitle: "Financial Operations Workspace",
    workspaceSubtitle: "Admin & Finance — verifikasi, setoran, dan operasi keuangan",
    accentClass: "from-slate-800 via-emerald-600 to-amber-500",
    heroGradient: "bg-gradient-to-br from-slate-800/90 via-emerald-600/80 to-amber-500/70",
  },
  WAREHOUSE: {
    workspaceTitle: "Smart Inventory Workspace",
    workspaceSubtitle: "Gudang — stok, produk, dan mutasi persediaan",
    accentClass: "from-emerald-800 via-teal-600 to-amber-400",
    heroGradient: "bg-gradient-to-br from-emerald-800/90 via-teal-600/75 to-amber-400/60",
  },
  SALES: {
    workspaceTitle: "Sales Toko & Navigation",
    workspaceSubtitle: "Sales Toko — kunjungan, rute, dan transaksi lapangan",
    accentClass: "from-orange-brand via-emerald-600 to-emerald-400",
    heroGradient: "bg-gradient-to-br from-orange-500/85 via-emerald-600/80 to-emerald-400/70",
  },
  SALES_RETAIL: {
    workspaceTitle: "Sales Retail",
    workspaceSubtitle: "Penjualan langsung ke cabang — katalog, manifest, transaksi dan laporan",
    accentClass: "from-orange-brand via-emerald-600 to-emerald-400",
    heroGradient: "bg-gradient-to-br from-orange-500/85 via-emerald-600/80 to-emerald-400/70",
  },
  PARTNER: {
    workspaceTitle: "Premium B2B Shopping",
    workspaceSubtitle: "Mitra — katalog, pesanan, dan layanan pelanggan",
    accentClass: "from-amber-600 via-emerald-600 to-emerald-400",
    heroGradient: "bg-gradient-to-br from-amber-600/85 via-emerald-600/80 to-emerald-300/65",
  },
};
