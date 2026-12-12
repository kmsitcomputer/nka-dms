import { useQuery } from "@tanstack/react-query";
import ReactECharts from "echarts-for-react";
import { BadgeCheck, Banknote, ClipboardCheck, ReceiptText } from "lucide-react";
import { Link } from "react-router-dom";

import { apiFetch } from "../../lib/api";
import { useThemeStore } from "../../stores/theme";
import { ActionLink, DashboardIntro, DashboardLoadState, KpiCard, KpiStrip, Panel, fmtNum } from "./DashboardPrimitives";

type AdminDash = {
  pendingSales: number;
  pendingVerifications: number;
  pendingBiop: number;
  pendingSalesRemittances: number;
  todayFinalizedTransactions: number;
};

export function AdminDashboard() {
  const theme = useThemeStore((state) => state.theme);
  const chartText = theme === "dark" ? "#cbd5e1" : "#475569";
  const gridLine = theme === "dark" ? "#334155" : "#e2e8f0";
  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ["dashboard", "admin"],
    queryFn: () => apiFetch<AdminDash>("/api/v1/dashboard/admin"),
  });
  if (isLoading) return <DashboardLoadState loading title="Memuat Financial Operations" description="Mengambil antrean verifikasi, BIOP, setoran, dan transaksi cabang." />;
  if (isError || !data) return <DashboardLoadState loading={false} title="Dashboard Admin belum dapat dimuat" description="Coba ambil ulang ringkasan operasi keuangan cabang." onRetry={refetch} retrying={isFetching} />;

  const chart = {
    color: ["#07834d"],
    tooltip: { trigger: "axis" as const, axisPointer: { type: "shadow" as const } },
    grid: { left: 48, right: 20, top: 18, bottom: 44, containLabel: true },
    xAxis: { type: "category" as const, data: ["Verifikasi", "BIOP", "Setoran", "Final hari ini"], axisTick: { alignWithLabel: true }, axisLabel: { color: chartText, interval: 0, rotate: 18, fontSize: 10 }, axisLine: { lineStyle: { color: gridLine } } },
    yAxis: { type: "value" as const, minInterval: 1, axisLabel: { color: chartText }, splitLine: { lineStyle: { color: gridLine } } },
    series: [{
      type: "bar",
      data: [data.pendingVerifications, data.pendingBiop, data.pendingSalesRemittances, data.todayFinalizedTransactions],
      itemStyle: { color: "#047857", borderRadius: [6, 6, 0, 0] },
      barMaxWidth: 42,
      label: { show: true, position: "top" as const, color: chartText, fontWeight: 700 },
    }],
  };
  const hasQueueActivity = [data.pendingVerifications, data.pendingBiop, data.pendingSalesRemittances, data.todayFinalizedTransactions].some((value) => value > 0);

  return (
    <div className="space-y-4">
      <DashboardIntro eyebrow="Admin & Finance · Operasional Cabang" title="Verifikasi transaksi dan rekonsiliasi" subtitle="Pantau antrean dari data DEV dan buka pekerjaan sesuai kewenangan." />
      <KpiStrip>
        <KpiCard title="Verifikasi pending" value={fmtNum(data.pendingVerifications)} accent={data.pendingVerifications > 0 ? "orange" : "emerald"} icon={<ClipboardCheck size={21} />} to="/verifications" />
        <KpiCard title="BIOP menunggu" value={fmtNum(data.pendingBiop)} icon={<Banknote size={21} />} to="/biop" />
        <KpiCard title="Setoran Sales" value={fmtNum(data.pendingSalesRemittances)} accent="gold" icon={<ReceiptText size={21} />} to="/remittances" />
        <KpiCard title="Final hari ini" value={fmtNum(data.todayFinalizedTransactions)} icon={<BadgeCheck size={21} />} to="/sales" />
        <KpiCard title="Penjualan draft/menunggu" value={fmtNum(data.pendingSales)} icon={<ReceiptText size={21} />} to="/sales" />
      </KpiStrip>
      <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <Panel title="Antrean operasi keuangan" className="min-w-0 border-l-4 border-l-amber-400">
          {hasQueueActivity ? (
            <>
              <div className="min-w-0 w-full overflow-hidden"><ReactECharts option={chart} style={{ height: 250, width: "100%" }} notMerge /></div>
              <p className="text-xs text-slate-500">Jumlah item per alur. Pilih pintasan untuk membuka daftar sumber.</p>
            </>
          ) : (
            <div className="flex min-h-[250px] flex-col items-center justify-center rounded-xl border border-dashed border-emerald-200 bg-gradient-to-br from-emerald-50 via-white to-amber-50 px-5 py-6 text-center dark:border-slate-700 dark:from-emerald-950/40 dark:via-slate-900 dark:to-amber-950/20">
              <span className="grid h-12 w-12 place-items-center rounded-2xl bg-emerald-700 text-white shadow-sm"><ClipboardCheck size={23} /></span>
              <h4 className="mt-3 text-base font-bold text-emerald-950 dark:text-emerald-100">Belum ada antrean hari ini</h4>
              <p className="mt-1 max-w-sm text-sm text-slate-600 dark:text-slate-300">Verifikasi, BIOP, setoran, dan transaksi final belum tercatat pada ringkasan hari ini.</p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <Link to="/verifications" className="rounded-lg border border-emerald-200 bg-white/80 px-3 py-2 text-xs font-semibold text-emerald-800 transition hover:border-emerald-400 hover:bg-emerald-50 dark:border-slate-700 dark:bg-slate-900 dark:text-emerald-200">Buka verifikasi</Link>
                <Link to="/biop" className="rounded-lg border border-amber-200 bg-white/80 px-3 py-2 text-xs font-semibold text-amber-800 transition hover:border-amber-400 hover:bg-amber-50 dark:border-slate-700 dark:bg-slate-900 dark:text-amber-200">Buka BIOP</Link>
                <Link to="/remittances" className="rounded-lg border border-orange-200 bg-white/80 px-3 py-2 text-xs font-semibold text-orange-800 transition hover:border-orange-400 hover:bg-orange-50 dark:border-slate-700 dark:bg-slate-900 dark:text-orange-200">Buka setoran</Link>
              </div>
            </div>
          )}
        </Panel>
        <Panel title="Pekerjaan yang dapat dibuka" className="min-w-0 border-l-4 border-l-emerald-600">
          <div className="grid gap-2 sm:grid-cols-2">
            <ActionLink to="/verifications" title="Verifikasi penjualan" detail={`${fmtNum(data.pendingVerifications)} menunggu pemeriksaan`} icon={<BadgeCheck size={19} />} tone={data.pendingVerifications ? "orange" : "emerald"} />
            <ActionLink to="/biop" title="BIOP" detail={`${fmtNum(data.pendingBiop)} pengajuan menunggu`} icon={<ClipboardCheck size={19} />} tone="gold" />
            <ActionLink to="/remittances" title="Setoran & rekonsiliasi" detail={`${fmtNum(data.pendingSalesRemittances)} setoran menunggu`} icon={<Banknote size={19} />} />
            <ActionLink to="/sales" title="Riwayat transaksi" detail={`${fmtNum(data.todayFinalizedTransactions)} final hari ini`} icon={<ReceiptText size={19} />} tone="gold" />
          </div>
        </Panel>
      </div>
    </div>
  );
}
