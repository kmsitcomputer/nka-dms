import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDownToLine, ArrowUpFromLine, Boxes, CircleCheck, PackagePlus, RefreshCw, Truck } from "lucide-react";
import { apiFetch } from "../lib/api";

type Product = { id: string; sku: string; name: string; pcsPerCarton: number; isActive: boolean };
type Line = { productId: string; qtyPcs: number; sku: string; name: string };
type DistributionRequest = { id: string; requestNumber: string; branchId: string; status: string; createdAt: string; items: Line[] };
type Shipment = { id: string; shipmentNumber: string; requestNumber: string; branchId: string; branchCode: string; status: string; dispatchedAt: string; items: Line[] };
type DraftLine = { productId: string; qtyPcs: string };
const fmt = (n: number) => new Intl.NumberFormat("id-ID").format(n);
const dateTime = (value: string) => new Date(value).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" });

export function DistributionPage({ roleCode }: { roleCode: string }) {
  const qc = useQueryClient();
  const canRequest = ["BRANCH_OWNER", "BRANCH_ADMIN", "WAREHOUSE"].includes(roleCode);
  const canDispatch = roleCode === "CENTRAL";
  const canReceive = ["BRANCH_OWNER", "BRANCH_ADMIN", "WAREHOUSE"].includes(roleCode);
  const products = useQuery({ queryKey: ["distribution-products"], queryFn: () => apiFetch<Product[]>("/api/v1/products") });
  const requests = useQuery({ queryKey: ["distribution-requests"], queryFn: () => apiFetch<DistributionRequest[]>("/api/v1/distribution/requests") });
  const shipments = useQuery({ queryKey: ["distribution-shipments"], queryFn: () => apiFetch<Shipment[]>("/api/v1/distribution/shipments") });
  const [lines, setLines] = useState<DraftLine[]>([{ productId: "", qtyPcs: "" }]);
  const [message, setMessage] = useState("");
  const activeProducts = products.data?.filter((p) => p.isActive) ?? [];
  const refresh = async () => Promise.all([requests.refetch(), shipments.refetch(), qc.invalidateQueries({ queryKey: ["inventory-balances"] }), qc.invalidateQueries({ queryKey: ["inventory-movements"] })]);
  const create = useMutation({
    mutationFn: async () => {
      const productIds = lines.map((line) => line.productId);
      if (productIds.some((id) => !id) || new Set(productIds).size !== productIds.length) throw new Error("Pilih SKU berbeda pada setiap baris.");
      const items = lines.map((line) => ({ productId: line.productId, qtyPcs: Number(line.qtyPcs) }));
      if (items.some((item) => !Number.isSafeInteger(item.qtyPcs) || item.qtyPcs <= 0)) throw new Error("Jumlah permintaan harus bilangan PCS lebih dari nol.");
      return apiFetch<{ id: string; requestNumber: string }>("/api/v1/distribution/requests", { method: "POST", body: JSON.stringify({ items }) });
    },
    onSuccess: async (result) => { setMessage(`Permintaan ${result.requestNumber} berhasil dikirim ke Pusat.`); setLines([{ productId: "", qtyPcs: "" }]); await requests.refetch(); },
    onError: (error) => setMessage(error instanceof Error ? error.message : "Permintaan distribusi gagal."),
  });
  const dispatch = useMutation({
    mutationFn: (request: DistributionRequest) => apiFetch("/api/v1/distribution/shipments/dispatch", { method: "POST", body: JSON.stringify({ requestId: request.id, items: request.items.map(({ productId, qtyPcs }) => ({ productId, qtyPcs })) }) }),
    onSuccess: async (_, request) => { setMessage(`Permintaan ${request.requestNumber} dikirim dengan SKU dan jumlah yang diminta.`); await refresh(); },
    onError: (error) => setMessage(error instanceof Error ? error.message : "Pengiriman gagal diproses."),
  });
  const receive = useMutation({
    mutationFn: (shipment: Shipment) => apiFetch(`/api/v1/distribution/shipments/${shipment.id}/receive`, { method: "POST", body: "{}" }),
    onSuccess: async (_, shipment) => { setMessage(`Pengiriman ${shipment.shipmentNumber} diterima dan saldo Cabang diperbarui.`); await refresh(); },
    onError: (error) => setMessage(error instanceof Error ? error.message : "Penerimaan pengiriman gagal."),
  });
  const pending = [create, dispatch, receive].some((mutation) => mutation.isPending);

  return <div className="space-y-5">
    <header className="nka-glass overflow-hidden border-t-4 border-t-amber-400">
      <div className="flex flex-wrap items-center justify-between gap-4 bg-gradient-to-r from-emerald-950 via-emerald-800 to-emerald-700 p-5 text-white sm:p-7">
        <div className="flex items-center gap-4"><span className="grid h-12 w-12 place-items-center rounded-2xl bg-white/10 text-amber-300"><Truck size={24}/></span><div><p className="text-[10px] font-extrabold uppercase tracking-[.18em] text-amber-300">Rantai pasok · {canDispatch ? "Pusat" : "Cabang"}</p><h2 className="text-xl font-black">Distribusi stok</h2><p className="text-sm text-emerald-50/80">Permintaan Cabang, pengiriman Pusat, dan penerimaan stok pada Cabang.</p></div></div>
        <button type="button" onClick={() => void refresh()} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-white/25 px-4 text-sm font-bold hover:bg-white/10"><RefreshCw size={16}/> Muat ulang</button>
      </div>
    </header>

    {canRequest ? <section className="nka-gradient-card space-y-4 p-5 sm:p-6">
      <div className="flex items-start gap-3"><span className="rounded-xl bg-emerald-100 p-3 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-100"><PackagePlus size={20}/></span><div><h3 className="text-lg font-black text-emerald-950 dark:text-emerald-100">Ajukan kebutuhan stok</h3><p className="text-sm text-slate-600 dark:text-slate-300">Masukkan jumlah PCS yang dibutuhkan. Permintaan akan tampil pada daftar kerja Pusat.</p></div></div>
      <form onSubmit={(event) => { event.preventDefault(); setMessage(""); create.mutate(); }} className="space-y-3">
        {lines.map((line, index) => { const product = activeProducts.find((item) => item.id === line.productId); return <div key={index} className="grid gap-3 rounded-xl border border-emerald-900/10 bg-white/70 p-3 dark:border-slate-700 dark:bg-slate-950/50 sm:grid-cols-[minmax(0,2fr)_minmax(120px,1fr)_auto]">
          <label className="grid gap-1 text-xs font-bold text-slate-700 dark:text-slate-200">Produk<select required value={line.productId} onChange={(event) => setLines((old) => old.map((row, i) => i === index ? { ...row, productId: event.target.value } : row))} className="min-h-11 rounded-xl border border-emerald-800/20 bg-white px-3 text-sm dark:bg-slate-900"><option value="">Pilih SKU…</option>{activeProducts.map((item) => <option key={item.id} value={item.id}>{item.sku} · {item.name}</option>)}</select>{product ? <span className="text-[11px] font-medium text-slate-500">{product.pcsPerCarton} PCS per karton</span> : null}</label>
          <label className="grid gap-1 text-xs font-bold text-slate-700 dark:text-slate-200">Jumlah dibutuhkan (PCS)<input required type="number" min="1" step="1" value={line.qtyPcs} onChange={(event) => setLines((old) => old.map((row, i) => i === index ? { ...row, qtyPcs: event.target.value } : row))} className="min-h-11 rounded-xl border border-emerald-800/20 bg-white px-3 text-sm dark:bg-slate-900" /></label>
          <button type="button" disabled={lines.length === 1} onClick={() => setLines((old) => old.filter((_, i) => i !== index))} className="self-end rounded-xl border border-rose-200 px-4 py-3 text-xs font-bold text-rose-700 disabled:opacity-40">Hapus</button>
        </div>; })}
        <div className="flex flex-wrap gap-2"><button type="button" onClick={() => setLines((old) => [...old, { productId: "", qtyPcs: "" }])} className="min-h-11 rounded-xl border border-emerald-800/20 px-4 text-sm font-bold text-emerald-800 dark:text-emerald-200">Tambah produk</button><button type="submit" disabled={pending || !activeProducts.length} className="min-h-11 rounded-xl bg-emerald-700 px-5 text-sm font-extrabold text-white disabled:opacity-50">{create.isPending ? "Mengirim…" : "Ajukan permintaan"}</button></div>
      </form>
    </section> : null}

    {message ? <p role={create.isError || dispatch.isError || receive.isError ? "alert" : "status"} className="rounded-xl border border-emerald-900/10 bg-white p-4 text-sm font-semibold text-emerald-900 dark:bg-slate-950 dark:text-emerald-100">{message}</p> : null}

    <section className="nka-glass p-5 sm:p-6"><div className="mb-4 flex items-center gap-3"><span className="rounded-xl bg-amber-100 p-3 text-amber-800"><Boxes size={20}/></span><div><h3 className="text-lg font-black text-emerald-950 dark:text-emerald-100">Permintaan distribusi</h3><p className="text-sm text-slate-500">{requests.isLoading ? "Memuat…" : `${requests.data?.length ?? 0} permintaan terbaru`}</p></div></div>
      {requests.error ? <p role="alert" className="mb-3 text-sm text-rose-700">{requests.error.message}</p> : null}
      <div className="grid gap-3 xl:grid-cols-2">{(requests.data ?? []).map((request) => <article key={request.id} className="rounded-2xl border border-emerald-900/10 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-950"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-black text-emerald-950 dark:text-emerald-100">{request.requestNumber}</p><p className="text-xs text-slate-500">{dateTime(request.createdAt)} · {request.status}</p></div>{canDispatch && request.status === "pending" ? <button type="button" disabled={pending} onClick={() => { if (window.confirm(`Kirim seluruh SKU dan jumlah persis seperti permintaan ${request.requestNumber}? Stok Pusat akan berkurang.`)) dispatch.mutate(request); }} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-amber-500 px-4 text-xs font-extrabold text-emerald-950 disabled:opacity-50"><ArrowUpFromLine size={15}/> Dispatch</button> : null}</div><div className="mt-3 space-y-2">{(request.items ?? []).map((item) => <div key={item.productId} className="flex items-center justify-between gap-3 rounded-lg bg-emerald-50/70 px-3 py-2 text-sm dark:bg-slate-900"><span><strong>{item.sku}</strong><span className="ml-2 text-slate-500">{item.name}</span></span><b className="whitespace-nowrap">{fmt(item.qtyPcs)} PCS</b></div>)}</div></article>)}{!requests.isLoading && !requests.data?.length ? <p className="rounded-xl bg-white/70 p-5 text-sm text-slate-500 dark:bg-slate-950/50">Belum ada permintaan distribusi.</p> : null}</div>
    </section>

    <section className="nka-glass p-5 sm:p-6"><div className="mb-4 flex items-center gap-3"><span className="rounded-xl bg-blue-100 p-3 text-blue-800"><ArrowDownToLine size={20}/></span><div><h3 className="text-lg font-black text-emerald-950 dark:text-emerald-100">Pengiriman</h3><p className="text-sm text-slate-500">Penerimaan Cabang dicatat ke saldo stok melalui API kanonis.</p></div></div>
      {shipments.error ? <p role="alert" className="mb-3 text-sm text-rose-700">{shipments.error.message}</p> : null}
      <div className="grid gap-3 xl:grid-cols-2">{(shipments.data ?? []).map((shipment) => <article key={shipment.id} className="rounded-2xl border border-emerald-900/10 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-950"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-black text-emerald-950 dark:text-emerald-100">{shipment.shipmentNumber} · {shipment.branchCode}</p><p className="text-xs text-slate-500">Permintaan {shipment.requestNumber} · {dateTime(shipment.dispatchedAt)} · {shipment.status}</p></div>{canReceive && shipment.status === "dispatched" ? <button type="button" disabled={pending} onClick={() => { if (window.confirm(`Konfirmasi seluruh isi pengiriman ${shipment.shipmentNumber} diterima di Cabang?`)) receive.mutate(shipment); }} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-emerald-700 px-4 text-xs font-extrabold text-white disabled:opacity-50"><CircleCheck size={15}/> Terima barang</button> : null}{shipment.status === "received" ? <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800"><CircleCheck size={14}/> Diterima</span> : null}</div><div className="mt-3 space-y-2">{(shipment.items ?? []).map((item) => <div key={item.productId} className="flex items-center justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2 text-sm dark:bg-slate-900"><span><strong>{item.sku}</strong><span className="ml-2 text-slate-500">{item.name}</span></span><b className="whitespace-nowrap">{fmt(item.qtyPcs)} PCS</b></div>)}</div></article>)}{!shipments.isLoading && !shipments.data?.length ? <p className="rounded-xl bg-white/70 p-5 text-sm text-slate-500 dark:bg-slate-950/50">Belum ada pengiriman stok.</p> : null}</div>
    </section>
  </div>;
}
