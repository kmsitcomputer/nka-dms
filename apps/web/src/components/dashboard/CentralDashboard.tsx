import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import ReactECharts from "echarts-for-react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Boxes, CircleDollarSign, RefreshCw, ShoppingCart, Store, Users } from "lucide-react";
import { LngLatBounds, Map, Marker, NavigationControl, Popup, setWorkerUrl } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";

import { apiFetch } from "../../lib/api";
import { MAP_STYLE_DARK, MAP_STYLE_LIGHT } from "../../lib/mapStyles";
import { useThemeStore } from "../../stores/theme";
import { DashboardLoadState, KpiCard, KpiStrip, Panel, fmtIdr, fmtNum } from "./DashboardPrimitives";

type Branch = { code: string; name: string; salesIdr: number };
type MonthlyPoint = { period: string; salesIdr: number; salesPCS: number };
type CategoryPoint = { name: string; salesIdr: number };
type BranchLocation = Branch & { latitude: number; longitude: number };
type Activity = { action: string; entityType: string; at: string };
type BranchOption = { code: string; name: string };

type CentralDash = {
  branches: number;
  activeProducts: number;
  customers: number;
  transactionCount: number;
  salesIdr: number;
  salesPCS: number;
  activeSales: number;
  stockedProducts: number;
  stockPCS: number;
  feeMonthIdr: number;
  pendingBiop: number;
  pendingSalesRemittances: number;
  branchShare: Branch[];
  branchLocations: BranchLocation[];
  monthlyTrend: MonthlyPoint[];
  categorySales: CategoryPoint[];
  recentActivity: Activity[];
  selectedPeriod: string;
  selectedBranchCode: string;
  branchOptions: BranchOption[];
};

