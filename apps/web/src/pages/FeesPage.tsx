import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, BadgeCheck, CalendarDays, CircleDollarSign, Coins, Plus, RefreshCw, Wallet } from "lucide-react";

import { apiFetch } from "../lib/api";

type FeeRow = {
  employeeId: string | null;
  branchId: string;
  feeDate: string;
  scope: "SALES" | "BRANCH";
  amountIdr: number;
  persistedAmountIdr: number;
  paidIdr: number;
  outstandingIdr: number;
  overpaidIdr: number;
  correctionAdjustmentIdr: number;
  finalized: boolean;
};
type Branch = { id: string; code: string; name: string; isActive: boolean };
type Employee = { id: string; employeeCode: string; fullName: string; branchId: string | null; isActive: boolean; roleCodes?: string[] };
type Account = { id: string; branchId: string | null; accountType: string; name: string; isActive: boolean; balanceIdr: number };
type Policy = { id: string; scope: "SALES" | "BRANCH"; name: string; isActive: boolean; branchId: string | null; employeeId: string | null };
type Tier = { minCarton: string; maxCarton: string; rateIdr: string };
const emptyTier = (): Tier => ({ minCarton: "0", maxCarton: "", rateIdr: "" });

function todayWib() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}
function money(value: number) { return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(value); }
function monthStart(date: string) { return `${date.slice(0, 7)}-01`; }
function newIdempotencyKey() { return globalThis.crypto?.randomUUID?.() ?? `fee-${Date.now()}-${Math.random().toString(36).slice(2)}`; }

