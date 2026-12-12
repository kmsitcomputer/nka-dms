import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "../lib/api";

type Balance = { id?: string; branchId: string; branchCode: string; productId: string; sku: string; name: string; qtyPcs: number; display?: { cartons?: number; pcs?: number } };
type Product = { id: string; sku: string; name: string; pcsPerCarton: number; isActive: boolean };
type Movement = { id: string; branchId: string; productId: string; qtyPcs: number; movementType: string; createdAt: string };
type Opname = { id: string; branchId: string; status: "draft" | "submitted" | "confirmed"; opnameDate: string };
type OpnameLine = { productId: string; physicalQtyPcs: string; manifestCarryQtyPcs: string };
const fmt = (n: number) => new Intl.NumberFormat("id-ID").format(n);

export function InventoryPage({ roleCode }: { roleCode: string }) {
  const qc = useQueryClient();
  const canManage = ["BRANCH_OWNER", "BRANCH_ADMIN", "WAREHOUSE"].includes(roleCode);
  const balances = useQuery({ queryKey: ["inventory-balances"], queryFn: () => apiFetch<Balance[]>("/api/v1/inventory/balances") });
  const products = useQuery({ queryKey: ["inventory-products"], queryFn: () => apiFetch<Product[]>("/api/v1/products"), enabled: canManage });
  const movements = useQuery({ queryKey: ["inventory-movements"], queryFn: () => apiFetch<Movement[]>("/api/v1/inventory/movements") });
  const opnames = useQuery({ queryKey: ["stock-opnames"], queryFn: () => apiFetch<Opname[]>("/api/v1/stock-opnames"), enabled: canManage });
  const [productId, setProductId] = useState("");
  const [cartons, setCartons] = useState("0");
  const [pcs, setPcs] = useState("");
  const [direction, setDirection] = useState<"in" | "out">("in");
  const [reason, setReason] = useState("");
  const [notice, setNotice] = useState("");
  const [opnameDate, setOpnameDate] = useState(new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }));
  const [opnameLines, setOpnameLines] = useState<OpnameLine[]>([{ productId: "", physicalQtyPcs: "", manifestCarryQtyPcs: "0" }]);
  const [opnameMessage, setOpnameMessage] = useState("");
  const selectedProduct = (products.data ?? []).find((p) => p.id === productId);
  const totalQtyPCS = useMemo(() => Number(cartons || 0) * (selectedProduct?.pcsPerCarton ?? 0) + Number(pcs || 0), [cartons, pcs, selectedProduct]);
  const submit = useMutation({
    mutationFn: async () => {
      if (!selectedProduct || !Number.isSafeInteger(totalQtyPCS) || totalQtyPCS <= 0) throw new Error("Pilih produk dan isi jumlah karton/PCS lebih dari nol.");
      if (!reason.trim()) throw new Error("Alasan penyesuaian stok wajib diisi.");
      const adjustment = await apiFetch<{ id: string }>("/api/v1/stock-adjustments", { method: "POST", body: JSON.stringify({ productId, qtyPcs: direction === "in" ? totalQtyPCS : -totalQtyPCS, reason: reason.trim(), adjustmentType: direction === "in" ? "increase" : "decrease" }) });
      await apiFetch(`/api/v1/stock-adjustments/${adjustment.id}/confirm`, { method: "POST", body: "{}" });
      return "Penyesuaian stok dikonfirmasi.";
    },
    onSuccess: async (message) => { setNotice(message); setCartons("0"); setPcs(""); setReason(""); await Promise.all([qc.invalidateQueries({ queryKey: ["inventory-balances"] }), qc.invalidateQueries({ queryKey: ["inventory-movements"] })]); },
  });
  const submitForm = (event: React.FormEvent) => { event.preventDefault(); setNotice(""); submit.mutate(); };
  const productList = products.data?.filter((p) => p.isActive) ?? [];
  const totalStock = (balances.data ?? []).reduce((sum, row) => sum + row.qtyPcs, 0);
  const opnameCreate = useMutation({
    mutationFn: async () => {
      const ids = opnameLines.map((line) => line.productId);
      if (!opnameDate || !ids.length || ids.some((id) => !id) || new Set(ids).size !== ids.length) throw new Error("Tanggal dan setiap SKU harus diisi tanpa duplikasi.");
      const items = opnameLines.map((line) => {
        const physicalQtyPCS = Number(line.physicalQtyPcs);
        const manifestCarryQtyPCS = Number(line.manifestCarryQtyPcs);
        if (!Number.isSafeInteger(physicalQtyPCS) || physicalQtyPCS < 0 || !Number.isSafeInteger(manifestCarryQtyPCS) || manifestCarryQtyPCS < 0) throw new Error("Jumlah hitung fisik dan barang dibawa Sales harus bilangan PCS nol atau lebih.");
        return { productId: line.productId, physicalQtyPcs: physicalQtyPCS, manifestCarryQtyPcs: manifestCarryQtyPCS };
      });
      const created = await apiFetch<{ id: string }>("/api/v1/stock-opnames", { method: "POST", body: JSON.stringify({ opnameDate, items }) });
      await apiFetch(`/api/v1/stock-opnames/${created.id}/submit`, { method: "POST", body: "{}" });
      return "Opname dikirim untuk konfirmasi.";
    },
    onSuccess: async (message) => { setOpnameMessage(message); setOpnameLines([{ productId: "", physicalQtyPcs: "", manifestCarryQtyPcs: "0" }]); await opnames.refetch(); },
    onError: (error) => setOpnameMessage(error instanceof Error ? error.message : "Opname gagal diproses."),
  });
  const opnameAction = useMutation({
    mutationFn: async ({ opname, action }: { opname: Opname; action: "submit" | "confirm" }) => {
      await apiFetch(`/api/v1/stock-opnames/${opname.id}/${action}`, { method: "POST", body: "{}" });
      return action === "confirm" ? "Opname dikonfirmasi; saldo stok dan mutasi diperbarui." : "Opname dikirim untuk konfirmasi.";
    },
    onSuccess: async (message) => { setOpnameMessage(message); await Promise.all([opnames.refetch(), balances.refetch(), movements.refetch()]); },
    onError: (error) => setOpnameMessage(error instanceof Error ? error.message : "Aksi opname gagal."),
  });

  return <div className="space-y-4">
    <section className="overflow-hidden rounded-2xl border border-emerald-900/10 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-950">
      <div className="bg-gradient-to-r from-emerald-950 via-emerald-800 to-emerald-700 px-6 py-6 text-white"><p className="text-xs font-extrabold uppercase tracking-[.18em] text-amber-300">Operasional gudang · {roleCode === "CENTRAL" ? "Pusat" : "Cabang"}</p><h2 className="mt-2 text-2xl font-black">Manajemen stok</h2><p className="mt-2 text-sm text-emerald-50/85">Pantau saldo dan mutasi, lalu catat penambahan atau pengurangan stok melalui ledger persediaan.</p></div>
      <div className="grid gap-3 p-4 sm:grid-cols-3"><div className="rounded-xl bg-emerald-50 p-4 dark:bg-emerald-950/40"><p className="text-xs font-bold uppercase text-slate-500">Baris saldo</p><p className="mt-1 text-2xl font-black text-emerald-800">{fmt(balances.data?.length ?? 0)}</p></div><div className="rounded-xl bg-amber-50 p-4 dark:bg-amber-950/30"><p className="text-xs font-bold uppercase text-slate-500">Total stok tercatat</p><p className="mt-1 text-2xl font-black text-amber-800">{fmt(totalStock)} PCS</p></div><div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-900"><p className="text-xs font-bold uppercase text-slate-500">Cakupan</p><p className="mt-1 text-sm font-extrabold">{roleCode === "CENTRAL" ? "Semua cabang" : "Cabang akun aktif"}</p></div></div>
    </section>
    {canManage ? <section className="rounded-2xl border border-emerald-900/10 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-950"><div className="mb-4"><h3 className="text-lg font-black text-emerald-950 dark:text-emerald-100">Catat pergerakan stok</h3><p className="text-sm text-slate-500">Jumlah karton memakai konversi SKU; perubahan disimpan melalui API stok kanonis.</p></div>
      <form onSubmit={submitForm} className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <label className="grid gap-1 text-xs font-bold text-slate-600 dark:text-slate-300">Produk<select required value={productId} onChange={(e) => setProductId(e.target.value)} className="min-h-11 rounded-xl border border-emerald-800/20 bg-white px-3 text-sm dark:bg-slate-900"><option value="">Pilih SKU…</option>{productList.map((p) => <option key={p.id} value={p.id}>{p.sku} · {p.name}</option>)}</select></label>
        <label className="grid gap-1 text-xs font-bold text-slate-600 dark:text-slate-300">Arah penyesuaian<select value={direction} onChange={(e) => setDirection(e.target.value as "in" | "out")} className="min-h-11 rounded-xl border border-emerald-800/20 bg-white px-3 text-sm dark:bg-slate-900"><option value="in">Tambah stok</option><option value="out">Kurangi stok</option></select></label>
        <label className="grid gap-1 text-xs font-bold text-slate-600 dark:text-slate-300">Jumlah karton<input type="number" min="0" step="1" value={cartons} onChange={(e) => setCartons(e.target.value)} className="min-h-11 rounded-xl border border-emerald-800/20 bg-white px-3 text-sm dark:bg-slate-900" /></label>
        <label className="grid gap-1 text-xs font-bold text-slate-600 dark:text-slate-300">PCS lepas<input type="number" min="0" step="1" value={pcs} onChange={(e) => setPcs(e.target.value)} className="min-h-11 rounded-xl border border-emerald-800/20 bg-white px-3 text-sm dark:bg-slate-900" /></label>
        <label className="grid gap-1 text-xs font-bold text-slate-600 dark:text-slate-300 md:col-span-2">Alasan penyesuaian<input required value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Contoh: hasil hitung fisik" className="min-h-11 rounded-xl border border-emerald-800/20 bg-white px-3 text-sm dark:bg-slate-900" /></label>
        <div className="flex flex-wrap items-end gap-3 md:col-span-2 xl:col-span-4"><p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-extrabold text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-100">Konversi {selectedProduct ? `${selectedProduct.pcsPerCarton} PCS/karton` : "—"} · jumlah {fmt(Number.isSafeInteger(totalQtyPCS) ? totalQtyPCS : 0)} PCS</p><button type="submit" disabled={submit.isPending || !productId} className="min-h-11 rounded-xl bg-emerald-700 px-5 py-3 text-sm font-extrabold text-white disabled:opacity-50">{submit.isPending ? "Menyimpan…" : "Simpan penyesuaian stok"}</button></div>
      </form>
      {submit.error ? <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">{submit.error.message}</p> : null}{notice ? <p role="status" className="mt-3 rounded-xl bg-emerald-50 p-3 text-sm font-bold text-emerald-800">{notice}</p> : null}
    </section> : null}
    {canManage ? <section className="rounded-2xl border border-emerald-900/10 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-950">
      <div className="mb-4"><p className="text-xs font-extrabold uppercase tracking-widest text-amber-700">Rekonsiliasi fisik</p><h3 className="text-lg font-black text-emerald-950 dark:text-emerald-100">Stok Opname</h3><p className="text-sm text-slate-500">Catat PCS hasil hitung dan PCS yang masih dibawa Sales. Selisih baru masuk ke ledger setelah opname dikonfirmasi.</p></div>
      <form onSubmit={(event) => { event.preventDefault(); setOpnameMessage(""); opnameCreate.mutate(); }} className="space-y-4">
        <label className="grid max-w-xs gap-1 text-xs font-bold text-slate-600 dark:text-slate-300">Tanggal opname<input required type="date" value={opnameDate} onChange={(event) => setOpnameDate(event.target.value)} className="min-h-11 rounded-xl border border-emerald-800/20 bg-white px-3 text-sm dark:bg-slate-900" /></label>
        <div className="space-y-3">{opnameLines.map((line, index) => {
          const itemProduct = productList.find((product) => product.id === line.productId);
          return <div key={index} className="grid gap-3 rounded-xl border border-emerald-900/10 bg-emerald-50/40 p-3 dark:border-slate-700 dark:bg-slate-900 sm:grid-cols-2 xl:grid-cols-4">
            <label className="grid gap-1 text-xs font-bold text-slate-600 dark:text-slate-300 sm:col-span-2">Produk<select required value={line.productId} onChange={(event) => setOpnameLines((old) => old.map((row, i) => i === index ? { ...row, productId: event.target.value } : row))} className="min-h-11 rounded-xl border border-emerald-800/20 bg-white px-3 text-sm dark:bg-slate-950"><option value="">Pilih SKU…</option>{productList.map((product) => <option key={product.id} value={product.id}>{product.sku} · {product.name}</option>)}</select>{itemProduct ? <span className="text-[11px] font-medium text-slate-500">{itemProduct.pcsPerCarton} PCS per karton</span> : null}</label>
            <label className="grid gap-1 text-xs font-bold text-slate-600 dark:text-slate-300">Hasil hitung fisik (PCS)<input required type="number" min="0" step="1" value={line.physicalQtyPcs} onChange={(event) => setOpnameLines((old) => old.map((row, i) => i === index ? { ...row, physicalQtyPcs: event.target.value } : row))} className="min-h-11 rounded-xl border border-emerald-800/20 bg-white px-3 text-sm dark:bg-slate-950" /></label>
            <div className="flex items-end gap-2"><label className="grid flex-1 gap-1 text-xs font-bold text-slate-600 dark:text-slate-300">Terbawa Sales (PCS)<input required type="number" min="0" step="1" value={line.manifestCarryQtyPcs} onChange={(event) => setOpnameLines((old) => old.map((row, i) => i === index ? { ...row, manifestCarryQtyPcs: event.target.value } : row))} className="min-h-11 rounded-xl border border-emerald-800/20 bg-white px-3 text-sm dark:bg-slate-950" /></label><button type="button" disabled={opnameLines.length === 1} onClick={() => setOpnameLines((old) => old.filter((_, i) => i !== index))} className="min-h-11 rounded-xl border border-rose-200 px-3 text-sm font-bold text-rose-700 disabled:opacity-40" aria-label={`Hapus SKU baris ${index + 1}`}>Hapus</button></div>
          </div>;
        })}</div>
        <div className="flex flex-wrap gap-2"><button type="button" onClick={() => setOpnameLines((old) => [...old, { productId: "", physicalQtyPcs: "", manifestCarryQtyPcs: "0" }])} className="min-h-11 rounded-xl border border-emerald-800/20 px-4 text-sm font-bold text-emerald-800 dark:text-emerald-200">Tambah SKU</button><button type="submit" disabled={opnameCreate.isPending || opnameAction.isPending || !productList.length} className="min-h-11 rounded-xl bg-emerald-700 px-5 text-sm font-extrabold text-white disabled:opacity-50">{opnameCreate.isPending ? "Mengirim…" : "Simpan & kirim opname"}</button></div>
      </form>
      {opnameMessage ? <p role={opnameCreate.isError || opnameAction.isError ? "alert" : "status"} className="mt-3 rounded-xl bg-emerald-50 p-3 text-sm font-bold text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-100">{opnameMessage}</p> : null}
      <div className="mt-5 space-y-2"><div className="flex items-center justify-between"><h4 className="font-extrabold text-emerald-950 dark:text-emerald-100">Riwayat opname</h4><button type="button" onClick={() => void opnames.refetch()} className="rounded-lg border px-3 py-2 text-xs font-bold">Muat ulang</button></div>{opnames.isError ? <p role="alert" className="text-sm text-rose-700">{opnames.error.message}</p> : null}{(opnames.data ?? []).map((opname) => <article key={opname.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-900/10 p-3 dark:border-slate-700"><div><p className="font-bold">Opname · {new Date(`${opname.opnameDate}T00:00:00`).toLocaleDateString("id-ID")}</p><p className="text-xs text-slate-500">Status: {opname.status === "submitted" ? "Menunggu konfirmasi" : opname.status === "confirmed" ? "Terkonfirmasi" : "Draft"}</p></div>{opname.status !== "confirmed" ? <button type="button" disabled={opnameAction.isPending} onClick={() => opnameAction.mutate({ opname, action: opname.status === "draft" ? "submit" : "confirm" })} className="min-h-10 rounded-lg bg-amber-500 px-4 text-xs font-extrabold text-emerald-950 disabled:opacity-50">{opname.status === "draft" ? "Kirim untuk konfirmasi" : "Konfirmasi opname"}</button> : null}</article>)}{!opnames.isLoading && !opnames.data?.length ? <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-500 dark:bg-slate-900">Belum ada pencatatan opname.</p> : null}</div>
    </section> : null}
    <section className="rounded-2xl border border-emerald-900/10 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-950"><div className="mb-4 flex items-end justify-between gap-3"><div><h3 className="text-lg font-black text-emerald-950 dark:text-emerald-100">Saldo per produk</h3><p className="text-sm text-slate-500">{balances.isLoading ? "Memuat…" : `${fmt(balances.data?.length ?? 0)} baris saldo`}</p></div><button type="button" onClick={() => void balances.refetch()} className="rounded-lg border px-3 py-2 text-sm">Muat ulang</button></div>{balances.error ? <p role="alert" className="text-sm text-red-700">{balances.error.message}</p> : null}<div className="overflow-auto rounded-xl border"><table className="w-full text-sm"><thead><tr className="bg-emerald-900/[.04] text-left dark:bg-white/[.04]"><th className="px-3 py-2">Cabang</th><th className="px-3 py-2">SKU</th><th className="px-3 py-2">Produk</th><th className="px-3 py-2">Stok</th><th className="px-3 py-2">Jumlah kemasan</th></tr></thead><tbody>{(balances.data ?? []).map((row, i) => <tr key={`${row.branchId}-${row.productId}-${i}`} className="border-t"><td className="px-3 py-2">{row.branchCode}</td><td className="px-3 py-2 font-mono">{row.sku}</td><td className="px-3 py-2">{row.name}</td><td className="px-3 py-2 font-bold">{fmt(row.qtyPcs)} PCS</td><td className="px-3 py-2">{fmt(row.display?.cartons ?? 0)} karton · {fmt(row.display?.pcs ?? 0)} PCS</td></tr>)}</tbody></table></div></section>
    <section className="rounded-2xl border border-emerald-900/10 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-950"><h3 className="mb-3 text-lg font-black text-emerald-950 dark:text-emerald-100">Mutasi terakhir</h3><div className="grid gap-2 md:grid-cols-2">{(movements.data ?? []).slice(0,12).map((m) => <article key={m.id} className="flex items-center justify-between rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-900"><div><p className="font-bold">{m.movementType.replaceAll("_", " ")}</p><p className="text-xs text-slate-500">{new Date(m.createdAt).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })}</p></div><strong className={m.qtyPcs < 0 ? "text-rose-700" : "text-emerald-800"}>{m.qtyPcs > 0 ? "+" : ""}{fmt(m.qtyPcs)} PCS</strong></article>)}</div>{!movements.isLoading && !movements.data?.length ? <p className="text-sm text-slate-500">Belum ada mutasi stok.</p> : null}</section>
  </div>;
}