export function CentralDashboard() {
  const theme = useThemeStore((state) => state.theme);
  const [period, setPeriod] = useState(jakartaMonth);
  const [branchCode, setBranchCode] = useState("");
  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ["dashboard", "central-full", period, branchCode],
    queryFn: () => {
      const params = new URLSearchParams({ period });
      if (branchCode) params.set("branchCode", branchCode);
      return apiFetch<CentralDash>(`/api/v1/dashboard/central?${params.toString()}`);
    },
  });

  const branchShare = data?.branchShare ?? [];
  const totalBranchSales = branchShare.reduce((sum, branch) => sum + branch.salesIdr, 0);
  const monthly = data?.monthlyTrend ?? [];
  const categories = data?.categorySales ?? [];
  const chartText = theme === "dark" ? "#e2e8f0" : "#334155";
  const monthlyOption = useMemo(() => ({
    color: ["#07834d", "#f28c1b"],
    tooltip: { trigger: "axis", formatter: (items: Array<{ seriesName: string; value: number; axisValue: string }>) => {
      const month = items[0]?.axisValue ?? "";
      return [`<strong>${monthLabel(month)}</strong>`, ...items.map((item) => `${item.seriesName}: ${item.seriesName.includes("Omzet") ? fmtIdr(item.value) : `${fmtNum(item.value)} PCS`}`)].join("<br/>");
    } },
    legend: { textStyle: { color: chartText } },
    grid: { left: 54, right: 52, top: 36, bottom: 32 },
    xAxis: { type: "category", data: monthly.map((point) => point.period), axisLabel: { color: chartText, formatter: monthLabel } },
    yAxis: [
      { type: "value", name: "Omzet", axisLabel: { color: chartText, formatter: (value: number) => compactIdr(value) }, splitLine: { lineStyle: { color: theme === "dark" ? "#334155" : "#e2e8f0" } } },
      { type: "value", name: "PCS", axisLabel: { color: chartText }, splitLine: { show: false } },
    ],
    series: [
      { name: "Omzet", type: "bar", data: monthly.map((point) => point.salesIdr), itemStyle: { borderRadius: [5, 5, 0, 0] } },
      { name: "Penjualan (PCS)", type: "line", yAxisIndex: 1, smooth: true, data: monthly.map((point) => point.salesPCS), symbolSize: 7 },
    ],
  }), [monthly, chartText, theme]);
  const donutOption = useMemo(() => ({
    color: ["#07834d", "#f28c1b", "#e2b627", "#22a879", "#729b45", "#6ca8bd", "#bd8756", "#8b91a8"],
    tooltip: { trigger: "item", formatter: (item: { name: string; value: number; percent: number }) => `${escapeHtml(item.name)}<br/>${fmtIdr(item.value)} (${item.percent}%)` },
    series: [{ type: "pie", radius: ["48%", "73%"], center: ["48%", "48%"], label: { color: chartText, formatter: "{b}\n{d}%" }, labelLine: { length: 12, length2: 8 }, data: branchShare.filter((branch) => branch.salesIdr > 0).map((branch) => ({ name: branch.name, value: branch.salesIdr })) }],
  }), [branchShare, chartText]);
  const categoryOption = useMemo(() => ({
    color: ["#07834d"],
    tooltip: { trigger: "axis", axisPointer: { type: "shadow" }, formatter: (items: Array<{ name: string; value: number }>) => `${escapeHtml(items[0]?.name ?? "")}<br/>Omzet: ${fmtIdr(items[0]?.value ?? 0)}` },
    grid: { left: 112, right: 18, top: 8, bottom: 18 },
    xAxis: { type: "value", axisLabel: { color: chartText, formatter: (value: number) => compactIdr(value) }, splitLine: { lineStyle: { color: theme === "dark" ? "#334155" : "#e2e8f0" } } },
    yAxis: { type: "category", data: [...categories].reverse().map((item) => item.name), axisLabel: { color: chartText, width: 100, overflow: "truncate" } },
    series: [{ type: "bar", data: [...categories].reverse().map((item) => item.salesIdr), barMaxWidth: 20, itemStyle: { borderRadius: [0, 6, 6, 0] } }],
  }), [categories, chartText, theme]);

  const maximumBranchSales = Math.max(...branchShare.map((branch) => branch.salesIdr), 0);
  const today = new Intl.DateTimeFormat("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta" }).format(new Date());

  if (isLoading) return <DashboardLoadState loading title="Memuat Executive Command Center" description="Mengambil ringkasan cabang dan aktivitas terbaru." />;
  if (isError || !data) return <DashboardLoadState loading={false} title="Dashboard Pusat belum dapat dimuat" description="Periksa koneksi lalu coba ambil ulang ringkasan Pusat." onRetry={refetch} retrying={isFetching} />;

  return (
    <div className="space-y-4 pb-4">
      <section className="nka-glass flex flex-wrap items-center justify-between gap-3 p-4 md:px-5">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-700 dark:text-emerald-300">Executive Command Center</p>
          <h2 className="mt-1 text-xl font-extrabold text-emerald-950 dark:text-white md:text-2xl">Selamat datang, Pusat NKA</h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Monitoring distribusi nasional · {today}</p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="grid gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">Periode
            <input aria-label="Periode dashboard Pusat" type="month" value={period} onChange={(event) => setPeriod(event.target.value)} className="h-10 rounded-xl border border-emerald-200 bg-white/90 px-3 text-sm text-slate-800 shadow-sm dark:border-slate-600 dark:bg-slate-900 dark:text-white" />
          </label>
          <label className="grid gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">Cabang
            <select aria-label="Filter cabang dashboard Pusat" value={branchCode} onChange={(event) => setBranchCode(event.target.value)} className="h-10 min-w-44 rounded-xl border border-emerald-200 bg-white/90 px-3 text-sm text-slate-800 shadow-sm dark:border-slate-600 dark:bg-slate-900 dark:text-white">
              <option value="">Seluruh cabang</option>
              {(data?.branchOptions ?? []).map((branch) => <option key={branch.code} value={branch.code}>{branch.name}</option>)}
            </select>
          </label>
          <button type="button" onClick={() => void refetch()} disabled={isFetching} className="inline-flex h-10 items-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white shadow hover:bg-emerald-800 disabled:opacity-60">
            <RefreshCw size={16} className={isFetching ? "animate-spin" : ""} /> Perbarui data
          </button>
        </div>
      </section>

      <KpiStrip>
        <KpiCard title="Omzet distribusi" value={fmtIdr(data.salesIdr)} sub="Transaksi final" accent="gold" icon={<CircleDollarSign size={21} />} to="/sales" />
        <KpiCard title="Total penjualan" value={`${fmtNum(data.salesPCS)} PCS`} sub={`${fmtNum(data.transactionCount)} transaksi final`} accent="orange" icon={<ShoppingCart size={21} />} to="/sales" />
        <KpiCard title="Cabang aktif" value={`${fmtNum(data.branches)} cabang`} icon={<Store size={21} />} to="/branches" />
        <KpiCard title="Sales aktif" value={`${fmtNum(data.activeSales)} sales`} accent="gold" icon={<Users size={21} />} to="/reports" />
        <KpiCard title="Fee final bulan ini" value={fmtIdr(data.feeMonthIdr)} sub="Akumulasi fee yang difinalkan" accent="orange" icon={<CircleDollarSign size={21} />} to="/fees" />
      </KpiStrip>

      <div className="grid gap-4 xl:grid-cols-[1.55fr_1fr_1fr]">
        <Panel title="Tren omzet & penjualan 12 bulan" className="min-w-0">
          {monthly.some((point) => point.salesIdr || point.salesPCS) ? <ReactECharts option={monthlyOption} style={{ height: 286 }} notMerge /> : <Empty>No data transaksi final dalam 12 bulan terakhir.</Empty>}
        </Panel>
        <Panel title="Distribusi omzet per cabang" className="min-w-0">
          {totalBranchSales > 0 ? <ReactECharts option={donutOption} style={{ height: 286 }} notMerge /> : <Empty>Belum ada omzet cabang dari transaksi final.</Empty>}
        </Panel>
        <Panel title="Ringkasan operasi">
          <div className="space-y-2.5">
            <SummaryLink icon={<Store size={18} />} title="Pelanggan terdaftar" value={fmtNum(data.customers)} to="/customers" />
            <SummaryLink icon={<Boxes size={18} />} title="Produk dengan stok" value={`${fmtNum(data.stockedProducts)} SKU · ${fmtNum(data.stockPCS)} PCS`} to="/inventory" />
            <SummaryLink icon={<Users size={18} />} title="Produk aktif" value={fmtNum(data.activeProducts)} to="/products" />
            <SummaryLink icon={<ArrowUpRight size={18} />} title="Transaksi final" value={fmtNum(data.transactionCount)} to="/sales" />
          </div>
        </Panel>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.25fr_1fr_1fr]">
        <Panel title="Peta distribusi cabang" className="min-w-0">
          <BranchMap branches={data.branchLocations ?? []} dark={theme === "dark"} />
        </Panel>
        <Panel title="Top cabang berdasarkan omzet" className="min-w-0">
          {branchShare.length === 0 ? <Empty>Belum ada data omzet cabang.</Empty> : <div className="space-y-3">
            {branchShare.map((branch, index) => {
              const contribution = totalBranchSales ? branch.salesIdr / totalBranchSales * 100 : 0;
              const width = maximumBranchSales ? branch.salesIdr / maximumBranchSales * 100 : 0;
              return <div key={branch.code}>
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate font-semibold text-slate-800 dark:text-slate-100"><span className="mr-2 text-amber-600">{index + 1}.</span>{branch.name}</span>
                  <span className="shrink-0 text-right tabular-nums text-slate-600 dark:text-slate-300">{fmtIdr(branch.salesIdr)} <span className="text-xs">{contribution.toFixed(1)}%</span></span>
                </div>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700"><div className="h-full rounded-full bg-emerald-600" style={{ width: `${width}%` }} /></div>
              </div>;
            })}
            <Link to="/branches" className="inline-block pt-1 text-sm font-semibold text-emerald-700 hover:underline dark:text-emerald-300">Lihat semua cabang →</Link>
          </div>}
        </Panel>
        <Panel title="Aktivitas terkini">
          <ActivityList items={data.recentActivity ?? []} />
        </Panel>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_1.4fr_1fr]">
        <Panel title="Persediaan saat ini">
          <div className="grid grid-cols-2 gap-3">
            <MetricTile label="SKU tersedia" value={fmtNum(data.stockedProducts)} />
            <MetricTile label="Total stok" value={`${fmtNum(data.stockPCS)} PCS`} />
          </div>
          <Link to="/inventory" className="mt-3 inline-block text-sm font-semibold text-emerald-700 hover:underline dark:text-emerald-300">Buka persediaan →</Link>
        </Panel>
        <Panel title="Omzet final per kategori produk" className="min-w-0">
          {categories.length ? <ReactECharts option={categoryOption} style={{ height: 190 }} notMerge /> : <Empty>Belum ada penjualan final berkategori.</Empty>}
        </Panel>
        <Panel title="Notifikasi & alert operasional">
          <div className="space-y-2 text-sm">
            <AlertRow label="BIOP menunggu" count={data.pendingBiop} to="/biop" />
            <AlertRow label="Setoran sales menunggu" count={data.pendingSalesRemittances} to="/remittances" />
            {data.pendingBiop === 0 && data.pendingSalesRemittances === 0 ? <p className="rounded-lg bg-emerald-50 p-3 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">Tidak ada alert pada kategori ini.</p> : null}
            <Link to="/notifications" className="inline-block pt-1 font-semibold text-emerald-700 hover:underline dark:text-emerald-300">Buka notifikasi →</Link>
          </div>
        </Panel>
      </div>
    </div>
  );
}