export function FeesPage({ roleCode }: { roleCode: string }) {
  const qc = useQueryClient();
  const today = todayWib();
  const [fromDate, setFromDate] = useState(monthStart(today));
  const [toDate, setToDate] = useState(today);
  const [feeDate, setFeeDate] = useState(today);
  const [centralBranch, setCentralBranch] = useState("");
  const [selectedAccounts, setSelectedAccounts] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [policyOpen, setPolicyOpen] = useState(false);
  const [policyName, setPolicyName] = useState("");
  const [policyScope, setPolicyScope] = useState<"SALES" | "BRANCH">("SALES");
  const [policyBranch, setPolicyBranch] = useState("");
  const [policyEmployee, setPolicyEmployee] = useState("");
  const [effectiveAt, setEffectiveAt] = useState(today);
  const [tiers, setTiers] = useState<Tier[]>([emptyTier()]);
  const [versionPolicyId, setVersionPolicyId] = useState("");
  const [versionDate, setVersionDate] = useState(today);
  const [versionTiers, setVersionTiers] = useState<Tier[]>([emptyTier()]);

  const canOperate = ["CENTRAL", "BRANCH_OWNER", "BRANCH_ADMIN"].includes(roleCode);
  const canConfigure = ["CENTRAL", "BRANCH_OWNER"].includes(roleCode);
  const isCentral = roleCode === "CENTRAL";
  const query = useQuery({
    queryKey: ["fee-summary", fromDate, toDate],
    queryFn: () => apiFetch<FeeRow[]>(`/api/v1/fees/summary?fromDate=${encodeURIComponent(fromDate)}&toDate=${encodeURIComponent(toDate)}`),
    enabled: fromDate <= toDate,
  });
  const branches = useQuery({ queryKey: ["fee-branches"], queryFn: () => apiFetch<Branch[]>("/api/v1/branches"), enabled: isCentral });
  const employees = useQuery({ queryKey: ["fee-employees"], queryFn: () => apiFetch<Employee[]>("/api/v1/employees"), enabled: canOperate });
  const accounts = useQuery({ queryKey: ["fee-accounts"], queryFn: () => apiFetch<Account[]>("/api/v1/financial/accounts"), enabled: canOperate });
  const policies = useQuery({ queryKey: ["fee-policies"], queryFn: () => apiFetch<Policy[]>("/api/v1/fee-policies"), enabled: canConfigure });
  const branchOptions = (branches.data ?? []).filter((item) => item.isActive);
  const salesEmployees = (employees.data ?? []).filter((item) => item.roleCodes?.includes("SALES"));
  const rows = useMemo(() => query.data ?? [], [query.data]);
  const totals = useMemo(() => rows.reduce((sum, row) => ({
    amount: sum.amount + row.amountIdr,
    paid: sum.paid + row.paidIdr,
    outstanding: sum.outstanding + row.outstandingIdr,
  }), { amount: 0, paid: 0, outstanding: 0 }), [rows]);

  const refresh = async () => { await Promise.all([qc.invalidateQueries({ queryKey: ["fee-summary"] }), qc.invalidateQueries({ queryKey: ["fee-accounts"] }), qc.invalidateQueries({ queryKey: ["fee-policies"] }), qc.invalidateQueries({ queryKey: ["list", "/api/v1/fees/summary"] })]); };
  const calculate = useMutation({
    mutationFn: () => apiFetch<{ results?: unknown[] }>("/api/v1/fees/daily", { method: "POST", body: JSON.stringify({ date: feeDate, ...(isCentral ? { branchId: centralBranch } : {}) }) }),
    onSuccess: async () => { setMessage("Fee harian dihitung dari transaksi final dan tarif yang berlaku."); await refresh(); },
    onError: (error) => setMessage(error instanceof Error ? error.message : "Perhitungan fee gagal."),
  });
  const finalize = useMutation({
    mutationFn: () => apiFetch<{ status: string; resultCount: number }>("/api/v1/fees/finalize", { method: "POST", body: JSON.stringify({ date: feeDate, ...(isCentral ? { branchId: centralBranch } : {}) }) }),
    onSuccess: async (result) => { setMessage(`Fee final: ${result.resultCount} baris. Closing harian telah divalidasi server.`); await refresh(); },
    onError: (error) => setMessage(error instanceof Error ? error.message : "Finalisasi fee gagal."),
  });
  const feeRowKey = (row: FeeRow) => `${row.scope}-${row.employeeId ?? row.branchId}-${row.feeDate}`;
  const salesPayout = useMutation({
    mutationFn: ({ row, accountId }: { row: FeeRow; accountId: string }) => {
      const employee = salesEmployees.find((item) => item.id === row.employeeId);
      if (!row.employeeId || !employee?.branchId) throw new Error("Akun Sales atau cakupan cabang tidak tersedia.");
      if (!accounts.data?.some((item) => item.id === accountId && item.isActive && item.branchId === employee.branchId)) throw new Error("Pilih rekening Kas/Bank aktif pada cabang Sales ini.");
      return apiFetch<{ ids: string[]; amountIdr: number }>("/api/v1/fee-payouts", {
        method: "POST",
        headers: { "Idempotency-Key": newIdempotencyKey() },
        body: JSON.stringify({ employeeId: row.employeeId, amountIdr: row.outstandingIdr, feeDate: row.feeDate, accountId }),
      });
    },
    onSuccess: async (result) => { setMessage(`Pembayaran fee Sales tercatat: ${money(result.amountIdr)}.`); await refresh(); },
    onError: (error) => setMessage(error instanceof Error ? error.message : "Pembayaran fee Sales gagal."),
  });
  const branchPayout = useMutation({
    mutationFn: ({ row, accountId }: { row: FeeRow; accountId: string }) => {
      if (!accounts.data?.some((item) => item.id === accountId && item.isActive && item.branchId === null)) throw new Error("Pilih rekening Kas/Bank Pusat yang aktif.");
      return apiFetch<{ id: string }>("/api/v1/branch-fee-payouts", {
        method: "POST",
        headers: { "Idempotency-Key": newIdempotencyKey() },
        body: JSON.stringify({ branchId: row.branchId, amountIdr: row.outstandingIdr, feeDate: row.feeDate, accountId }),
      });
    },
    onSuccess: async (_result, variables) => { setMessage(`Pembayaran fee cabang ${money(variables.row.outstandingIdr)} tercatat.`); await refresh(); },
    onError: (error) => setMessage(error instanceof Error ? error.message : "Pembayaran fee cabang gagal."),
  });
  const createPolicy = useMutation({
    mutationFn: () => apiFetch<{ id: string }>("/api/v1/fee-policies", { method: "POST", body: JSON.stringify({
      scope: policyScope, name: policyName.trim(), ...(isCentral && policyBranch ? { branchId: policyBranch } : {}), ...(isCentral && policyScope === "SALES" && policyEmployee ? { employeeId: policyEmployee } : {}), effectiveAt,
      tiers: tiers.map((tier) => ({ minCarton: Number(tier.minCarton), ...(tier.maxCarton ? { maxCarton: Number(tier.maxCarton) } : {}), rateIdr: Number(tier.rateIdr) })),
    }) }),
    onSuccess: async () => { setMessage("Kebijakan fee dan versi tarif tersimpan."); setPolicyOpen(false); setPolicyName(""); setTiers([emptyTier()]); await refresh(); },
    onError: (error) => setMessage(error instanceof Error ? error.message : "Kebijakan fee gagal disimpan."),
  });
  const createVersion = useMutation({
    mutationFn: () => apiFetch<{ versionId: string }>(`/api/v1/fee-policies/${encodeURIComponent(versionPolicyId)}/versions`, { method: "POST", body: JSON.stringify({ effectiveAt: versionDate, tiers: versionTiers.map((tier) => ({ minCarton: Number(tier.minCarton), ...(tier.maxCarton ? { maxCarton: Number(tier.maxCarton) } : {}), rateIdr: Number(tier.rateIdr) })) }) }),
    onSuccess: async () => { setMessage("Versi tarif baru tersimpan sesuai tanggal efektif."); setVersionPolicyId(""); setVersionTiers([emptyTier()]); await refresh(); },
    onError: (error) => setMessage(error instanceof Error ? error.message : "Versi tarif gagal disimpan."),
  });

  const submitPolicy = (event: React.FormEvent) => {
    event.preventDefault();
    if (!policyName.trim() || (isCentral && policyScope === "SALES" && policyEmployee && policyBranch && salesEmployees.find((e) => e.id === policyEmployee)?.branchId !== policyBranch) || tiers.some((tier) => !Number.isFinite(Number(tier.minCarton)) || !tier.rateIdr || Number(tier.rateIdr) < 0) || tiers[0]?.minCarton !== "0" || tiers.some((tier, index) => index < tiers.length - 1 && (!tier.maxCarton || Number(tier.maxCarton) <= Number(tier.minCarton) || Number(tier.maxCarton) !== Number(tiers[index + 1].minCarton))) || (tiers.length > 0 && tiers[tiers.length - 1].maxCarton)) {
      setMessage("Isi nama dan tarif tiap tier; rentang harus berurutan dari 0 dan tier terakhir harus terbuka."); return;
    }
    createPolicy.mutate();
  };
  const submitVersion = (event: React.FormEvent) => {
    event.preventDefault();
    if (!versionPolicyId || versionTiers.some((tier) => !tier.rateIdr || Number(tier.rateIdr) < 0) || versionTiers[0]?.minCarton !== "0" || versionTiers.some((tier, index) => index < versionTiers.length - 1 && (!tier.maxCarton || Number(tier.maxCarton) <= Number(tier.minCarton) || Number(tier.maxCarton) !== Number(versionTiers[index + 1].minCarton))) || (versionTiers.length > 0 && versionTiers[versionTiers.length - 1].maxCarton)) {
      setMessage("Pilih kebijakan dan pastikan tier tarif berurutan dari 0 dengan tier terakhir terbuka."); return;
    }
    createVersion.mutate();
  };

  return <div className="space-y-5">
    <section className="nka-glass overflow-hidden border-t-4 border-t-amber-400">
      <div className="flex flex-wrap items-center justify-between gap-4 bg-gradient-to-r from-emerald-950 via-emerald-800 to-emerald-700 px-5 py-5 text-white sm:px-7">
        <div className="flex items-center gap-3"><span className="grid h-12 w-12 place-items-center rounded-2xl bg-white/10 text-amber-300"><Coins size={23}/></span><div><p className="text-[10px] font-extrabold uppercase tracking-[.18em] text-amber-300">Keuangan operasional</p><h2 className="text-xl font-black">Fee & Insentif</h2><p className="text-sm text-emerald-50/80">Perhitungan dari transaksi final, closing, kebijakan tarif dan koreksi historis server.</p></div></div>
        <button type="button" onClick={() => void refresh()} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-white/25 px-4 text-sm font-bold hover:bg-white/10"><RefreshCw size={15}/> Perbarui</button>
      </div>
      <div className="grid gap-3 p-4 sm:grid-cols-3 sm:p-5">
        <Metric label="Fee final" value={money(totals.amount)} icon={<BadgeCheck size={17}/>} tone="emerald"/>
        <Metric label="Sudah dibayar" value={money(totals.paid)} icon={<Wallet size={17}/>} tone="amber"/>
        <Metric label="Sisa terutang" value={money(totals.outstanding)} icon={<CircleDollarSign size={17}/>} tone="slate"/>
      </div>
    </section>

    {message ? <div role="status" className="flex items-start gap-2 rounded-xl border border-emerald-700/15 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900 dark:bg-emerald-950/35 dark:text-emerald-100"><AlertCircle size={17} className="mt-0.5 shrink-0"/>{message}<button type="button" onClick={() => setMessage("")} aria-label="Tutup pesan" className="ml-auto font-bold">×</button></div> : null}
    {query.isError ? <div role="alert" className="rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-800 dark:bg-red-950/30 dark:text-red-200">{query.error.message} <button type="button" onClick={() => void query.refetch()} className="ml-2 font-bold underline">Coba lagi</button></div> : null}
    {fromDate > toDate ? <p role="alert" className="text-sm font-semibold text-red-700">Tanggal awal tidak boleh melewati tanggal akhir.</p> : null}

    {canOperate ? <section className="nka-gradient-card grid gap-4 p-5 lg:grid-cols-[1fr_auto] lg:items-end">
      <div><p className="text-xs font-extrabold uppercase tracking-[.14em] text-emerald-800 dark:text-emerald-200">Proses harian</p><h3 className="mt-1 text-lg font-extrabold">Hitung dan finalkan fee</h3><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Perhitungan memakai transaksi final dan versi tarif aktif. Finalisasi hanya dapat dilakukan setelah closing harian final.</p></div>
      <div className="grid gap-2 sm:grid-cols-2 lg:min-w-[480px]">
        {isCentral ? <label className="grid gap-1 text-xs font-bold">Cabang<select value={centralBranch} onChange={(event) => setCentralBranch(event.target.value)} className="min-h-10 rounded-xl border border-emerald-800/20 bg-white px-3 text-sm dark:bg-slate-900"><option value="">Pilih cabang</option>{branchOptions.map((branch) => <option key={branch.id} value={branch.id}>{branch.code} · {branch.name}</option>)}</select></label> : <div className="grid gap-1 text-xs font-bold"><span>Cabang</span><p className="flex min-h-10 items-center rounded-xl border border-emerald-800/15 bg-white/70 px-3 text-sm dark:bg-slate-900/60">Cakupan cabang akun</p></div>}
        <label className="grid gap-1 text-xs font-bold">Tanggal fee<input type="date" value={feeDate} onChange={(event) => setFeeDate(event.target.value)} className="min-h-10 rounded-xl border border-emerald-800/20 bg-white px-3 text-sm dark:bg-slate-900"/></label>
        <button type="button" disabled={calculate.isPending || (isCentral && !centralBranch) || !feeDate} onClick={() => { if (window.confirm(`Hitung ulang fee dari transaksi final tanggal ${feeDate}? Hasil yang sudah final atau dibayar akan ditolak server.`)) calculate.mutate(); }} className="min-h-10 rounded-xl bg-emerald-700 px-4 text-sm font-extrabold text-white disabled:opacity-50">{calculate.isPending ? "Menghitung…" : "Hitung fee harian"}</button>
        <button type="button" disabled={finalize.isPending || (isCentral && !centralBranch) || !feeDate} onClick={() => { if (window.confirm(`Finalkan seluruh fee cabang untuk ${feeDate}? Server akan memastikan closing sudah final.`)) finalize.mutate(); }} className="min-h-10 rounded-xl border border-amber-500/50 bg-amber-50 px-4 text-sm font-extrabold text-amber-900 disabled:opacity-50 dark:bg-amber-950/30 dark:text-amber-100">{finalize.isPending ? "Memfinalkan…" : "Finalkan fee harian"}</button>
      </div>
    </section> : null}

    {canConfigure ? <section className="nka-gradient-card space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-extrabold uppercase tracking-[.14em] text-emerald-800 dark:text-emerald-200">Tarif tersimpan</p><h3 className="mt-1 text-lg font-extrabold">Kebijakan fee</h3><p className="text-sm text-slate-600 dark:text-slate-300">Tier dan tanggal efektif divalidasi server. Tidak ada tarif default yang diasumsikan.</p></div><button type="button" onClick={() => setPolicyOpen((open) => !open)} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-extrabold text-white"><Plus size={16}/>{policyOpen ? "Tutup form" : "Kebijakan baru"}</button></div>
      {policies.isLoading ? <p className="text-sm text-slate-500">Memuat kebijakan…</p> : policies.isError ? <p role="alert" className="text-sm text-red-700">Kebijakan tidak dapat dimuat: {policies.error.message}</p> : <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">{(policies.data ?? []).map((policy) => <article key={policy.id} className="rounded-xl border border-emerald-800/10 bg-white/65 p-3 dark:bg-slate-900/45"><div className="flex items-start justify-between gap-2"><div><h4 className="font-bold">{policy.name}</h4><p className="mt-1 text-xs text-slate-500">{policy.scope === "SALES" ? "Fee Sales" : "Fee Cabang"}{policy.branchId ? ` · ${branchOptions.find((branch) => branch.id === policy.branchId)?.name ?? "cabang"}` : " · cakupan umum"}{policy.employeeId ? ` · ${salesEmployees.find((employee) => employee.id === policy.employeeId)?.fullName ?? "Sales individual"}` : policy.scope === "SALES" ? " · seluruh Sales dalam cakupan" : ""}</p></div><span className={`rounded-full px-2 py-1 text-[10px] font-bold ${policy.isActive ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-600"}`}>{policy.isActive ? "AKTIF" : "NONAKTIF"}</span></div></article>)}</div>}
      {policyOpen ? <form onSubmit={submitPolicy} className="space-y-4 rounded-2xl border border-emerald-800/15 bg-white/70 p-4 dark:bg-slate-950/30">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><label className="grid gap-1 text-xs font-bold">Nama kebijakan<input required value={policyName} onChange={(event) => setPolicyName(event.target.value)} className="min-h-10 rounded-xl border px-3 text-sm dark:bg-slate-900"/></label><label className="grid gap-1 text-xs font-bold">Cakupan<select value={policyScope} onChange={(event) => { setPolicyScope(event.target.value as "SALES" | "BRANCH"); setPolicyEmployee(""); }} className="min-h-10 rounded-xl border px-3 text-sm dark:bg-slate-900"><option value="SALES">Sales</option><option value="BRANCH">Cabang</option></select></label>{isCentral ? <label className="grid gap-1 text-xs font-bold">Cabang<select value={policyBranch} onChange={(event) => { setPolicyBranch(event.target.value); setPolicyEmployee(""); }} className="min-h-10 rounded-xl border px-3 text-sm dark:bg-slate-900"><option value="">Kebijakan umum</option>{branchOptions.map((branch) => <option key={branch.id} value={branch.id}>{branch.code} · {branch.name}</option>)}</select></label> : null}{isCentral && policyScope === "SALES" ? <label className="grid gap-1 text-xs font-bold">Sales tertentu (opsional)<select value={policyEmployee} onChange={(event) => { const employeeId = event.target.value; setPolicyEmployee(employeeId); const employeeBranchId = salesEmployees.find((employee) => employee.id === employeeId)?.branchId; if (employeeBranchId) setPolicyBranch(employeeBranchId); }} className="min-h-10 rounded-xl border px-3 text-sm dark:bg-slate-900"><option value="">Semua Sales pada cabang</option>{salesEmployees.filter((employee) => employee.isActive && (!policyBranch || employee.branchId === policyBranch)).map((employee) => <option key={employee.id} value={employee.id}>{employee.fullName} · {employee.employeeCode}</option>)}</select></label> : null}<label className="grid gap-1 text-xs font-bold">Berlaku mulai<input type="date" value={effectiveAt} onChange={(event) => setEffectiveAt(event.target.value)} className="min-h-10 rounded-xl border px-3 text-sm dark:bg-slate-900"/></label></div>
        <TierEditor rows={tiers} onChange={setTiers}/><div className="flex justify-end"><button type="submit" disabled={createPolicy.isPending} className="min-h-10 rounded-xl bg-emerald-700 px-5 text-sm font-extrabold text-white disabled:opacity-50">{createPolicy.isPending ? "Menyimpan…" : "Simpan kebijakan"}</button></div>
      </form> : null}
      {(policies.data ?? []).some((policy) => policy.isActive) ? <form onSubmit={submitVersion} className="grid gap-3 rounded-2xl border border-emerald-800/10 bg-white/45 p-4 sm:grid-cols-2 dark:bg-slate-950/20"><div className="sm:col-span-2"><h4 className="font-bold">Versi tarif berikutnya</h4><p className="text-xs text-slate-500">Versi lama tetap menjadi sumber historis sesuai tanggal transaksi.</p></div><label className="grid gap-1 text-xs font-bold">Kebijakan<select required value={versionPolicyId} onChange={(event) => setVersionPolicyId(event.target.value)} className="min-h-10 rounded-xl border px-3 text-sm dark:bg-slate-900"><option value="">Pilih kebijakan aktif</option>{(policies.data ?? []).filter((policy) => policy.isActive).map((policy) => <option key={policy.id} value={policy.id}>{policy.name} · {policy.scope}</option>)}</select></label><label className="grid gap-1 text-xs font-bold">Berlaku mulai<input required type="date" value={versionDate} onChange={(event) => setVersionDate(event.target.value)} className="min-h-10 rounded-xl border px-3 text-sm dark:bg-slate-900"/></label><div className="sm:col-span-2"><TierEditor rows={versionTiers} onChange={setVersionTiers}/></div><div className="sm:col-span-2 flex justify-end"><button type="submit" disabled={createVersion.isPending} className="min-h-10 rounded-xl bg-emerald-700 px-5 text-sm font-extrabold text-white disabled:opacity-50">{createVersion.isPending ? "Menyimpan…" : "Simpan versi tarif"}</button></div></form> : null}
    </section> : null}

    <section className="nka-gradient-card overflow-hidden p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3"><div><h3 className="text-lg font-extrabold">Rincian fee</h3><p className="text-sm text-slate-500">Nilai dihitung ulang oleh server dengan koreksi historis yang tercatat.</p></div><div className="grid grid-cols-2 gap-2"><label className="grid gap-1 text-[11px] font-bold">Dari<input type="date" value={fromDate} max={toDate} onChange={(event) => setFromDate(event.target.value)} className="min-h-9 rounded-lg border px-2 text-xs dark:bg-slate-900"/></label><label className="grid gap-1 text-[11px] font-bold">Sampai<input type="date" value={toDate} min={fromDate} onChange={(event) => setToDate(event.target.value)} className="min-h-9 rounded-lg border px-2 text-xs dark:bg-slate-900"/></label></div></div>
      <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-sm"><thead><tr className="border-b text-left text-[11px] uppercase tracking-wide text-slate-500"><th className="px-3 py-3">Tanggal</th><th className="px-3 py-3">Cabang / Sales</th><th className="px-3 py-3">Fee final</th><th className="px-3 py-3">Dibayar</th><th className="px-3 py-3">Sisa</th><th className="px-3 py-3">Status</th>{canOperate ? <th className="px-3 py-3">Tindakan</th> : null}</tr></thead><tbody>{rows.map((row) => {
        const employee = salesEmployees.find((item) => item.id === row.employeeId);
        const branch = branchOptions.find((item) => item.id === row.branchId);
        const rowKey = feeRowKey(row);
        const eligible = row.finalized && row.outstandingIdr > 0;
        const allowedAccounts = (accounts.data ?? []).filter((account) => account.isActive && (row.scope === "SALES" ? account.branchId === employee?.branchId : account.branchId === null));
        const selectedAccount = selectedAccounts[rowKey] ?? "";
        return <tr key={rowKey} className="border-b border-slate-200/70 dark:border-slate-700">
          <td className="whitespace-nowrap px-3 py-3">{new Date(`${row.feeDate}T00:00:00+07:00`).toLocaleDateString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium" })}</td>
          <td className="px-3 py-3"><span className="font-semibold">{row.scope === "SALES" ? employee?.fullName ?? "Sales" : branch ? `${branch.code} · ${branch.name}` : "Fee cabang"}</span><span className="ml-2 rounded-full bg-emerald-50 px-2 py-1 text-[10px] font-bold text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-100">{row.scope}</span>{row.correctionAdjustmentIdr ? <p className="text-[11px] text-slate-500">Koreksi historis {money(row.correctionAdjustmentIdr)}</p> : null}</td>
          <td className="px-3 py-3 tabular-nums">{money(row.amountIdr)}</td><td className="px-3 py-3 tabular-nums">{money(row.paidIdr)}</td><td className="px-3 py-3 font-bold tabular-nums">{money(row.outstandingIdr)}</td>
          <td className="px-3 py-3"><span className={`rounded-full px-2 py-1 text-[10px] font-bold ${row.finalized ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>{row.finalized ? "FINAL" : "MENUNGGU FINAL"}</span>{row.overpaidIdr > 0 ? <p className="mt-1 text-[10px] text-rose-700">Kelebihan {money(row.overpaidIdr)}</p> : null}</td>
          {canOperate ? <td className="min-w-64 space-y-2 px-3 py-3">
            {eligible && row.scope === "SALES" ? <><select aria-label={`Rekening pembayaran fee ${employee?.fullName ?? "Sales"} ${row.feeDate}`} value={selectedAccount} onChange={(event) => setSelectedAccounts((current) => ({ ...current, [rowKey]: event.target.value }))} className="min-h-9 w-full rounded-lg border px-2 text-xs dark:bg-slate-900"><option value="">Pilih rekening cabang</option>{allowedAccounts.map((account) => <option key={account.id} value={account.id}>{account.accountType === "cash" ? "Kas" : "Bank"} · {account.name}</option>)}</select><button type="button" disabled={salesPayout.isPending || !selectedAccount} onClick={() => { if (window.confirm(`Bayar seluruh sisa fee ${employee?.fullName ?? "Sales"} tanggal ${row.feeDate} sebesar ${money(row.outstandingIdr)} dari rekening yang dipilih?`)) salesPayout.mutate({ row, accountId: selectedAccount }); }} className="whitespace-nowrap rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">Bayar fee Sales</button>{!accounts.isLoading && allowedAccounts.length === 0 ? <p className="text-[11px] text-rose-700">Tidak ada rekening cabang aktif.</p> : null}</> : null}
            {eligible && row.scope === "BRANCH" && isCentral ? <><select aria-label={`Rekening pembayaran fee cabang ${branch?.name ?? ""} ${row.feeDate}`} value={selectedAccount} onChange={(event) => setSelectedAccounts((current) => ({ ...current, [rowKey]: event.target.value }))} className="min-h-9 w-full rounded-lg border px-2 text-xs dark:bg-slate-900"><option value="">Pilih rekening Pusat</option>{allowedAccounts.map((account) => <option key={account.id} value={account.id}>{account.accountType === "cash" ? "Kas" : "Bank"} · {account.name}</option>)}</select><button type="button" disabled={branchPayout.isPending || !selectedAccount} onClick={() => { if (window.confirm(`Bayar fee cabang tanggal ${row.feeDate} sebesar ${money(row.outstandingIdr)} dari rekening yang dipilih?`)) branchPayout.mutate({ row, accountId: selectedAccount }); }} className="whitespace-nowrap rounded-lg bg-amber-500 px-3 py-2 text-xs font-bold text-emerald-950 disabled:opacity-50">Bayar fee cabang</button>{!accounts.isLoading && allowedAccounts.length === 0 ? <p className="text-[11px] text-rose-700">Tidak ada rekening Pusat aktif.</p> : null}</> : null}
            {!eligible ? <span className="text-xs text-slate-400">Belum dapat dibayar</span> : null}
            {eligible && row.scope === "BRANCH" && !isCentral ? <span className="text-xs text-slate-500">Pembayaran fee cabang dilakukan Pusat.</span> : null}
          </td> : null}
        </tr>;
      })}</tbody></table></div>
      {query.isLoading ? <p className="py-8 text-center text-sm text-slate-500">Memuat rincian fee…</p> : null}
      {!query.isLoading && !query.isError && rows.length === 0 ? <div className="rounded-xl border border-dashed p-8 text-center"><CalendarDays size={22} className="mx-auto mb-2 text-emerald-700"/><p className="font-bold">Belum ada hasil fee pada periode ini</p><p className="mt-1 text-xs text-slate-500">Perhitungan harian tersedia untuk role keuangan cabang dan Pusat.</p></div> : null}
    </section>
  </div>;
}

