import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Boxes, ClipboardCheck, PackagePlus, RotateCcw, ScanBarcode } from "lucide-react";
import ReactECharts from "echarts-for-react";

import { apiFetch } from "../../lib/api";
import { useThemeStore } from "../../stores/theme";
import { ActionLink, DashboardIntro, DashboardLoadState, KpiCard, KpiStrip, Panel, fmtNum } from "./DashboardPrimitives";

type WhDash = {
  stockedProducts: number;
  stockPCS: number;
  movementTrend: Array<{ day: string; inboundPCS: number; outboundPCS: number }>;
  recentMovements: Array<{ id: string; sku: string; name: string; qtyPCS: number; movementType: string; createdAt: string }>;
};

export function WarehouseDashboard() {
  const theme = useThemeStore((state) => state.theme);
  const chartText = theme === "dark" ? "#cbd5e1" : "#475569";
  const gridLine = theme === "dark" ? "#334155" : "#e2e8f0";
  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ["dashboard", "warehouse"],
    queryFn: () => apiFetch<WhDash>("/api/v1/dashboard/warehouse"),
  });
  if (isLoading) return <DashboardLoadState loading title="Memuat Smart Inventory" description="Mengambil saldo stok dan pergerakan persediaan terbaru." />;
  if (isError || !data) return <DashboardLoadState loading={false} title="Dashboard gudang belum dapat dimuat" description="Coba ambil ulang saldo dan pergerakan persediaan." onRetry={refetch} retrying={isFetching} />;

  const movementOption = {
    color: ["#07834d", "#f28c1b"],
    tooltip: { trigger: "axis" },
    legend: { data: ["Barang masuk", "Barang keluar"], textStyle: { color: chartText } },
    grid: { left: 44, right: 18, top: 34, bottom: 28 },
    xAxis: { type: "category" as const, data: data.movementTrend.map((row) => new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", timeZone: "Asia/Jakarta" }).format(new Date(`${row.day}T12:00:00+07:00`))), axisLabel: { color: chartText }, axisLine: { lineStyle: { color: gridLine } } },
    yAxis: { type: "value" as const, name: "PCS", nameTextStyle: { color: chartText }, axisLabel: { color: chartText }, splitLine: { lineStyle: { color: gridLine } } },
    series: [
      { name: "Barang masuk", type: "bar", data: data.movementTrend.map((row) => row.inboundPCS), itemStyle: { borderRadius: [4, 4, 0, 0] } },
      { name: "Barang keluar", type: "bar", data: data.movementTrend.map((row) => row.outboundPCS), itemStyle: { borderRadius: [4, 4, 0, 0] } },
    ],
  };

  return (
    <div className="space-y-4">
      <DashboardIntro eyebrow="Smart Inventory Workspace · Gudang" title="Penerimaan, persediaan, dan pergerakan barang" subtitle="Ringkasan kuantitas diambil dari saldo persediaan yang tersimpan." />
      <KpiStrip>
        <KpiCard title="SKU dengan saldo" value={fmtNum(data.stockedProducts)} sub="Produk tercatat di persediaan" accent="gold" icon={<PackagePlus size={21} />} to="/inventory" />
        <KpiCard title="Total stok" value={`${fmtNum(data.stockPCS)} PCS`} sub="Saldo kuantitas saat ini" icon={<Boxes size={21} />} to="/inventory" />
      </KpiStrip>
      <div className="grid gap-4 xl:grid-cols-[1.2fr_1fr]">
        <Panel title="Operasi gudang" className="border-l-4 border-l-emerald-600">
          <div className="grid gap-2 sm:grid-cols-2">
            <ActionLink to="/inventory" title="Periksa stok" detail="Saldo per produk dan cabang" icon={<Boxes size={19} />} />
            <ActionLink to="/products" title="Katalog produk" detail="Kode, kategori, dan satuan" icon={<ScanBarcode size={19} />} tone="gold" />
            <ActionLink to="/returns" title="Retur barang" detail="Tinjau barang retur" icon={<RotateCcw size={19} />} tone="orange" />
          </div>
        </Panel>
        <Panel title="Pergerakan stok · 7 hari" className="min-w-0 border-l-4 border-l-amber-400">
          {data.movementTrend.some((row) => row.inboundPCS || row.outboundPCS) ? <ReactECharts option={movementOption} style={{ height: 220 }} notMerge /> : <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500 dark:bg-slate-900">Belum ada pergerakan stok dalam 7 hari terakhir.</p>}
        </Panel>
      </div>
      <div className="grid gap-4 xl:grid-cols-[1.3fr_1fr]">
        <Panel title="Aktivitas persediaan terkini" className="border-l-4 border-l-emerald-600">
          {data.recentMovements.length ? <div className="divide-y divide-emerald-100 dark:divide-emerald-900">{data.recentMovements.map((movement) => <div key={movement.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0"><span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${movement.qtyPCS >= 0 ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-200" : "bg-orange-100 text-orange-800 dark:bg-orange-400/15 dark:text-orange-200"}`}><PackagePlus size={17} /></span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold text-slate-900 dark:text-white">{movement.name}</span><span className="block text-xs text-slate-500">{movement.sku} · {movement.movementType.replace(/_/g, " ")}</span></span><span className={`shrink-0 text-sm font-extrabold tabular-nums ${movement.qtyPCS >= 0 ? "text-emerald-700 dark:text-emerald-300" : "text-orange-700 dark:text-orange-300"}`}>{movement.qtyPCS > 0 ? "+" : ""}{fmtNum(movement.qtyPCS)} PCS</span></div>)}</div> : <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500 dark:bg-slate-900">Belum ada pergerakan stok tercatat.</p>}
        </Panel>
        <Panel title="Akses pekerjaan" className="border-l-4 border-l-amber-400">
          <div className="grid gap-2"><ActionLink to="/sales" title="Transaksi terkait stok" detail="Baca item penjualan yang tercatat" icon={<PackagePlus size={19} />} tone="gold" /><ActionLink to="/reports" title="Laporan gudang" detail="Buka ringkasan persediaan" icon={<ClipboardCheck size={19} />} /></div>
          <div className="mt-3 flex flex-wrap gap-2"><Link to="/inventory" className="rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-800">Buka persediaan</Link><Link to="/notifications" className="rounded-xl border border-emerald-300 px-4 py-2.5 text-sm font-bold text-emerald-800 hover:bg-emerald-50 dark:text-emerald-200">Lihat notifikasi</Link></div>
        </Panel>
      </div>
    </div>
  );
}