function BranchMap({ branches, dark }: { branches: BranchLocation[]; dark: boolean }) {
  const container = useRef<HTMLDivElement>(null);
  const valid = useMemo(() => branches.filter((branch) => Number.isFinite(branch.latitude) && Number.isFinite(branch.longitude)), [branches]);
  useEffect(() => {
    if (!container.current) return;
    setWorkerUrl(workerUrl);
    const center: [number, number] = valid.length ? [valid.reduce((sum, branch) => sum + branch.longitude, 0) / valid.length, valid.reduce((sum, branch) => sum + branch.latitude, 0) / valid.length] : [107.6098, -6.9147];
    const map = new Map({ container: container.current, style: dark ? MAP_STYLE_DARK : MAP_STYLE_LIGHT, center, zoom: valid.length > 1 ? 5 : valid.length === 1 ? 8 : 10, attributionControl: { compact: true } });
    map.addControl(new NavigationControl({ showCompass: false }), "top-right");
    const markers = valid.map((branch) => {
      const content = document.createElement("div");
      content.className = "rounded-lg bg-emerald-700 px-2 py-1 text-xs font-bold text-white shadow-lg";
      content.textContent = branch.code;
      const popup = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent = branch.name;
      const amount = document.createElement("div");
      amount.textContent = fmtIdr(branch.salesIdr);
      popup.append(title, amount);
      return new Marker({ element: content }).setLngLat([branch.longitude, branch.latitude]).setPopup(new Popup({ offset: 18 }).setDOMContent(popup)).addTo(map);
    });
    if (valid.length > 1) {
      const bounds = valid.reduce((box, branch) => box.extend([branch.longitude, branch.latitude]), new LngLatBounds([valid[0].longitude, valid[0].latitude], [valid[0].longitude, valid[0].latitude]));
      map.fitBounds(bounds, { padding: 48, maxZoom: 9 });
    }
    return () => { markers.forEach((marker) => marker.remove()); map.remove(); };
  }, [valid, dark]);

  return <div className="relative h-[286px] overflow-hidden rounded-xl border border-emerald-100 dark:border-slate-700" aria-label="Peta lokasi cabang"><div ref={container} className="absolute inset-0" />{valid.length === 0 ? <div className="pointer-events-none absolute left-3 top-3 rounded-xl border border-white/60 bg-white/95 px-3 py-2 shadow dark:border-slate-700 dark:bg-slate-950/90"><strong className="block text-xs text-emerald-900 dark:text-emerald-100">Area Bandung</strong><span className="text-[10px] text-slate-600 dark:text-slate-300">Titik cabang belum tersedia</span></div> : null}</div>;
}

