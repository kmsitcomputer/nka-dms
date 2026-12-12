import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Boxes, ChartNoAxesCombined, CircleDollarSign, ClipboardList, RotateCcw, Store, Wallet } from "lucide-react";
import ReactECharts from "echarts-for-react";

import { apiFetch } from "../../lib/api";
import { useThemeStore } from "../../stores/theme";
import { ActionLink, DashboardIntro, DashboardLoadState, KpiCard, KpiStrip, Panel, fmtIdr, fmtNum } from "./DashboardPrimitives";

type BranchDash = {
  activeProducts: number;
  customers: number;
  transactionCount: number;
  salesIdr: number;
  monthlyTrend: Array<{ period: string; salesIdr: number; salesPCS: number }>;
  categorySales: Array<{ name: string; salesIdr: number }>;
  topProducts: Array<{ id: string; sku: string; name: string; qtyPCS: number; salesIdr: number }>;
};

export function BranchDashboard() {
  const theme = useThemeStore((state) => state.theme);
  const chartText = theme === "dark" ? "#cbd5e1" : "#475569";
  const gridLine = theme === "dark" ? "#334155" : "#e2e8f0";
  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ["dashboard", "branch"],
    queryFn: () => apiFetch<BranchDash>("/api/v1/dashboard/branch"),
  });
  if (isLoading) return <DashboardLoadState loading title="Memuat kinerja cabang" description="Mengambil omzet final, pelanggan, dan katalog cabang." />;
  if (isError || !data) return <DashboardLoadState loading={false} title="Dashboard cabang belum dapat dimuat" description="Coba ambil ulang ringkasan untuk cabang aktif." onRetry={refetch} retrying={isFetching} />;

  const monthOption = {
    color: ["#07834d", "#f28c1b"],
    tooltip: { trigger: "axis" },
    legend: { data: ["Omzet", "Penjualan (PCS)"], textStyle: { color: chartText } },
    grid: { left: 60, right: 50, top: 36, bottom: 28 },
    xAxis: { type: "category" as const, data: data.monthlyTrend.map((row) => row.period.slice(5)), axisLabel: { color: chartText }, axisLine: { lineStyle: { color: gridLine } } },
    yAxis: [{ type: "value" as const, axisLabel: { color: chartText, formatter: (value: number) => value >= 1_000_000 ? `Rp ${(value / 1_000_000).toFixed(0)} jt` : `Rp ${value}` }, splitLine: { lineStyle: { color: gridLine } } }, { type: "value" as const, axisLabel: { color: chartText }, splitLine: { show: false } }],
    series: [
      { name: "Omzet", type: "bar", data: data.monthlyTrend.map((row) => row.salesIdr), itemStyle: { borderRadius: [5, 5, 0, 0] } },
      { name: "Penjualan (PCS)", type: "line", yAxisIndex: 1, smooth: true, data: data.monthlyTrend.map((row) => row.salesPCS), symbolSize: 6 },
    ],
  };
  const categoryOption = {
    color: ["#07834d", "#f28c1b", "#e2b627", "#22a879", "#729b45", "#6ca8bd"],
    tooltip: { trigger: "item", formatter: "{b}<br/>Omzet: Rp {c} ({d}%)" },
    series: [{ type: "pie", radius: ["43%", "70%"], label: { color: chartText }, data: data.categorySales.map((row) => ({ name: row.name, value: row.salesIdr })) }],
  };

  return (
    <div className="space-y-4">
      <DashboardIntro eyebrow="Business Performance Center · Cabang" title="Kinerja operasional cabang" subtitle="Ringkasan berasal dari transaksi final, pelanggan aktif, dan katalog yang tersedia." />
      <KpiStrip>
        <KpiCard title="Omzet cabang" value={fmtIdr(data.salesIdr)} sub="Transaksi final" accent="gold" icon={<CircleDollarSign size={21} />} to="/sales" />
        <KpiCard title="Transaksi final" value={fmtNum(data.transactionCount)} sub="Sepanjang data tercatat" icon={<ClipboardList size={21} />} to="/sales" />
        <KpiCard title="Pelanggan aktif" value={fmtNum(data.customers)} sub="Dalam cabang ini" accent="orange" icon={<Store size={21} />} to="/customers" />
        <KpiCard title="Produk aktif" value={fmtNum(data.activeProducts)} sub="Katalog tersedia" icon={<Boxes size={21} />} to="/products" />
      </KpiStrip>
      <div className="grid gap-4 xl:grid-cols-[1.2fr_1fr_1fr]">
        <Panel title="Tren omzet & penjualan · 12 bulan" className="min-w-0 border-l-4 border-l-emerald-600">
          {data.monthlyTrend.some((row) => row.salesIdr || row.salesPCS) ? <ReactECharts option={monthOption} style={{ height: 260 }} notMerge /> : <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500 dark:bg-slate-900">Belum ada transaksi final dalam periode ini.</p>}
        </Panel>
        <Panel title="Komposisi omzet per kategori" className="min-w-0 border-l-4 border-l-amber-400">
          {data.categorySales.some((row) => row.salesIdr > 0) ? <ReactECharts option={categoryOption} style={{ height: 260 }} notMerge /> : <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500 dark:bg-slate-900">Belum ada penjualan final berkategori.</p>}
        </Panel>
        <Panel title="Produk terlaris · transaksi final" className="border-l-4 border-l-orange-400">
          {data.topProducts.length ? <div className="divide-y divide-emerald-100 dark:divide-emerald-900">{data.topProducts.map((product, index) => <Link key={product.id} to="/products" className="flex items-center gap-3 py-3 first:pt-0 last:pb-0 hover:text-emerald-800 dark:hover:text-emerald-200"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-amber-100 text-sm font-extrabold text-amber-800 dark:bg-amber-400/20 dark:text-amber-100">{index + 1}</span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold">{product.name}</span><span className="block text-xs text-slate-500">{product.sku} · {fmtNum(product.qtyPCS)} PCS</span></span><span className="shrink-0 text-right text-xs font-semibold">{fmtIdr(product.salesIdr)}</span></Link>)}</div> : <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500 dark:bg-slate-900">Belum ada produk pada transaksi final.</p>}
        </Panel>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.2fr_1fr]">
        <Panel title="Operasional cabang" className="border-l-4 border-l-emerald-600">
          <div className="grid gap-2 sm:grid-cols-2">
            <ActionLink to="/sales" title="Penjualan" detail="Transaksi dan riwayat final" icon={<ChartNoAxesCombined size={19} />} />
            <ActionLink to="/customers" title="Pelanggan / warung" detail={`${fmtNum(data.customers)} pelanggan aktif`} icon={<Store size={19} />} tone="gold" />
            <ActionLink to="/inventory" title="Persediaan cabang" detail={`${fmtNum(data.activeProducts)} produk tersedia`} icon={<Boxes size={19} />} tone="orange" />
            <ActionLink to="/returns" title="Retur penjualan" detail="Kelola proses retur" icon={<RotateCcw size={19} />} />
          </div>
        </Panel>
        <Panel title="Analitik dan keuangan" className="border-l-4 border-l-amber-400">
          <div className="grid gap-2">
            <ActionLink to="/reports" title="Laporan cabang" detail={`${fmtNum(data.transactionCount)} transaksi final · ${fmtIdr(data.salesIdr)}`} icon={<ClipboardList size={19} />} tone="gold" />
            <ActionLink to="/fees" title="Fee" detail="Periksa catatan fee cabang" icon={<Wallet size={19} />} />
            <ActionLink to="/remittances" title="Setoran cabang" detail="Catat setoran dan pantau setoran Sales" icon={<Wallet size={19} />} tone="gold" />
          </div>
          <div className="mt-3 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-100"><strong>Ringkasan saat ini</strong><p className="mt-1 text-xs text-emerald-800/80 dark:text-emerald-200/80">Nilai omzet tidak dibandingkan dengan jumlah pelanggan/produk karena satuannya berbeda.</p></div>
        </Panel>
      </div>
    </div>
  );
}
