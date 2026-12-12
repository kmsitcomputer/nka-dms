import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Activity, Archive, ClipboardList, Database, RefreshCw, Search, ShieldCheck } from "lucide-react";
import { apiFetch } from "../lib/api";

type AuditRow = { id: string; action: string; entityType: string; entityId: string | null; createdAt: string };
type BackupRow = { id: string; type: string; path: string; checksum: string | null; createdAt: string; verifiedAt: string | null };
type Metrics = { database: boolean; databaseLatencyMs: number; fcmConfigured: boolean; apnsConfigured: boolean };
const when = (value: string) => new Date(value).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" });

export function AuditBackupPage({ roleCode }: { roleCode: string }) {
  const [search, setSearch] = useState("");
  const audit = useQuery({ queryKey: ["audit-logs"], queryFn: () => apiFetch<AuditRow[]>("/api/v1/audit-logs"), enabled: roleCode === "CENTRAL" });
  const backups = useQuery({ queryKey: ["backup-records"], queryFn: () => apiFetch<BackupRow[]>("/api/v1/system/backups"), enabled: roleCode === "CENTRAL" });
  const metrics = useQuery({ queryKey: ["system-metrics"], queryFn: () => apiFetch<Metrics>("/api/v1/system/metrics"), enabled: roleCode === "CENTRAL" });
  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return audit.data ?? [];
    return (audit.data ?? []).filter((row) => [row.action, row.entityType, row.entityId ?? ""].some((value) => value.toLowerCase().includes(query)));
  }, [audit.data, search]);
  const refresh = () => void Promise.all([audit.refetch(), backups.refetch(), metrics.refetch()]);

  if (roleCode !== "CENTRAL") return <section className="rounded-2xl border border-rose-200 bg-white p-6 text-rose-800 dark:bg-slate-950 dark:text-rose-200">Audit dan backup hanya dapat ditinjau oleh Pusat.</section>;

  return <div className="space-y-5">
    <header className="nka-glass overflow-hidden border-t-4 border-t-amber-400"><div className="flex flex-wrap items-center justify-between gap-4 bg-gradient-to-r from-emerald-950 via-emerald-800 to-emerald-700 p-5 text-white sm:p-7"><div className="flex items-center gap-4"><span className="grid h-12 w-12 place-items-center rounded-2xl bg-white/10 text-amber-300"><ShieldCheck size={24}/></span><div><p className="text-[10px] font-extrabold uppercase tracking-[.18em] text-amber-300">Kontrol sistem · Pusat</p><h2 className="text-xl font-black">Audit & Backup</h2><p className="text-sm text-emerald-50/80">Tinjau jejak perubahan, status layanan, dan catatan backup DEV/operasional.</p></div></div><button type="button" onClick={refresh} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-white/25 px-4 text-sm font-bold hover:bg-white/10"><RefreshCw size={16}/> Muat ulang</button></div></header>

    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <article className="nka-gradient-card flex items-center gap-3 p-4"><span className="rounded-xl bg-emerald-100 p-3 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-100"><Database size={19}/></span><div><p className="text-xs font-bold uppercase tracking-wide text-slate-500">Database</p><p className="font-black">{metrics.isLoading ? "Memuat…" : metrics.data?.database ? "Terhubung" : "Tidak tersedia"}</p></div></article>
      <article className="nka-gradient-card flex items-center gap-3 p-4"><span className="rounded-xl bg-blue-100 p-3 text-blue-800 dark:bg-blue-900/40 dark:text-blue-100"><Activity size={19}/></span><div><p className="text-xs font-bold uppercase tracking-wide text-slate-500">Respons DB</p><p className="font-black">{metrics.data?.databaseLatencyMs ?? "—"} ms</p></div></article>
      <article className="nka-gradient-card flex items-center gap-3 p-4"><span className="rounded-xl bg-amber-100 p-3 text-amber-800"><Archive size={19}/></span><div><p className="text-xs font-bold uppercase tracking-wide text-slate-500">Catatan backup</p><p className="font-black">{backups.data?.length ?? 0} entri</p></div></article>
      <article className="nka-gradient-card flex items-center gap-3 p-4"><span className="rounded-xl bg-violet-100 p-3 text-violet-800"><ClipboardList size={19}/></span><div><p className="text-xs font-bold uppercase tracking-wide text-slate-500">Audit terbaru</p><p className="font-black">{audit.data?.length ?? 0} entri</p></div></article>
    </div>

    <section className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100"><strong>Catatan backup:</strong> daftar ini menampilkan metadata sistem. Entri atau status terverifikasi pada daftar ini sendiri bukan bukti file dapat dipulihkan; gunakan arsip dan hasil uji restore yang tercatat pada prosedur DEV.</section>

    <section className="nka-glass p-5 sm:p-6"><div className="mb-4 flex flex-wrap items-end justify-between gap-3"><div><h3 className="text-lg font-black text-emerald-950 dark:text-emerald-100">Jejak audit</h3><p className="text-sm text-slate-500">100 peristiwa terakhir sesuai cakupan Pusat.</p></div><label className="relative block w-full sm:w-80"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/><input aria-label="Cari jejak audit" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cari aksi, entitas, atau ID…" className="min-h-11 w-full rounded-xl border border-emerald-900/15 bg-white pl-9 pr-3 text-sm dark:border-slate-700 dark:bg-slate-950"/></label></div>
      {audit.error ? <p role="alert" className="mb-3 text-sm text-rose-700">{audit.error.message}</p> : null}<div className="overflow-x-auto rounded-xl border border-emerald-900/10 dark:border-slate-700"><table className="w-full min-w-[680px] text-left text-sm"><thead className="bg-emerald-900/[.05] text-xs uppercase tracking-wide text-slate-500 dark:bg-white/[.04]"><tr><th className="px-3 py-3">Waktu</th><th className="px-3 py-3">Aksi</th><th className="px-3 py-3">Entitas</th><th className="px-3 py-3">ID entitas</th></tr></thead><tbody>{filtered.map((row) => <tr key={row.id} className="border-t border-emerald-900/10 dark:border-slate-700"><td className="whitespace-nowrap px-3 py-3 text-xs text-slate-500">{when(row.createdAt)}</td><td className="px-3 py-3 font-bold">{row.action}</td><td className="px-3 py-3">{row.entityType}</td><td className="px-3 py-3 font-mono text-xs text-slate-500">{row.entityId ?? "—"}</td></tr>)}{!audit.isLoading && !filtered.length ? <tr><td colSpan={4} className="px-4 py-8 text-center text-sm text-slate-500">{search ? "Tidak ada peristiwa yang sesuai pencarian." : "Belum ada peristiwa audit pada cakupan ini."}</td></tr> : null}</tbody></table></div>
    </section>

    <section className="nka-glass p-5 sm:p-6"><div className="mb-4"><h3 className="text-lg font-black text-emerald-950 dark:text-emerald-100">Metadata backup</h3><p className="text-sm text-slate-500">Daftar catatan dari layanan sistem; file dan checksum harus diperiksa melalui prosedur backup/restore.</p></div>{backups.error ? <p role="alert" className="mb-3 text-sm text-rose-700">{backups.error.message}</p> : null}<div className="grid gap-3 xl:grid-cols-2">{(backups.data ?? []).map((backup) => <article key={backup.id} className="rounded-xl border border-emerald-900/10 bg-white p-4 dark:border-slate-700 dark:bg-slate-950"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-black text-emerald-950 dark:text-emerald-100">Backup {backup.type}</p><p className="text-xs text-slate-500">{when(backup.createdAt)}</p></div><span className={`rounded-full px-3 py-1 text-xs font-bold ${backup.checksum ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900"}`}>{backup.checksum ? "Checksum tercatat" : "Checksum belum ada"}</span></div><p className="mt-3 break-all rounded-lg bg-slate-50 p-2 font-mono text-xs text-slate-600 dark:bg-slate-900 dark:text-slate-300">{backup.path}</p>{backup.checksum ? <p className="mt-2 break-all font-mono text-[11px] text-slate-500">SHA-256: {backup.checksum}</p> : null}<p className="mt-2 text-xs font-semibold text-slate-600 dark:text-slate-300">{backup.verifiedAt ? `Metadata ditandai ${when(backup.verifiedAt)}; verifikasi file/restore tetap dibuktikan terpisah.` : "Belum ada waktu verifikasi pada metadata."}</p></article>)}{!backups.isLoading && !backups.data?.length ? <p className="rounded-xl bg-white/70 p-4 text-sm text-slate-500 dark:bg-slate-950/50">Belum ada catatan backup.</p> : null}</div>
    </section>
  </div>;
}
