import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CalendarClock, CheckCircle2, ClipboardCheck, RefreshCw } from "lucide-react";
import { apiFetch } from "../lib/api";

type ClosingPreview = {
  closingDate: string;
  draft: number;
  pendingVerification: number;
  verified: number;
  finalized: number;
  closingFinalized: boolean;
  issues: string[];
  ready: boolean;
};

const todayJakarta = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
const countCard = "rounded-2xl border border-emerald-900/10 bg-white p-4 shadow-sm dark:border-emerald-800 dark:bg-slate-900";

export function DailyClosingPage({ roleCode }: { roleCode: string }) {
  const [closingDate, setClosingDate] = useState(todayJakarta());
  const [preview, setPreview] = useState<ClosingPreview | null>(null);
  const [loading, setLoading] = useState(false);
  const [finalizing, setFinalizing] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const loadPreview = useCallback(async (date: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    setLoading(true); setError(""); setMessage("");
    try {
      const result = await apiFetch<ClosingPreview>("/api/v1/daily-closings/preview", {
        method: "POST", body: JSON.stringify({ closingDate: date }),
      });
      setPreview(result);
    } catch (cause) {
      setPreview(null);
      setError(cause instanceof Error ? cause.message : "Ringkasan closing tidak dapat dimuat.");
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { void loadPreview(closingDate); }, [closingDate, loadPreview]);

  async function finalize() {
    if (!preview?.ready || preview.closingDate !== closingDate || preview.closingFinalized) return;
    const confirmed = window.confirm(`Finalisasi closing tanggal ${closingDate}? Transaksi terverifikasi pada hari ini akan ditetapkan final dan tidak dapat diedit biasa.`);
    if (!confirmed) return;
    setFinalizing(true); setError(""); setMessage("");
    try {
      await apiFetch<{ status: "finalized" }>("/api/v1/daily-closings/finalize", {
        method: "POST", body: JSON.stringify({ closingDate }),
      });
      setMessage(`Closing ${closingDate} berhasil difinalisasi.`);
      await loadPreview(closingDate);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Closing gagal difinalisasi.");
      await loadPreview(closingDate);
    } finally { setFinalizing(false); }
  }

  return <div className="space-y-5 pb-6">
    <header className="nka-glass rounded-2xl border-t-4 border-amber-400 p-6">
      <p className="text-xs font-bold uppercase tracking-[.16em] text-emerald-700 dark:text-emerald-300">Penjualan · {roleCode === "BRANCH_OWNER" ? "Owner Cabang" : "Admin Cabang"}</p>
      <h2 className="mt-1 flex items-center gap-2 text-2xl font-extrabold text-emerald-950 dark:text-white"><CalendarClock size={25}/> Closing harian</h2>
      <p className="mt-1 max-w-3xl text-sm text-slate-600 dark:text-slate-300">Tinjau status transaksi untuk tanggal bisnis Asia/Jakarta. Draft atau transaksi yang belum diverifikasi harus ditangani sebelum closing.</p>
    </header>

    <section className="rounded-2xl border border-emerald-900/10 bg-white p-5 shadow-sm dark:border-emerald-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid min-w-56 gap-1.5 text-sm font-semibold text-slate-800 dark:text-slate-100">Tanggal closing<input aria-label="Tanggal closing" type="date" value={closingDate} max={todayJakarta()} onChange={(event) => { setPreview(null); setClosingDate(event.target.value); }} className="rounded-xl border border-emerald-900/20 bg-white px-3 py-2.5 dark:border-emerald-700 dark:bg-slate-950"/></label>
        <button type="button" onClick={() => void loadPreview(closingDate)} disabled={loading || !closingDate} className="inline-flex items-center gap-2 rounded-xl border border-emerald-800/20 px-4 py-2.5 text-sm font-bold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50 dark:text-emerald-200 dark:hover:bg-emerald-950/40"><RefreshCw size={16} className={loading ? "animate-spin" : ""}/> {loading ? "Memuat…" : "Perbarui ringkasan"}</button>
      </div>
    </section>

    {error ? <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"><AlertTriangle size={18} className="mt-0.5 shrink-0"/><span>{error}</span></div> : null}
    {message ? <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-100">{message}</p> : null}

    {preview ? <>
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Count label="Draft" value={preview.draft} tone="amber"/>
        <Count label="Menunggu verifikasi" value={preview.pendingVerification} tone="red"/>
        <Count label="Terverifikasi" value={preview.verified} tone="emerald"/>
        <Count label="Final" value={preview.finalized} tone="slate"/>
      </section>
      <section className="rounded-2xl border border-emerald-900/10 bg-white p-5 shadow-sm dark:border-emerald-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><p className="text-xs font-bold uppercase tracking-wide text-slate-500">Ringkasan tanggal</p><h3 className="mt-1 text-lg font-extrabold text-emerald-950 dark:text-white">{preview.closingDate}</h3></div>
          <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold ${preview.closingFinalized ? "bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-100" : preview.ready ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200" : "bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200"}`}>{preview.closingFinalized ? <CheckCircle2 size={15}/> : preview.ready ? <CheckCircle2 size={15}/> : <AlertTriangle size={15}/>} {preview.closingFinalized ? "Sudah final" : preview.ready ? "Siap ditinjau" : "Belum siap"}</span>
        </div>
        {preview.issues.length ? <ul className="mt-4 space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100">{preview.issues.map((issue) => <li key={issue}>• {issue}</li>)}</ul> : <p className="mt-4 text-sm text-slate-600 dark:text-slate-300">Tidak ada draft atau transaksi yang menunggu verifikasi pada tanggal ini.</p>}
        {preview.closingFinalized ? <p className="mt-4 rounded-xl bg-slate-100 p-3 text-sm font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">Tanggal ini sudah difinalisasi. Tindakan finalisasi ulang tidak tersedia.</p> : null}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 dark:border-slate-700">
          <p className="max-w-2xl text-xs leading-5 text-slate-500 dark:text-slate-400">Finalisasi mengunci transaksi terverifikasi tanggal tersebut. Periksa ringkasan dan pastikan seluruh pemeriksaan cabang selesai sebelum melanjutkan.</p>
          <button type="button" onClick={() => void finalize()} disabled={!preview.ready || preview.closingFinalized || loading || finalizing || preview.closingDate !== closingDate} className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-45"><ClipboardCheck size={17}/>{finalizing ? "Memfinalisasi…" : "Finalisasi closing"}</button>
        </div>
      </section>
    </> : !loading && !error ? <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">Pilih tanggal untuk memuat ringkasan closing.</p> : null}
  </div>;
}

function Count({ label, value, tone }: { label: string; value: number; tone: "amber" | "red" | "emerald" | "slate" }) {
  const colors = { amber: "text-amber-900 bg-amber-50 dark:text-amber-100 dark:bg-amber-950/30", red: "text-red-900 bg-red-50 dark:text-red-100 dark:bg-red-950/30", emerald: "text-emerald-900 bg-emerald-50 dark:text-emerald-100 dark:bg-emerald-950/30", slate: "text-slate-800 bg-slate-50 dark:text-slate-100 dark:bg-slate-800" };
  return <div className={`${countCard} ${colors[tone]}`}><p className="text-xs font-semibold opacity-75">{label}</p><p className="mt-1 text-3xl font-extrabold tabular-nums">{value}</p></div>;
}