function Metric({ label, value, icon, tone }: { label: string; value: string; icon: React.ReactNode; tone: "emerald" | "amber" | "slate" }) {
  const style = { emerald: "bg-emerald-50 text-emerald-900 dark:bg-emerald-950/35 dark:text-emerald-100", amber: "bg-amber-50 text-amber-950 dark:bg-amber-950/30 dark:text-amber-100", slate: "bg-white/65 text-slate-900 dark:bg-slate-900/60 dark:text-white" }[tone];
  return <article className={`rounded-xl border border-emerald-900/10 p-4 ${style}`}><div className="flex items-center gap-2 text-xs font-bold opacity-75">{icon}{label}</div><p className="mt-2 text-lg font-black tabular-nums">{value}</p></article>;
}

function TierEditor({ rows, onChange }: { rows: Tier[]; onChange: (rows: Tier[]) => void }) {
  const update = (index: number, field: keyof Tier, value: string) => onChange(rows.map((row, rowIndex) => rowIndex === index ? { ...row, [field]: value } : field === "maxCarton" && rowIndex === index + 1 ? { ...row, minCarton: value } : row));
  const add = () => {
    const previous = rows[rows.length - 1];
    if (!previous?.maxCarton || Number(previous.maxCarton) <= Number(previous.minCarton)) return;
    onChange([...rows, { minCarton: previous.maxCarton, maxCarton: "", rateIdr: "" }]);
  };
  return <div className="space-y-2"><div className="flex items-center justify-between gap-2"><h4 className="text-xs font-extrabold uppercase tracking-wide text-emerald-900 dark:text-emerald-100">Tier karton ekuivalen</h4><button type="button" onClick={add} disabled={!rows[rows.length - 1]?.maxCarton} className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold disabled:opacity-40"><Plus size={13}/> Tambah tier</button></div>{rows.map((row, index) => <div key={index} className="grid gap-2 rounded-xl border border-emerald-800/10 bg-white/60 p-3 sm:grid-cols-[1fr_1fr_1.2fr_auto] dark:bg-slate-900/50"><label className="grid gap-1 text-[10px] font-bold">Mulai<select aria-label={`Mulai tier ${index + 1}`} value={row.minCarton} onChange={(event) => update(index, "minCarton", event.target.value)} disabled={index > 0} className="min-h-9 rounded-lg border px-2 text-xs disabled:bg-slate-100 dark:bg-slate-950"><option value={row.minCarton}>{row.minCarton} karton</option></select></label><label className="grid gap-1 text-[10px] font-bold">Sampai (kosong = tanpa batas)<input aria-label={`Batas akhir tier ${index + 1}`} type="number" min={Number(row.minCarton) + 0.01} step="any" value={row.maxCarton} onChange={(event) => update(index, "maxCarton", event.target.value)} disabled={index === rows.length - 1} placeholder="Tanpa batas" className="min-h-9 rounded-lg border px-2 text-xs disabled:bg-slate-100 dark:bg-slate-950"/></label><label className="grid gap-1 text-[10px] font-bold">Tarif fee (Rp)<input aria-label={`Tarif fee tier ${index + 1}`} required type="number" min="0" step="1" value={row.rateIdr} onChange={(event) => update(index, "rateIdr", event.target.value)} className="min-h-9 rounded-lg border px-2 text-xs dark:bg-slate-950"/></label><button type="button" aria-label={`Hapus tier ${index + 1}`} disabled={rows.length === 1} onClick={() => { const next = rows.filter((_item, rowIndex) => rowIndex !== index).map((item) => ({ ...item })); if (index === 0) next[0].minCarton = "0"; if (index > 0) next[index - 1].maxCarton = next[index]?.maxCarton ?? ""; onChange(next); }} className="self-end rounded-lg border px-3 py-2 text-xs font-bold text-rose-700 disabled:opacity-30">Hapus</button></div>)}<p className="text-[11px] text-slate-500">Tier harus berurutan tanpa celah. Simpan hanya setelah tarif dan tanggal efektif sesuai keputusan yang berlaku.</p></div>;
}
