import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Banknote, Check, ImagePlus, Plus, ReceiptText, RefreshCw, Tag, Wallet } from "lucide-react";
import { apiFetch, API_BASE, getToken, uploadImage } from "../lib/api";
import { DashboardIntro, DashboardLoadState, Panel } from "../components/dashboard/DashboardPrimitives";

type Category = { id: string; code: string; name: string };
type Expense = {
  id: string; branchId: string; branchCode: string; branchName: string;
  categoryId: string; categoryCode: string; categoryName: string; description: string; photoFileId: string | null;
  amountIdr: number; status: string; expenseDate: string; settlementDisposition: string;
  salesLiabilityIdr: number; recordedBySales: boolean;
};
type Account = { id: string; branchId: string | null; accountType: string; name: string; isActive: boolean; balanceIdr: number };
type ExpenseDraft = { categoryId: string; amountIdr: string; description: string; expenseDate: string; photo: File | null };

const rolesCanRead = ["CENTRAL", "BRANCH_OWNER", "BRANCH_ADMIN", "SALES"];
const rolesCanWrite = ["BRANCH_OWNER", "BRANCH_ADMIN", "SALES"];
const rolesCanReimburse = ["CENTRAL", "BRANCH_OWNER", "BRANCH_ADMIN"];
const todayJakarta = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
const money = (value: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(value);
const dateKey = (value: string) => value.slice(0, 10);
const dateLabel = (value: string) => new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeZone: "Asia/Jakarta" }).format(new Date(value));
const idempotencyKey = () => globalThis.crypto?.randomUUID?.() ?? `nka-biop-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const inputClass = "w-full rounded-xl border border-emerald-800/20 bg-white/85 px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 dark:bg-slate-900/70 dark:text-white";

export function BiopPage({ roleCode }: { roleCode: string }) {
  const qc = useQueryClient();
  const canRead = rolesCanRead.includes(roleCode);
  const canWrite = rolesCanWrite.includes(roleCode);
  const canVerify = ["CENTRAL", "BRANCH_OWNER", "BRANCH_ADMIN"].includes(roleCode);
  const canReimburse = rolesCanReimburse.includes(roleCode);
  const [search, setSearch] = useState("");
  const [notice, setNotice] = useState("");
  const [categoryDraft, setCategoryDraft] = useState({ code: "", name: "" });
  const [expenseDraft, setExpenseDraft] = useState<ExpenseDraft>({ categoryId: "", amountIdr: "", description: "", expenseDate: todayJakarta(), photo: null });
  const [accountChoice, setAccountChoice] = useState<Record<string, string>>({});

  const expenses = useQuery({ queryKey: ["biop-expenses"], queryFn: () => apiFetch<Expense[]>("/api/v1/expenses"), enabled: canRead });
  const categories = useQuery({ queryKey: ["biop-categories"], queryFn: () => apiFetch<Category[]>("/api/v1/expense-categories"), enabled: canRead });
  const accounts = useQuery({ queryKey: ["biop-financial-accounts"], queryFn: () => apiFetch<Account[]>("/api/v1/financial/accounts"), enabled: canReimburse });
  const rows = expenses.data ?? [];
  const activeCategories = categories.data ?? [];
  const activeAccounts = (accounts.data ?? []).filter((account) => account.isActive && account.branchId);
  const filteredRows = useMemo(() => {
    const term = search.trim().toLocaleLowerCase("id-ID");
    if (!term) return rows;
    return rows.filter((row) => `${row.branchCode} ${row.branchName} ${row.categoryCode} ${row.categoryName} ${row.description} ${row.status} ${row.settlementDisposition} ${row.expenseDate}`.toLocaleLowerCase("id-ID").includes(term));
  }, [rows, search]);
  const pendingCount = rows.filter((row) => row.status === "pending").length;
  const verifiedCount = rows.filter((row) => row.status === "verified").length;
  const unsettledAmount = rows.filter((row) => row.status === "verified" && row.settlementDisposition === "unsettled").reduce((sum, row) => sum + row.amountIdr, 0);

  const refresh = async () => Promise.all([
    qc.invalidateQueries({ queryKey: ["biop-expenses"] }),
    qc.invalidateQueries({ queryKey: ["biop-categories"] }),
    qc.invalidateQueries({ queryKey: ["biop-financial-accounts"] }),
  ]);
  const createCategory = useMutation({
    mutationFn: () => apiFetch<{ id: string }>("/api/v1/expense-categories", { method: "POST", body: JSON.stringify({ code: categoryDraft.code.trim(), name: categoryDraft.name.trim() }) }),
    onSuccess: async () => { setCategoryDraft({ code: "", name: "" }); setNotice("Kategori BIOP berhasil ditambahkan."); await refresh(); },
  });
  const createExpense = useMutation({
    mutationFn: async (draft: ExpenseDraft) => {
      const photoFileId = draft.photo ? (await uploadImage(draft.photo)).id : undefined;
      return apiFetch<{ id: string }>("/api/v1/expenses", { method: "POST", body: JSON.stringify({ categoryId: draft.categoryId, amountIdr: Number(draft.amountIdr), description: draft.description.trim(), expenseDate: draft.expenseDate, ...(photoFileId ? { photoFileId } : {}) }) });
    },
    onSuccess: async () => { setExpenseDraft({ categoryId: activeCategories[0]?.id ?? "", amountIdr: "", description: "", expenseDate: todayJakarta(), photo: null }); setNotice("BIOP tersimpan dengan status menunggu verifikasi."); await refresh(); },
  });
  const verify = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/v1/expenses/${id}/verify`, { method: "POST" }),
    onSuccess: async () => { setNotice("BIOP berhasil diverifikasi."); await refresh(); },
  });
  const reimburse = useMutation({
    mutationFn: ({ id, accountId }: { id: string; accountId: string }) => apiFetch(`/api/v1/expenses/${id}/reimburse`, { method: "POST", headers: { "Idempotency-Key": idempotencyKey() }, body: JSON.stringify({ accountId }) }),
    onSuccess: async () => { setNotice("Reimbursement tercatat pada rekening Cabang."); await refresh(); },
  });
  const liability = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/v1/expenses/${id}/sales-liability`, { method: "POST", headers: { "Idempotency-Key": idempotencyKey() } }),
    onSuccess: async () => { setNotice("Kewajiban BIOP kepada Sales tercatat."); await refresh(); },
  });

  if (!canRead) return <DashboardLoadState loading={false} title="BIOP tidak tersedia untuk role ini" description="Akun ini tidak memiliki akses biop.read pada role aktif." />;
  const loadError = expenses.isError || categories.isError || (canReimburse && accounts.isError);
  const loading = expenses.isLoading || categories.isLoading || (canReimburse && accounts.isLoading);
  if (loading) return <DashboardLoadState loading title="Memuat BIOP" description="Mengambil pengeluaran, kategori aktif, dan rekening sesuai cakupan role." />;
  if (loadError) return <DashboardLoadState loading={false} title="Data BIOP belum dapat dimuat" description="Periksa koneksi API dan cakupan akun, lalu muat ulang daftar BIOP." onRetry={() => { void Promise.all([expenses.refetch(), categories.refetch(), accounts.refetch()]); }} retrying={expenses.isFetching || categories.isFetching || accounts.isFetching} />;

  const mutationError = createCategory.error ?? createExpense.error ?? verify.error ?? reimburse.error ?? liability.error;
  const hasPhoto = expenseDraft.photo;
  return <div className="space-y-4 pb-6">
    <DashboardIntro eyebrow="KEUANGAN · BIOP" title="Biaya Operasional" subtitle="Catat, verifikasi, dan selesaikan BIOP sesuai kategori, rekening dan cakupan cabang." >
      <button type="button" onClick={() => void Promise.all([expenses.refetch(), categories.refetch(), accounts.refetch()])} disabled={expenses.isFetching || categories.isFetching || accounts.isFetching} className="inline-flex items-center gap-2 rounded-xl border border-emerald-700/20 bg-white/80 px-3 py-2 text-sm font-semibold text-emerald-900 hover:bg-emerald-50 disabled:opacity-50 dark:bg-slate-900/70 dark:text-emerald-100"><RefreshCw size={15} className={expenses.isFetching ? "animate-spin" : ""}/> Perbarui</button>
    </DashboardIntro>

    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Metric icon={<ReceiptText size={18}/>} label="Total tercatat" value={money(rows.reduce((sum, row) => sum + row.amountIdr, 0))} tone="emerald" />
      <Metric icon={<RefreshCw size={18}/>} label="Menunggu verifikasi" value={String(pendingCount)} tone="gold" />
      <Metric icon={<Check size={18}/>} label="Terverifikasi" value={String(verifiedCount)} tone="emerald" />
      <Metric icon={<Wallet size={18}/>} label="Belum diselesaikan" value={money(unsettledAmount)} tone="orange" />
    </div>

    {notice ? <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-100">{notice}</p> : null}
    {mutationError ? <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">{mutationError instanceof Error ? mutationError.message : "Tindakan BIOP gagal."}</p> : null}

    {roleCode === "CENTRAL" ? <Panel title="Kategori BIOP · dikelola Pusat">
      <form onSubmit={(event: FormEvent) => { event.preventDefault(); setNotice(""); createCategory.mutate(); }} className="grid gap-3 sm:grid-cols-[.8fr_1.3fr_auto] sm:items-end">
        <label className="grid gap-1 text-sm font-semibold text-slate-700 dark:text-slate-200">Kode kategori<input required maxLength={32} value={categoryDraft.code} onChange={(event) => setCategoryDraft((old) => ({ ...old, code: event.target.value.toLocaleUpperCase("id-ID").replace(/\s+/g, "_") }))} className={inputClass} placeholder="TRANSPORT" /></label>
        <label className="grid gap-1 text-sm font-semibold text-slate-700 dark:text-slate-200">Nama kategori<input required maxLength={120} value={categoryDraft.name} onChange={(event) => setCategoryDraft((old) => ({ ...old, name: event.target.value }))} className={inputClass} placeholder="Transportasi" /></label>
        <button disabled={!categoryDraft.code.trim() || !categoryDraft.name.trim() || createCategory.isPending} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white shadow hover:bg-emerald-800 disabled:opacity-50"><Plus size={16}/>{createCategory.isPending ? "Menyimpan…" : "Tambah kategori"}</button>
      </form>
      <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">Kategori yang sudah ada tidak diubah oleh formulir ini; API menolak kode yang duplikat.</p>
    </Panel> : null}

    {canWrite ? <Panel title="Catat BIOP">
      <form onSubmit={(event: FormEvent) => { event.preventDefault(); setNotice(""); createExpense.mutate(expenseDraft); }} className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <label className="grid gap-1 text-sm font-semibold text-slate-700 dark:text-slate-200">Kategori<select required value={expenseDraft.categoryId} onChange={(event) => setExpenseDraft((old) => ({ ...old, categoryId: event.target.value }))} className={inputClass}><option value="">Pilih kategori aktif</option>{activeCategories.map((category) => <option key={category.id} value={category.id}>{category.name} · {category.code}</option>)}</select></label>
        <label className="grid gap-1 text-sm font-semibold text-slate-700 dark:text-slate-200">Nominal (Rp)<input required type="number" min="1" step="1" inputMode="numeric" value={expenseDraft.amountIdr} onChange={(event) => setExpenseDraft((old) => ({ ...old, amountIdr: event.target.value }))} className={inputClass} placeholder="Contoh: 25000" /></label>
        <label className="grid gap-1 text-sm font-semibold text-slate-700 dark:text-slate-200">Tanggal<input required type="date" value={expenseDraft.expenseDate} onChange={(event) => setExpenseDraft((old) => ({ ...old, expenseDate: event.target.value }))} className={inputClass} /></label>
        <label className="grid gap-1 text-sm font-semibold text-slate-700 dark:text-slate-200">Bukti foto (opsional)<span className="flex min-h-11 items-center gap-2 rounded-xl border border-dashed border-emerald-700/30 bg-white/70 px-3 dark:bg-slate-900/50"><ImagePlus size={16} className="shrink-0 text-emerald-700"/><input aria-label="Pilih bukti foto BIOP" type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setExpenseDraft((old) => ({ ...old, photo: event.target.files?.[0] ?? null }))} className="min-w-0 text-xs file:mr-2 file:rounded-lg file:border-0 file:bg-emerald-100 file:px-2 file:py-1 file:text-xs file:font-semibold file:text-emerald-800" /></span>{hasPhoto ? <span className="truncate text-xs font-normal text-slate-500">{hasPhoto.name}</span> : null}</label>
        <label className="grid gap-1 text-sm font-semibold text-slate-700 dark:text-slate-200 md:col-span-2 xl:col-span-3">Uraian pengeluaran <span className="text-xs font-normal text-slate-500">Opsional, membantu penelusuran dan rekonsiliasi.</span><input maxLength={500} value={expenseDraft.description} onChange={(event) => setExpenseDraft((old) => ({ ...old, description: event.target.value }))} className={inputClass} placeholder="Contoh: biaya parkir kunjungan pelanggan" /></label>
        <div className="flex items-end"><button disabled={!expenseDraft.categoryId || Number(expenseDraft.amountIdr) <= 0 || !expenseDraft.expenseDate || createExpense.isPending} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-700 to-emerald-600 px-4 py-2.5 text-sm font-bold text-white shadow hover:from-emerald-800 hover:to-emerald-700 disabled:opacity-50"><Plus size={16}/>{createExpense.isPending ? "Menyimpan…" : "Simpan BIOP"}</button></div>
      </form>
      <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">Pencatatan membuat status menunggu verifikasi. Foto diunggah melalui layanan file Niaga Kita; pengeluaran tetap memakai alur BIOP canonical.</p>
    </Panel> : null}

    <Panel title="Daftar BIOP dan penyelesaian">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <p className="text-sm text-slate-500 dark:text-slate-400">{filteredRows.length} dari {rows.length} data · cakupan mengikuti role aktif.</p>
        <label className="grid gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">Cari BIOP<input value={search} onChange={(event) => setSearch(event.target.value)} className={`${inputClass} min-w-64`} placeholder="Cabang, kategori, tanggal, uraian…" /></label>
      </div>
      {filteredRows.length === 0 ? <div className="rounded-2xl border border-dashed border-emerald-800/20 bg-white/40 px-5 py-12 text-center dark:bg-slate-950/20"><Wallet size={30} className="mx-auto text-emerald-700/60"/><h3 className="mt-2 font-bold text-slate-800 dark:text-white">{search ? "BIOP tidak ditemukan" : "Belum ada catatan BIOP"}</h3><p className="mt-1 text-sm text-slate-500">{search ? "Ubah kata pencarian untuk melihat data lain." : "BIOP baru akan muncul setelah dicatat dalam cakupan akun."}</p></div> : <div className="grid gap-3 xl:grid-cols-2">
        {filteredRows.map((row) => {
          const unsettled = row.status === "verified" && row.settlementDisposition === "unsettled";
          const eligibleAccounts = activeAccounts.filter((account) => account.branchId === row.branchId);
          const accountId = accountChoice[row.id] ?? eligibleAccounts[0]?.id ?? "";
          const sameDay = dateKey(row.expenseDate) === todayJakarta();
          return <article key={row.id} className="rounded-2xl border border-emerald-900/10 bg-white/80 p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md dark:border-slate-700 dark:bg-slate-900/55">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-3"><span className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl ${row.status === "pending" ? "bg-amber-100 text-amber-800 dark:bg-amber-400/15 dark:text-amber-200" : "bg-emerald-100 text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-200"}`}><ReceiptText size={19}/></span><div className="min-w-0"><p className="text-xs font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">{row.categoryCode} · {row.categoryName}</p><h3 className="mt-0.5 truncate text-lg font-extrabold text-slate-900 dark:text-white">{money(row.amountIdr)}</h3><p className="text-xs text-slate-500 dark:text-slate-400">{dateLabel(row.expenseDate)} · {row.branchCode} · {row.branchName}</p></div></div>
              <div className="flex flex-wrap gap-1.5"><Badge tone={row.status === "verified" ? "green" : "amber"}>{row.status === "verified" ? "Terverifikasi" : "Menunggu"}</Badge><Badge tone={row.settlementDisposition === "unsettled" ? "slate" : "blue"}>{dispositionLabel(row.settlementDisposition)}</Badge></div>
            </div>
            {row.description ? <p className="mt-3 rounded-xl bg-emerald-50/70 px-3 py-2 text-sm text-slate-700 dark:bg-slate-800 dark:text-slate-200">{row.description}</p> : <p className="mt-3 text-xs italic text-slate-400">Tidak ada uraian.</p>}
            {row.photoFileId ? <BiopPhoto fileId={row.photoFileId}/> : null}
            {row.salesLiabilityIdr > 0 ? <p className="mt-2 flex items-center gap-2 text-sm font-semibold text-orange-800 dark:text-orange-200"><Banknote size={16}/> Kewajiban kepada Sales: {money(row.salesLiabilityIdr)}</p> : null}
            <div className="mt-4 flex flex-wrap items-end gap-2 border-t border-slate-200/70 pt-3 dark:border-slate-700">
              {canVerify && row.status === "pending" ? <button type="button" disabled={verify.isPending} onClick={() => { setNotice(""); verify.mutate(row.id); }} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-emerald-700 px-3 py-2 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-50 dark:shadow-emerald-950/40"><Check size={16}/>{verify.isPending ? "Memproses…" : "Verifikasi"}</button> : null}
              {canReimburse && unsettled && sameDay ? <div className="flex min-w-64 flex-1 flex-wrap items-end gap-2"><label className="grid min-w-52 flex-1 gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">Rekening Cabang<select value={accountId} onChange={(event) => setAccountChoice((old) => ({ ...old, [row.id]: event.target.value }))} className={inputClass}><option value="">Pilih rekening aktif</option>{eligibleAccounts.map((account) => <option key={account.id} value={account.id}>{account.name} · {account.accountType} · saldo {money(account.balanceIdr)}</option>)}</select></label><button type="button" disabled={!accountId || reimburse.isPending} onClick={() => { setNotice(""); reimburse.mutate({ id: row.id, accountId }); }} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-amber-600 px-3 py-2 text-sm font-bold text-white hover:bg-amber-700 disabled:opacity-50"><Banknote size={16}/>Reimburse</button></div> : null}
              {canReimburse && unsettled && !sameDay ? <p className="text-xs text-slate-500">Reimbursement Admin hanya dapat dicatat pada tanggal BIOP; untuk tanggal sebelumnya, gunakan kewajiban Sales bila memenuhi ketentuan.</p> : null}
              {roleCode === "BRANCH_ADMIN" && unsettled && row.recordedBySales ? <button type="button" disabled={liability.isPending} onClick={() => { setNotice(""); liability.mutate(row.id); }} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-orange-500/40 bg-orange-50 px-3 py-2 text-sm font-bold text-orange-900 hover:bg-orange-100 disabled:opacity-50 dark:bg-orange-950/25 dark:text-orange-100"><Banknote size={16}/>Catat kewajiban Sales</button> : null}
              {canReimburse && unsettled && !eligibleAccounts.length ? <p className="text-xs text-amber-700 dark:text-amber-300">Belum ada rekening aktif untuk Cabang {row.branchCode}.</p> : null}
              {row.status === "verified" && row.settlementDisposition !== "unsettled" ? <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300">Penyelesaian sudah tercatat; tidak dapat dihitung dua kali.</p> : null}
            </div>
          </article>;
        })}
      </div>}
    </Panel>
  </div>;
}

