import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDownToLine, Check, Landmark, RefreshCw, Wallet } from "lucide-react";
import { apiFetch } from "../lib/api";
import { DashboardLoadState, Panel } from "../components/dashboard/DashboardPrimitives";

type SalesRemittance = {
  id: string; branchId: string; branchCode: string; branchName: string; salesName: string;
  remittanceDate: string; amountIdr: number; status: string; verifiedAt: string | null;
};
type BranchRemittance = {
  id: string; branchId: string; branchCode: string; branchName: string;
  amountIdr: number; status: string; remittedAt: string;
};
type Account = { id: string; branchId: string | null; accountType: string; name: string; isActive: boolean; balanceIdr: number };

const money = (value: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(value);
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
const idempotencyKey = () => globalThis.crypto?.randomUUID?.() ?? `nka-${Date.now()}-${Math.random().toString(36).slice(2)}`;

export function RemittancesPage({ roleCode }: { roleCode: string }) {
  const client = useQueryClient();
  const canSeeSales = ["CENTRAL", "BRANCH_OWNER", "BRANCH_ADMIN", "SALES", "SALES_RETAIL"].includes(roleCode);
  const canSeeBranch = ["CENTRAL", "BRANCH_OWNER", "BRANCH_ADMIN"].includes(roleCode);
  const canSubmitSales = roleCode === "SALES" || roleCode === "SALES_RETAIL";
  const canSubmitBranch = ["BRANCH_OWNER", "BRANCH_ADMIN"].includes(roleCode);
  const canVerifySales = ["CENTRAL", "BRANCH_ADMIN"].includes(roleCode);
  const canVerifyBranch = roleCode === "CENTRAL";
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(today());
  const [salesAccounts, setSalesAccounts] = useState<Record<string, string>>({});
  const [branchAccounts, setBranchAccounts] = useState<Record<string, string>>({});
  const salesQuery = useQuery({ queryKey: ["sales-remittances"], queryFn: () => apiFetch<SalesRemittance[]>("/api/v1/sales-remittances"), enabled: canSeeSales });
  const branchQuery = useQuery({ queryKey: ["branch-remittances"], queryFn: () => apiFetch<BranchRemittance[]>("/api/v1/branch-remittances"), enabled: canSeeBranch });
  const accountsQuery = useQuery({ queryKey: ["financial-accounts"], queryFn: () => apiFetch<Account[]>("/api/v1/financial/accounts"), enabled: canVerifySales || canVerifyBranch });
  const accounts = accountsQuery.data ?? [];
  const salesMutation = useMutation({
    mutationFn: () => apiFetch<{ id: string }>("/api/v1/sales-remittances", { method: "POST", headers: { "Idempotency-Key": idempotencyKey() }, body: JSON.stringify({ amountIdr: Number(amount), remittanceDate: date }) }),
    onSuccess: async () => { setAmount(""); await client.invalidateQueries({ queryKey: ["sales-remittances"] }); },
  });
  const branchMutation = useMutation({
    mutationFn: () => apiFetch<{ id: string }>("/api/v1/branch-remittances", { method: "POST", headers: { "Idempotency-Key": idempotencyKey() }, body: JSON.stringify({ amountIdr: Number(amount) }) }),
    onSuccess: async () => { setAmount(""); await client.invalidateQueries({ queryKey: ["branch-remittances"] }); },
  });
  const verifySales = useMutation({
    mutationFn: ({ id, accountId }: { id: string; accountId: string }) => apiFetch(`/api/v1/sales-remittances/${id}/verify`, { method: "POST", body: JSON.stringify({ accountId }) }),
    onSuccess: async () => { await client.invalidateQueries({ queryKey: ["sales-remittances"] }); await client.invalidateQueries({ queryKey: ["financial-accounts"] }); },
  });
  const verifyBranch = useMutation({
    mutationFn: ({ id, accountId }: { id: string; accountId: string }) => apiFetch(`/api/v1/branch-remittances/${id}/verify`, { method: "POST", body: JSON.stringify({ accountId }) }),
    onSuccess: async () => { await client.invalidateQueries({ queryKey: ["branch-remittances"] }); await client.invalidateQueries({ queryKey: ["financial-accounts"] }); },
  });
  const pendingSales = useMemo(() => (salesQuery.data ?? []).filter((item) => item.status === "pending").length, [salesQuery.data]);
  const pendingBranch = useMemo(() => (branchQuery.data ?? []).filter((item) => item.status === "pending").length, [branchQuery.data]);
  const loadError = (canSeeSales && salesQuery.isError) || (canSeeBranch && branchQuery.isError) || ((canVerifySales || canVerifyBranch) && accountsQuery.isError);
  const loading = (canSeeSales && salesQuery.isLoading) || (canSeeBranch && branchQuery.isLoading) || ((canVerifySales || canVerifyBranch) && accountsQuery.isLoading);
  if (loading) return <DashboardLoadState loading title="Memuat rekonsiliasi setoran" description="Mengambil setoran Sales, setoran cabang, dan rekening yang tersedia." />;
  if (loadError) return <DashboardLoadState loading={false} title="Data setoran belum dapat dimuat" description="Koneksi ke layanan keuangan gagal. Coba muat ulang data." onRetry={() => { void salesQuery.refetch(); void branchQuery.refetch(); void accountsQuery.refetch(); }} retrying={salesQuery.isFetching || branchQuery.isFetching || accountsQuery.isFetching} />;

  const error = salesMutation.error ?? branchMutation.error ?? verifySales.error ?? verifyBranch.error;
  return <div className="space-y-4 pb-6">
    <section className="nka-glass flex flex-wrap items-center justify-between gap-4 p-5">
      <div><p className="text-xs font-bold uppercase tracking-[.16em] text-emerald-700 dark:text-emerald-300">Kas & rekonsiliasi</p><h2 className="mt-1 text-2xl font-extrabold text-emerald-950 dark:text-white">Setoran</h2><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Pantau setoran Sales dan Cabang berdasarkan cakupan akun yang berlaku.</p></div>
      <div className="flex gap-2"><Stat icon={<ArrowDownToLine size={17}/>} title="Sales menunggu" value={pendingSales}/>{canSeeBranch ? <Stat icon={<Landmark size={17}/>} title="Cabang menunggu" value={pendingBranch}/> : null}</div>
    </section>
    {canSubmitSales || canSubmitBranch ? <Panel title={canSubmitSales ? "Catat setoran Sales" : "Catat setoran Cabang"}>
      <form onSubmit={(event) => { event.preventDefault(); canSubmitSales ? salesMutation.mutate() : branchMutation.mutate(); }} className="grid gap-3 md:grid-cols-[1fr_1fr_auto] md:items-end">
        <label className="grid gap-1 text-sm font-medium">Nominal setoran (Rp)<input required min="1" step="1" type="number" inputMode="numeric" value={amount} onChange={(event) => setAmount(event.target.value)} className="rounded-xl border border-emerald-800/20 bg-white/80 px-3 py-2 dark:bg-slate-900/60" placeholder="Contoh: 250000" /></label>
        {canSubmitSales ? <label className="grid gap-1 text-sm font-medium">Tanggal setoran<input required type="date" value={date} onChange={(event) => setDate(event.target.value)} className="rounded-xl border border-emerald-800/20 bg-white/80 px-3 py-2 dark:bg-slate-900/60" /></label> : <p className="text-sm text-slate-500">Setoran dicatat untuk cabang aktif.</p>}
        <button disabled={!amount || Number(amount) <= 0 || salesMutation.isPending || branchMutation.isPending} className="rounded-xl bg-emerald-700 px-5 py-2.5 font-semibold text-white hover:bg-emerald-800 disabled:opacity-50">{salesMutation.isPending || branchMutation.isPending ? "Menyimpan…" : "Simpan setoran"}</button>
      </form>
    </Panel> : null}
    {error ? <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">{error instanceof Error ? error.message : "Tindakan setoran gagal."}</p> : null}
    {canSeeSales ? (
      <Panel title="Setoran Sales">
        <p className="mb-3 text-sm text-slate-500 dark:text-slate-400">Setoran masuk ke rekening cabang yang sama saat diverifikasi.</p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead><tr className="text-left text-xs uppercase tracking-wide text-slate-500"><th className="px-3 py-3">Tanggal</th><th className="px-3 py-3">Sales</th><th className="px-3 py-3">Cabang</th><th className="px-3 py-3">Nominal</th><th className="px-3 py-3">Status</th>{canVerifySales ? <th className="px-3 py-3">Tindakan</th> : null}</tr></thead>
            <tbody>{(salesQuery.data ?? []).map((item) => (
              <tr key={item.id} className="border-t border-slate-200/70 dark:border-slate-700">
                <td className="px-3 py-3">{dateLabel(item.remittanceDate)}</td><td className="px-3 py-3 font-medium">{item.salesName}</td><td className="px-3 py-3">{item.branchCode} · {item.branchName}</td><td className="px-3 py-3 font-semibold tabular-nums">{money(item.amountIdr)}</td><td className="px-3 py-3"><Status value={item.status}/></td>
                {canVerifySales ? <td className="px-3 py-3">{item.status === "pending" ? (
                  <div className="flex gap-2">
                    <select aria-label={`Rekening setoran Sales ${item.salesName}`} value={salesAccounts[item.id] ?? ""} onChange={(event) => setSalesAccounts((old) => ({ ...old, [item.id]: event.target.value }))} className="max-w-56 rounded-lg border px-2 py-1.5 dark:bg-slate-900"><option value="">Pilih rekening cabang</option>{accounts.filter((account) => account.isActive && account.branchId === item.branchId).map((account) => <option key={account.id} value={account.id}>{account.accountType === "cash" ? "Kas" : "Bank"} · {account.name}</option>)}</select>
                    <button type="button" disabled={!salesAccounts[item.id] || verifySales.isPending} onClick={() => { if (window.confirm(`Verifikasi setoran ${money(item.amountIdr)} dari ${item.salesName}?`)) verifySales.mutate({ id: item.id, accountId: salesAccounts[item.id] }); }} className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"><Check size={14}/> Verifikasi</button>
                  </div>
                ) : <span className="text-xs text-slate-500">Tidak ada rekening cabang aktif yang cocok.</span>}</td> : null}
              </tr>
            ))}</tbody>
          </table>
          {!salesQuery.data?.length ? <EmptyState>Belum ada setoran Sales pada cakupan ini.</EmptyState> : null}
        </div>
      </Panel>
    ) : null}
    {canSeeBranch ? (
      <Panel title="Setoran Cabang">
        <p className="mb-3 text-sm text-slate-500 dark:text-slate-400">Setoran cabang diverifikasi Pusat dan masuk ke rekening Pusat aktif.</p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-sm">
            <thead><tr className="text-left text-xs uppercase tracking-wide text-slate-500"><th className="px-3 py-3">Waktu</th><th className="px-3 py-3">Cabang</th><th className="px-3 py-3">Nominal</th><th className="px-3 py-3">Status</th>{canVerifyBranch ? <th className="px-3 py-3">Tindakan</th> : null}</tr></thead>
            <tbody>{(branchQuery.data ?? []).map((item) => (
              <tr key={item.id} className="border-t border-slate-200/70 dark:border-slate-700">
                <td className="px-3 py-3">{new Date(item.remittedAt).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })}</td><td className="px-3 py-3 font-medium">{item.branchCode} · {item.branchName}</td><td className="px-3 py-3 font-semibold tabular-nums">{money(item.amountIdr)}</td><td className="px-3 py-3"><Status value={item.status}/></td>
                {canVerifyBranch ? <td className="px-3 py-3">{item.status === "pending" ? (
                  <div className="flex gap-2">
                    <select aria-label={`Rekening Pusat untuk setoran ${item.branchName}`} value={branchAccounts[item.id] ?? ""} onChange={(event) => setBranchAccounts((old) => ({ ...old, [item.id]: event.target.value }))} className="max-w-56 rounded-lg border px-2 py-1.5 dark:bg-slate-900"><option value="">Pilih rekening Pusat</option>{accounts.filter((account) => account.isActive && account.branchId === null).map((account) => <option key={account.id} value={account.id}>{account.accountType === "cash" ? "Kas" : "Bank"} · {account.name}</option>)}</select>
                    <button type="button" disabled={!branchAccounts[item.id] || verifyBranch.isPending} onClick={() => { if (window.confirm(`Verifikasi setoran ${money(item.amountIdr)} dari ${item.branchName}?`)) verifyBranch.mutate({ id: item.id, accountId: branchAccounts[item.id] }); }} className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"><Check size={14}/> Verifikasi</button>
                  </div>
                ) : <span className="text-xs text-slate-500">Tidak ada rekening Pusat aktif.</span>}</td> : null}
              </tr>
            ))}</tbody>
          </table>
          {!branchQuery.data?.length ? <EmptyState>Belum ada setoran Cabang pada cakupan ini.</EmptyState> : null}
        </div>
      </Panel>
    ) : null}
    <div className="flex justify-end"><button type="button" onClick={() => { void salesQuery.refetch(); void branchQuery.refetch(); void accountsQuery.refetch(); }} className="inline-flex items-center gap-2 rounded-xl border border-emerald-800/20 px-4 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 dark:text-emerald-200 dark:hover:bg-emerald-950/40"><RefreshCw size={15}/> Perbarui</button></div>
  </div>;
}

function Stat({ icon, title, value }: { icon: React.ReactNode; title: string; value: number }) { return <div className="rounded-xl border border-emerald-700/15 bg-white/70 px-4 py-3 dark:bg-slate-900/50"><div className="flex items-center gap-2 text-xs text-slate-500">{icon}{title}</div><p className="mt-1 text-xl font-extrabold text-emerald-900 dark:text-emerald-100">{value}</p></div>; }
function Status({ value }: { value: string }) { return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${value === "verified" ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200" : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200"}`}>{value === "verified" ? "Terverifikasi" : "Menunggu"}</span>; }
function EmptyState({ children }: { children: React.ReactNode }) { return <div className="my-3 rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500 dark:border-slate-700"><Wallet size={22} className="mx-auto mb-2 opacity-60"/>{children}</div>; }
function dateLabel(value: string) { const [year, month, day] = value.split("-").map(Number); return new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(Date.UTC(year, month - 1, day))); }