function ActivityList({ items }: { items: Activity[] }) {
  if (!items.length) return <Empty>Belum ada aktivitas tercatat.</Empty>;
  return <ul className="max-h-[286px] space-y-3 overflow-auto pr-1">
    {items.map((item, index) => <li key={`${item.at}-${index}`} className="flex gap-3 border-b border-slate-100 pb-3 last:border-0 dark:border-slate-700">
      <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-amber-500" />
      <div className="min-w-0">
        <p className="text-sm font-medium text-slate-800 dark:text-slate-100">{humanAudit(item.action, item.entityType)}</p>
        <time className="text-xs text-slate-500 dark:text-slate-400" dateTime={item.at}>{new Date(item.at).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })}</time>
      </div>
    </li>)}
  </ul>;
}

function SummaryLink({ icon, title, value, to }: { icon: ReactNode; title: string; value: string; to: string }) {
  return <Link to={to} className="flex items-center gap-3 rounded-xl border border-emerald-100 bg-white/70 p-3 transition hover:border-emerald-400 hover:bg-emerald-50 dark:border-slate-700 dark:bg-slate-900/50 dark:hover:bg-emerald-950/30">
    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-emerald-700 text-white">{icon}</span>
    <span className="min-w-0 flex-1"><span className="block text-xs text-slate-500 dark:text-slate-400">{title}</span><span className="block truncate text-sm font-bold text-slate-900 dark:text-white">{value}</span></span>
    <ArrowUpRight className="shrink-0 text-emerald-700 dark:text-emerald-300" size={16} />
  </Link>;
}