function Metric({ icon, label, value, tone }: { icon: React.ReactNode; label: string; value: string; tone: "emerald" | "gold" | "orange" }) {
  const palette = tone === "gold" ? "border-amber-400/50 text-amber-800 dark:text-amber-200" : tone === "orange" ? "border-orange-400/50 text-orange-800 dark:text-orange-200" : "border-emerald-500/40 text-emerald-800 dark:text-emerald-200";
  return <div className={`nka-glass rounded-2xl border-l-4 p-4 ${palette}`}><div className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-300">{icon}{label}</div><p className="mt-2 truncate text-lg font-extrabold tabular-nums text-slate-900 dark:text-white">{value}</p></div>;
}

function Badge({ tone, children }: { tone: "green" | "amber" | "slate" | "blue"; children: string }) {
  const palette = { green: "bg-emerald-100 text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-200", amber: "bg-amber-100 text-amber-800 dark:bg-amber-400/15 dark:text-amber-200", slate: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200", blue: "bg-sky-100 text-sky-800 dark:bg-sky-400/15 dark:text-sky-200" };
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-bold ${palette[tone]}`}>{children}</span>;
}

function BiopPhoto({ fileId }: { fileId: string }) {
  const [url, setUrl] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    let objectUrl = "";
    const token = getToken();
    void fetch(`${API_BASE}/api/v1/files/${encodeURIComponent(fileId)}/download`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
      .then((response) => { if (!response.ok) throw new Error("Foto tidak tersedia"); return response.blob(); })
      .then((blob) => { if (!live) return; objectUrl = URL.createObjectURL(blob); setUrl(objectUrl); })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [fileId]);
  if (failed) return <p className="mt-2 text-xs text-slate-500">Bukti foto tidak dapat dimuat.</p>;
  return url ? <a href={url} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-2 rounded-lg border border-emerald-700/20 px-2 py-1 text-xs font-semibold text-emerald-800 dark:text-emerald-200"><img src={url} alt="Bukti BIOP" className="h-12 w-12 rounded-md object-cover"/>Lihat bukti foto</a> : <p className="mt-2 text-xs text-slate-500">Memuat bukti foto…</p>;
}

function dispositionLabel(value: string) {
  return value === "reimbursed" ? "Sudah direimburse" : value === "sales_liability" ? "Kewajiban ke Sales" : "Belum diselesaikan";
}
