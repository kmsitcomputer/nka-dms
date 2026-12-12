import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, CheckCircle2, ClipboardCheck, PackagePlus, RefreshCw, Truck } from "lucide-react";
import { apiFetch } from "../lib/api";

type Supplier = { id: string; code: string; name: string; phone: string | null; isActive: boolean };
type Branch = { id: string; code: string; name: string; isActive: boolean };
type Product = { id: string; sku: string; name: string; pcsPerCarton: number; isActive: boolean };
type ReceiptItem = { productId: string; qtyPcs: number; sku: string; name: string };
type Receipt = { id: string; receiptNumber: string; status: string; receivedAt: string; branchId: string; branchCode: string; supplierId: string; supplierName: string; items: ReceiptItem[] };
type DraftItem = { productId: string; cartons: string; pcs: string };
const fmt = (n: number) => new Intl.NumberFormat("id-ID").format(n);

export function SupplierReceivingPage({ roleCode, branchId }: { roleCode: string; branchId: string | null }) {
  const qc = useQueryClient();
  const central = roleCode === "CENTRAL";
  const suppliers = useQuery({ queryKey: ["suppliers"], queryFn: () => apiFetch<Supplier[]>("/api/v1/suppliers") });
  const products = useQuery({ queryKey: ["receiving-products"], queryFn: () => apiFetch<Product[]>("/api/v1/products") });
  const receipts = useQuery({ queryKey: ["goods-receipts"], queryFn: () => apiFetch<Receipt[]>("/api/v1/goods-receipts") });
  const branches = useQuery({ queryKey: ["receiving-branches"], queryFn: () => apiFetch<Branch[]>("/api/v1/branches"), enabled: central });
  const [supplierDraft, setSupplierDraft] = useState({ code: "", name: "", phone: "" });
  const [supplierId, setSupplierId] = useState("");
  const [selectedBranchId, setSelectedBranchId] = useState("");
  const [items, setItems] = useState<DraftItem[]>([{ productId: "", cartons: "0", pcs: "" }]);
  const [message, setMessage] = useState("");
  const activeProducts = products.data?.filter((product) => product.isActive) ?? [];
  const availableBranches = branches.data?.filter((branch) => branch.isActive) ?? [];
  const refresh = async () => Promise.all([suppliers.refetch(), receipts.refetch(), qc.invalidateQueries({ queryKey: ["inventory-balances"] }), qc.invalidateQueries({ queryKey: ["inventory-movements"] })]);
  const createSupplier = useMutation({
    mutationFn: () => {
      const body = { code: supplierDraft.code.trim(), name: supplierDraft.name.trim(), phone: supplierDraft.phone.trim() };
      if (!body.code || !body.name) throw new Error("Kode dan nama supplier wajib diisi.");
      return apiFetch<{ id: string }>("/api/v1/suppliers", { method: "POST", body: JSON.stringify(body) });
    },
    onSuccess: async (created) => { setMessage("Supplier berhasil ditambahkan."); setSupplierId(created.id); setSupplierDraft({ code: "", name: "", phone: "" }); await suppliers.refetch(); },
    onError: (error) => setMessage(error instanceof Error ? error.message : "Supplier gagal ditambahkan."),
  });
  const createReceipt = useMutation({
    mutationFn: async () => {
      const branchForReceipt = central ? selectedBranchId : branchId;
      if (!supplierId || !branchForReceipt) throw new Error("Pilih supplier dan cabang penerima.");
      const mapped = items.map((item) => {
        const product = activeProducts.find((row) => row.id === item.productId);
        const cartons = Number(item.cartons || 0);
        const pcs = Number(item.pcs || 0);
        const qtyPcs = cartons * (product?.pcsPerCarton ?? 0) + pcs;
        if (!product || !Number.isSafeInteger(cartons) || cartons < 0 || !Number.isSafeInteger(pcs) || pcs < 0 || !Number.isSafeInteger(qtyPcs) || qtyPcs <= 0) throw new Error("Setiap produk harus memiliki jumlah karton/PCS valid lebih dari nol.");
        return { productId: product.id, qtyPcs };
      });
      if (new Set(mapped.map((item) => item.productId)).size !== mapped.length) throw new Error("Produk duplikat. Gabungkan jumlahnya pada satu baris.");
      const created = await apiFetch<{ id: string; receiptNumber: string }>("/api/v1/goods-receipts", { method: "POST", body: JSON.stringify({ supplierId, branchId: branchForReceipt, items: mapped }) });
      return created.receiptNumber;
    },
    onSuccess: async (receiptNumber) => { setMessage(`Penerimaan ${receiptNumber} dicatat sebagai draft. Periksa rincian barang sebelum konfirmasi.`); setItems([{ productId: "", cartons: "0", pcs: "" }]); await receipts.refetch(); },
    onError: (error) => setMessage(error instanceof Error ? error.message : "Penerimaan barang gagal dicatat."),
  });
  const confirmReceipt = useMutation({
    mutationFn: (receipt: Receipt) => apiFetch(`/api/v1/goods-receipts/${receipt.id}/confirm`, { method: "POST", body: "{}" }),
    onSuccess: async (_, receipt) => { setMessage(`Penerimaan ${receipt.receiptNumber} dikonfirmasi; saldo stok diperbarui.`); await refresh(); },
    onError: (error) => setMessage(error instanceof Error ? error.message : "Penerimaan gagal dikonfirmasi."),
  });
  const busy = createSupplier.isPending || createReceipt.isPending || confirmReceipt.isPending;

  return <div className="space-y-5">
    <header className="nka-glass overflow-hidden border-t-4 border-t-amber-400"><div className="flex flex-wrap items-center justify-between gap-4 bg-gradient-to-r from-emerald-950 via-emerald-800 to-emerald-700 p-5 text-white sm:p-7"><div className="flex items-center gap-4"><span className="grid h-12 w-12 place-items-center rounded-2xl bg-white/10 text-amber-300"><Truck size={24}/></span><div><p className="text-[10px] font-extrabold uppercase tracking-[.18em] text-amber-300">Pengadaan · {central ? "Pusat" : "Cabang"}</p><h2 className="text-xl font-black">Supplier & Penerimaan Barang</h2><p className="text-sm text-emerald-50/80">Catat kuantitas produk dan konfirmasi penerimaan aktual tanpa nominal pembelian atau HPP.</p></div></div><button type="button" onClick={() => void refresh()} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-white/25 px-4 text-sm font-bold hover:bg-white/10"><RefreshCw size={16}/> Muat ulang</button></div></header>

    {message ? <p role={createSupplier.isError || createReceipt.isError || confirmReceipt.isError ? "alert" : "status"} className="rounded-xl border border-emerald-900/10 bg-white p-4 text-sm font-semibold text-emerald-900 dark:bg-slate-950 dark:text-emerald-100">{message}</p> : null}

    <div className="grid gap-5 xl:grid-cols-[minmax(280px,.8fr)_minmax(0,1.4fr)]">
      <section className="nka-gradient-card space-y-4 p-5 sm:p-6"><div className="flex items-center gap-3"><span className="rounded-xl bg-amber-100 p-3 text-amber-800"><Building2 size={20}/></span><div><h3 className="text-lg font-black text-emerald-950 dark:text-emerald-100">Daftar supplier</h3><p className="text-sm text-slate-500">Master kontak pemasok barang.</p></div></div>
        <form onSubmit={(event) => { event.preventDefault(); setMessage(""); createSupplier.mutate(); }} className="grid gap-3 rounded-xl border border-emerald-900/10 bg-white/70 p-4 dark:border-slate-700 dark:bg-slate-950/50"><label className="grid gap-1 text-xs font-bold">Kode supplier<input required maxLength={40} value={supplierDraft.code} onChange={(event) => setSupplierDraft((old) => ({ ...old, code: event.target.value }))} className="min-h-11 rounded-xl border border-emerald-800/20 bg-white px-3 text-sm dark:bg-slate-900" /></label><label className="grid gap-1 text-xs font-bold">Nama supplier<input required maxLength={160} value={supplierDraft.name} onChange={(event) => setSupplierDraft((old) => ({ ...old, name: event.target.value }))} className="min-h-11 rounded-xl border border-emerald-800/20 bg-white px-3 text-sm dark:bg-slate-900" /></label><label className="grid gap-1 text-xs font-bold">Nomor telepon (opsional)<input type="tel" maxLength={32} value={supplierDraft.phone} onChange={(event) => setSupplierDraft((old) => ({ ...old, phone: event.target.value }))} className="min-h-11 rounded-xl border border-emerald-800/20 bg-white px-3 text-sm dark:bg-slate-900" /></label><button type="submit" disabled={busy} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-extrabold text-white disabled:opacity-50"><PackagePlus size={16}/>{createSupplier.isPending ? "Menyimpan…" : "Tambah supplier"}</button></form>
        <div className="space-y-2">{suppliers.error ? <p role="alert" className="text-sm text-rose-700">{suppliers.error.message}</p> : null}{(suppliers.data ?? []).map((supplier) => <article key={supplier.id} className="flex items-center justify-between gap-3 rounded-xl border border-emerald-900/10 bg-white p-3 dark:border-slate-700 dark:bg-slate-950"><div><p className="font-bold">{supplier.name}</p><p className="text-xs text-slate-500">{supplier.code}{supplier.phone ? ` · ${supplier.phone}` : ""}</p></div><span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${supplier.isActive ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>{supplier.isActive ? "Aktif" : "Nonaktif"}</span></article>)}{!suppliers.isLoading && !suppliers.data?.length ? <p className="rounded-xl bg-white/70 p-4 text-sm text-slate-500 dark:bg-slate-950/50">Belum ada supplier. Tambahkan kontak supplier untuk pencatatan penerimaan.</p> : null}</div>
      </section>

      <section className="nka-glass space-y-4 p-5 sm:p-6"><div className="flex items-center gap-3"><span className="rounded-xl bg-emerald-100 p-3 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-100"><ClipboardCheck size={20}/></span><div><h3 className="text-lg font-black text-emerald-950 dark:text-emerald-100">Penerimaan barang</h3><p className="text-sm text-slate-500">Kuantitas aktual masuk ke saldo setelah dikonfirmasi.</p></div></div>
        <form onSubmit={(event) => { event.preventDefault(); setMessage(""); createReceipt.mutate(); }} className="space-y-3 rounded-xl border border-emerald-900/10 bg-white/70 p-4 dark:border-slate-700 dark:bg-slate-950/50">
          <div className="grid gap-3 sm:grid-cols-2"><label className="grid gap-1 text-xs font-bold">Supplier<select required value={supplierId} onChange={(event) => setSupplierId(event.target.value)} className="min-h-11 rounded-xl border border-emerald-800/20 bg-white px-3 text-sm dark:bg-slate-900"><option value="">Pilih supplier…</option>{suppliers.data?.filter((supplier) => supplier.isActive).map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.code} · {supplier.name}</option>)}</select></label>{central ? <label className="grid gap-1 text-xs font-bold">Cabang penerima<select required value={selectedBranchId} onChange={(event) => setSelectedBranchId(event.target.value)} className="min-h-11 rounded-xl border border-emerald-800/20 bg-white px-3 text-sm dark:bg-slate-900"><option value="">Pilih cabang…</option>{availableBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.code} · {branch.name}</option>)}</select></label> : <div className="grid gap-1 text-xs font-bold">Cabang penerima<div className="flex min-h-11 items-center rounded-xl bg-emerald-50 px-3 text-sm font-semibold text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-100">Cabang akun aktif</div></div>}</div>
          <div className="space-y-3">{items.map((item, index) => { const product = activeProducts.find((row) => row.id === item.productId); const qty = Number(item.cartons || 0) * (product?.pcsPerCarton ?? 0) + Number(item.pcs || 0); return <div key={index} className="grid min-w-0 gap-3 rounded-xl border border-emerald-900/10 bg-white p-3 dark:border-slate-700 dark:bg-slate-900 sm:grid-cols-2 xl:grid-cols-5"><label className="grid min-w-0 gap-1 text-xs font-bold sm:col-span-2">Produk<select required value={item.productId} onChange={(event) => setItems((old) => old.map((row, i) => i === index ? { ...row, productId: event.target.value } : row))} className="min-h-11 rounded-xl border border-emerald-800/20 bg-white px-3 text-sm dark:bg-slate-950"><option value="">Pilih SKU…</option>{activeProducts.map((row) => <option key={row.id} value={row.id}>{row.sku} · {row.name}</option>)}</select>{product ? <span className="text-[11px] font-medium text-slate-500">{product.pcsPerCarton} PCS/karton · total {fmt(qty)} PCS</span> : null}</label><label className="grid gap-1 text-xs font-bold">Karton<input type="number" min="0" step="1" required value={item.cartons} onChange={(event) => setItems((old) => old.map((row, i) => i === index ? { ...row, cartons: event.target.value } : row))} className="min-h-11 rounded-xl border border-emerald-800/20 bg-white px-3 text-sm dark:bg-slate-950" /></label><label className="grid min-w-0 gap-1 text-xs font-bold">PCS<input type="number" min="0" step="1" required value={item.pcs} onChange={(event) => setItems((old) => old.map((row, i) => i === index ? { ...row, pcs: event.target.value } : row))} className="min-h-11 w-full min-w-0 rounded-xl border border-emerald-800/20 bg-white px-3 text-sm dark:bg-slate-950" /></label><button type="button" disabled={items.length === 1} onClick={() => setItems((old) => old.filter((_, i) => i !== index))} className="min-h-11 self-end rounded-xl border border-rose-200 px-3 text-xs font-bold text-rose-700 disabled:opacity-40">Hapus</button></div>; })}</div>
          <div className="flex flex-wrap gap-2"><button type="button" onClick={() => setItems((old) => [...old, { productId: "", cartons: "0", pcs: "" }])} className="min-h-11 rounded-xl border border-emerald-800/20 px-4 text-sm font-bold text-emerald-800 dark:text-emerald-200">Tambah produk</button><button type="submit" disabled={busy || !activeProducts.length || !suppliers.data?.some((supplier) => supplier.isActive)} className="min-h-11 rounded-xl bg-emerald-700 px-5 text-sm font-extrabold text-white disabled:opacity-50">{createReceipt.isPending ? "Mencatat…" : "Catat draft penerimaan"}</button></div>
          <p className="text-xs text-slate-500">Penerimaan hanya mencatat kuantitas PCS/karton. Tidak mencatat harga beli, HPP atau utang supplier.</p>
        </form>
        <div className="space-y-3"><div className="flex items-center justify-between"><h4 className="font-extrabold text-emerald-950 dark:text-emerald-100">Riwayat penerimaan</h4><span className="text-xs text-slate-500">{receipts.data?.length ?? 0} dokumen</span></div>{receipts.error ? <p role="alert" className="text-sm text-rose-700">{receipts.error.message}</p> : null}{(receipts.data ?? []).map((receipt) => <article key={receipt.id} className="rounded-xl border border-emerald-900/10 bg-white p-4 dark:border-slate-700 dark:bg-slate-950"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-black text-emerald-950 dark:text-emerald-100">{receipt.receiptNumber}</p><p className="text-xs text-slate-500">{receipt.supplierName} · {receipt.branchCode} · {new Date(receipt.receivedAt).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })}</p></div>{receipt.status === "confirmed" ? <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800"><CheckCircle2 size={14}/> Dikonfirmasi</span> : <button type="button" disabled={busy} onClick={() => { if (window.confirm(`Konfirmasi seluruh kuantitas pada penerimaan ${receipt.receiptNumber}? Saldo stok akan bertambah.`)) confirmReceipt.mutate(receipt); }} className="min-h-10 rounded-xl bg-amber-500 px-4 text-xs font-extrabold text-emerald-950 disabled:opacity-50">Konfirmasi barang diterima</button>}</div><div className="mt-3 space-y-2">{(receipt.items ?? []).map((item) => <div key={item.productId} className="flex items-center justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2 text-sm dark:bg-slate-900"><span><strong>{item.sku}</strong><span className="ml-2 text-slate-500">{item.name}</span></span><b className="whitespace-nowrap">{fmt(item.qtyPcs)} PCS</b></div>)}</div></article>)}{!receipts.isLoading && !receipts.data?.length ? <p className="rounded-xl bg-white/70 p-4 text-sm text-slate-500 dark:bg-slate-950/50">Belum ada penerimaan barang di cakupan ini.</p> : null}</div>
      </section>
    </div>
  </div>;
}