function MetricTile({ label, value }: { label: string; value: string }) {
  return <div className="rounded-xl border border-emerald-100 bg-emerald-50/70 p-3 dark:border-slate-700 dark:bg-slate-800"><p className="text-xs text-slate-500 dark:text-slate-400">{label}</p><p className="mt-1 text-lg font-extrabold text-emerald-800 dark:text-emerald-200">{value}</p></div>;
}

function AlertRow({ label, count, to }: { label: string; count: number; to: string }) {
  return <Link to={to} className="flex items-center justify-between gap-3 rounded-lg border border-slate-100 px-3 py-2.5 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"><span>{label}</span><span className={`rounded-full px-2 py-0.5 text-xs font-bold ${count ? "bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-200" : "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200"}`}>{fmtNum(count)}</span></Link>;
}

function Empty({ children }: { children: ReactNode }) {
  return <div className="grid min-h-[150px] place-items-center rounded-xl border border-dashed border-slate-300 px-5 py-8 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">{children}</div>;
}

function compactIdr(value: number) {
  return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", notation: "compact", maximumFractionDigits: 1 }).format(value);
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character] ?? character);
}

function monthLabel(period: string) {
  const [year, month] = period.split("-").map(Number);
  if (!year || !month) return period;
  return new Intl.DateTimeFormat("id-ID", { month: "short", year: "2-digit", timeZone: "UTC" }).format(new Date(Date.UTC(year, month - 1, 1)));
}

function jakartaMonth() {
  const parts = new Intl.DateTimeFormat("en-US", { year: "numeric", month: "2-digit", timeZone: "Asia/Jakarta" }).formatToParts(new Date());
  const year = parts.find((part) => part.type === "year")?.value ?? "2026";
  const month = parts.find((part) => part.type === "month")?.value ?? "01";
  return `${year}-${month}`;
}

function humanAudit(action: string, entityType: string) {
  const labels: Record<string, string> = {
    "customer.create": "Pelanggan baru",
    "sales.create": "Penjualan",
    "auth.login": "Login",
    "auth.logout": "Logout",
    "biop.create": "BIOP",
    "remittance.create": "Setoran",
  };
  const entities: Record<string, string> = { customer: "pelanggan", sale: "penjualan", user: "pengguna", branch: "cabang" };
  return `${labels[action] ?? action.replace(/\./g, " · ")} (${entities[entityType] ?? entityType})`;
}
