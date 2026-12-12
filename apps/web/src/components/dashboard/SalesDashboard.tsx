import { useQuery } from "@tanstack/react-query";
import ReactECharts from "echarts-for-react";
import { Link } from "react-router-dom";
import { CircleDollarSign, ClipboardList, MapPinned, PackageCheck, ReceiptText, Store, Users } from "lucide-react";

import { apiFetch } from "../../lib/api";
import { useThemeStore } from "../../stores/theme";
import { ActionLink, DashboardIntro, DashboardLoadState, KpiCard, KpiStrip, Panel, fmtIdr, fmtNum } from "./DashboardPrimitives";
import { SalesRoutePreview } from "./SalesRoutePreview";

type SalesDash = {
  transactionCount: number;
  subtotalIdr: number;
  todayTransactionCount: number;
  todaySubtotalIdr: number;
  visitsToday: number;
  pendingPartnerOrders: number;
  dailyTrend: Array<{ day: string; salesIdr: number; salesPCS: number; transactionCount: number }>;
};
type Visit = { id: string; customerName: string; checkInAt: string | null; checkOutAt: string | null; gpsWarningReason?: string | null };

export function SalesDashboard({ retail = false }: { retail?: boolean }) {
  const theme = useThemeStore((state) => state.theme);
  const chartText = theme === "dark" ? "#cbd5e1" : "#475569";
  const gridLine = theme === "dark" ? "#334155" : "#e2e8f0";
  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ["dashboard", "sales-full"],
    queryFn: () => apiFetch<SalesDash>("/api/v1/dashboard/sales"),
  });
  const visits = useQuery({
    queryKey: ["field-visits"],
    queryFn: () => apiFetch<Visit[]>("/api/v1/visits"),
    enabled: !retail,
  });
  if (isLoading) return <DashboardLoadState loading title={retail ? "Memuat dashboard Retail" : "Memuat dashboard Sales"} description="Mengambil ringkasan transaksi dan aktivitas." />;
  if (isError || !data) return <DashboardLoadState loading={false} title="Dashboard belum dapat dimuat" description="Coba ambil ulang ringkasan penjualan." onRetry={refetch} retrying={isFetching} />;

  const trendOption = {
    color: ["#07834d", "#f28c1b"],
    tooltip: { trigger: "axis", formatter: (items: Array<{ axisValue: string; seriesName: string; value: number }>) => `${items[0]?.axisValue ?? ""}<br/>${items.map((item) => `${item.seriesName}: ${item.seriesName === "Omzet" ? fmtIdr(item.value) : `${fmtNum(item.value)} PCS`}`).join("<br/>")}` },
    legend: { data: ["Omzet", "Penjualan (PCS)"], textStyle: { color: chartText } },
    grid: { left: 64, right: 46, top: 38, bottom: 26 },
    xAxis: { type: "category" as const, data: data.dailyTrend.map((point) => new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", timeZone: "Asia/Jakarta" }).format(new Date(`${point.day}T12:00:00+07:00`))), axisLabel: { color: chartText }, axisLine: { lineStyle: { color: gridLine } } },
    yAxis: [{ type: "value" as const, axisLabel: { color: chartText, formatter: (value: number) => value >= 1_000_000 ? `Rp ${(value / 1_000_000).toFixed(0)} jt` : `Rp ${value}` }, splitLine: { lineStyle: { color: gridLine } } }, { type: "value" as const, axisLabel: { color: chartText }, splitLine: { show: false } }],
    series: [
      { name: "Omzet", type: "bar", data: data.dailyTrend.map((point) => point.salesIdr), itemStyle: { borderRadius: [5, 5, 0, 0] } },
      { name: "Penjualan (PCS)", type: "line", yAxisIndex: 1, smooth: true, data: data.dailyTrend.map((point) => point.salesPCS), symbolSize: 7 },
    ],
  };

  if (retail) return <div className="space-y-4">
    <DashboardIntro eyebrow="Sales Retail · Cabang" title="Penjualan langsung Retail" subtitle="Ringkasan hanya memakai transaksi akun ini dengan harga katalog cabang." />
    <KpiStrip>
      <KpiCard title="Penjualan hari ini" value={fmtIdr(data.todaySubtotalIdr)} sub={`${fmtNum(data.todayTransactionCount)} transaksi`} accent="gold" icon={<CircleDollarSign size={21} />} to="/sales" />
      <KpiCard title="Total transaksi" value={fmtNum(data.transactionCount)} sub="Transaksi final akun ini" icon={<ReceiptText size={21} />} to="/sales" />
      <KpiCard title="Omzet katalog" value={fmtIdr(data.subtotalIdr)} sub="Harga resmi NKA" accent="orange" icon={<CircleDollarSign size={21} />} to="/reports" />
      <KpiCard title="Manifest" value="Buka" sub="Barang diambil dan rekonsiliasi" icon={<ClipboardList size={21} />} to="/manifests" />
    </KpiStrip>
    <Panel title="Aksi Retail" className="border-l-4 border-l-amber-400">
      <div className="grid gap-2 sm:grid-cols-2"><ActionLink to="/sales" title="Buat penjualan" detail="PCS, karton, atau kombinasi dari katalog" icon={<ReceiptText size={19} />} /><ActionLink to="/manifests" title="Manifest" detail="Pantau barang dibawa, terjual, dan kembali" icon={<ClipboardList size={19} />} tone="gold" /><ActionLink to="/products" title="Katalog produk" detail="Lihat SKU, foto, dan harga resmi" icon={<PackageCheck size={19} />} tone="orange" /><ActionLink to="/remittances" title="Setoran" detail="Kirim dan tinjau setoran akun ini" icon={<CircleDollarSign size={19} />} /></div>
    </Panel>
    <Panel title="Performa penjualan · 7 hari terakhir" className="min-w-0 border-l-4 border-l-emerald-600">{data.dailyTrend.some((point) => point.salesIdr || point.salesPCS) ? <ReactECharts option={trendOption} style={{ height: 250 }} notMerge /> : <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500 dark:bg-slate-900">Belum ada transaksi final dalam tujuh hari terakhir.</p>}</Panel>
  </div>;

  return (
    <div className="space-y-4">
      <DashboardIntro eyebrow="Sales Toko · Cabang" title="Aktivitas penjualan dan kunjungan" subtitle={`${new Date().toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta" })} · Angka hanya dari transaksi dan kunjungan yang tercatat.`}>
        <Link to="/customers/map" className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white shadow hover:bg-emerald-800"><MapPinned size={17} /> Buka peta</Link>
      </DashboardIntro>
      <KpiStrip>
        <KpiCard title="Penjualan hari ini" value={fmtIdr(data.todaySubtotalIdr)} sub={`${fmtNum(data.todayTransactionCount)} transaksi`} accent="gold" icon={<CircleDollarSign size={21} />} to="/sales" />
        <KpiCard title="Kunjungan hari ini" value={fmtNum(data.visitsToday)} sub="Check-in tercatat" icon={<MapPinned size={21} />} to="/customers/map" />
        <KpiCard title="Order mitra aktif" value={fmtNum(data.pendingPartnerOrders)} accent="orange" icon={<Store size={21} />} to="/orders" />
        <KpiCard title="Total omzet saya" value={fmtIdr(data.subtotalIdr)} sub={`${fmtNum(data.transactionCount)} transaksi`} icon={<CircleDollarSign size={21} />} to="/sales" />
      </KpiStrip>
      <div className="grid gap-4 xl:grid-cols-[1.45fr_1fr]">
        <div className="space-y-4">
          <SalesRoutePreview />
          <Panel title="Kunjungan terakhir" className="border-l-4 border-l-emerald-600">
            {visits.isLoading ? <p className="text-sm text-slate-500">Memuat riwayat kunjungan…</p> : visits.isError ? <p role="alert" className="text-sm text-red-700">Riwayat kunjungan gagal dimuat.</p> : visits.data?.length ? <div className="divide-y divide-emerald-100 dark:divide-emerald-900">{visits.data.slice(0, 4).map((visit) => <Link key={visit.id} to="/customers/map" className="flex items-center gap-3 py-3 first:pt-0 last:pb-0 hover:text-emerald-800 dark:hover:text-emerald-200"><span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${visit.checkOutAt ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-200" : "bg-amber-100 text-amber-800 dark:bg-amber-400/15 dark:text-amber-200"}`}><MapPinned size={17} /></span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold">{visit.customerName}</span><span className="block text-xs text-slate-500">{visit.checkInAt ? new Date(visit.checkInAt).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" }) : "Waktu tidak tersedia"}{visit.gpsWarningReason ? ` · ${visit.gpsWarningReason}` : ""}</span></span><span className="shrink-0 rounded-full bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">{visit.checkOutAt ? "Selesai" : "Berjalan"}</span></Link>)}</div> : <div className="rounded-xl bg-emerald-50/80 p-4 text-sm text-emerald-950 dark:bg-emerald-950/30 dark:text-emerald-100"><p>Belum ada kunjungan yang tercatat.</p><Link to="/customers/map" className="mt-2 inline-flex font-semibold text-emerald-800 underline dark:text-emerald-200">Mulai dari peta pelanggan →</Link></div>}
          </Panel>
        </div>
        <Panel title="Aksi lapangan" className="self-start border-l-4 border-l-amber-400">
          <div className="mb-3 grid grid-cols-2 gap-2">
            <div className="rounded-xl bg-emerald-50 p-3 dark:bg-emerald-950/40"><p className="text-xs text-slate-500">Kunjungan tercatat hari ini</p><p className="mt-1 text-xl font-extrabold text-emerald-900 dark:text-emerald-100">{fmtNum(data.visitsToday)}</p></div>
            <div className="rounded-xl bg-amber-50 p-3 dark:bg-amber-950/30"><p className="text-xs text-slate-500">Order mitra ditangani</p><p className="mt-1 text-xl font-extrabold text-amber-900 dark:text-amber-100">{fmtNum(data.pendingPartnerOrders)}</p></div>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <ActionLink to="/sales" title="Buat penjualan" detail="Catat transaksi pelanggan" icon={<ReceiptText size={19} />} />
            <ActionLink to="/customers/register" title="Registrasi warung" detail="Foto dan titik GPS" icon={<Store size={19} />} tone="gold" />
            <ActionLink to="/customers" title="Pelanggan" detail="Cari dan kelola pelanggan" icon={<Users size={19} />} />
            <ActionLink to="/orders" title="Order mitra" detail="Lihat order yang ditugaskan" icon={<PackageCheck size={19} />} tone="orange" />
            <ActionLink to="/reports" title="Laporan Sales" detail="Periksa rekap penjualan" icon={<ClipboardList size={19} />} tone="gold" />
          </div>
        </Panel>
      </div>
      <Panel title="Performa penjualan · 7 hari terakhir" className="min-w-0 border-l-4 border-l-emerald-600">
        {data.dailyTrend.some((point) => point.salesIdr || point.salesPCS) ? <ReactECharts option={trendOption} style={{ height: 250 }} notMerge /> : <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500 dark:bg-slate-900">Belum ada transaksi final dalam tujuh hari terakhir.</p>}
      </Panel>
    </div>
  );
}
