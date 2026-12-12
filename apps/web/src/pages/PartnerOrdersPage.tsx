import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { API_BASE, getToken } from "../lib/api";

import { apiFetch } from "../lib/api";

type CatalogItem = { id: string; sku: string; name: string; pricePcs: number; priceCarton: number; pcsPerCarton: number; photoFileId?: string | null };
type OrderRow = { id: string; orderNumber: string; status: string; submittedAt: string; assignedTo: string | null };
type Employee = { id: string; employeeCode: string; fullName: string; isActive: boolean; roleCodes: string[] };
type OrderDetail = OrderRow & { assignedToMe: boolean; items: { productId: string; sku: string; name: string; qtyPcs: number; qtyCartons?: number; lineTotal?: number; currentPricePcs: number | null }[] };
const formatMoney = (n: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(n);
type CartLine = { quantity: number; unit: "pcs" | "carton" };

export function PartnerOrdersPage({ roleCode }: { roleCode: string }) {
  const partner = roleCode === "PARTNER";
  const [searchParams, setSearchParams] = useSearchParams();
  const handledProduct = useRef("");
  const qc = useQueryClient();
  const catalog = useQuery({ queryKey: ["partner-catalog"], queryFn: () => apiFetch<CatalogItem[]>("/api/v1/pricing/catalog"), enabled: partner });
  const orders = useQuery({ queryKey: ["partner-orders"], queryFn: () => apiFetch<OrderRow[]>("/api/v1/partner-orders") });
  const canAssign = ["CENTRAL", "BRANCH_OWNER", "BRANCH_ADMIN"].includes(roleCode);
  const employees = useQuery({ queryKey: ["partner-order-sales"], queryFn: () => apiFetch<Employee[]>("/api/v1/employees"), enabled: canAssign });
  const [cart, setCart] = useState<Record<string, CartLine>>({});
  const [productChoice, setProductChoice] = useState("");
  const [search, setSearch] = useState("");
  const [brand, setBrand] = useState("Semua");
  const [selected, setSelected] = useState("");
  const [assignment, setAssignment] = useState<Record<string, string>>({});
  const [paymentMethod, setPaymentMethod] = useState("cash");
  const [message, setMessage] = useState("");
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const productToAdd = searchParams.get("productId");
  useEffect(() => {
    if (!partner || !productToAdd || !catalog.data || handledProduct.current === productToAdd) return;
    if (!catalog.data.some((item) => item.id === productToAdd)) return;
    handledProduct.current = productToAdd;
    setCart((current) => ({ ...current, [productToAdd]: { quantity: (current[productToAdd]?.quantity ?? 0) + 1, unit: current[productToAdd]?.unit ?? "pcs" } }));
    setSearchParams({}, { replace: true });
    setMessage("Produk ditambahkan ke keranjang. Atur PCS atau karton sebelum checkout.");
  }, [catalog.data, partner, productToAdd, setSearchParams]);
  const detail = useQuery({ queryKey: ["partner-order", selected], queryFn: () => apiFetch<OrderDetail>(`/api/v1/partner-orders/${selected}`), enabled: !!selected });
  const brands = useMemo(() => ["Semua", ...new Set((catalog.data ?? []).map((item) => item.name.toLocaleLowerCase("id-ID").includes("teh kotak") ? "Teh Kotak" : item.sku.startsWith("UJ-") ? "Ultra Jaya" : item.sku.split("-")[0]))], [catalog.data]);
  const visibleCatalog = useMemo(() => (catalog.data ?? []).filter((item) => {
    const itemBrand = item.name.toLocaleLowerCase("id-ID").includes("teh kotak") ? "Teh Kotak" : item.sku.startsWith("UJ-") ? "Ultra Jaya" : item.sku.split("-")[0];
    return (brand === "Semua" || itemBrand === brand) && `${item.sku} ${item.name}`.toLocaleLowerCase("id-ID").includes(search.trim().toLocaleLowerCase("id-ID"));
  }), [catalog.data, brand, search]);
  const lineQtyPcs = (item: CatalogItem) => (cart[item.id]?.quantity ?? 0) * (cart[item.id]?.unit === "carton" ? item.pcsPerCarton : 1);
  const lineTotal = (item: CatalogItem) => (cart[item.id]?.quantity ?? 0) * (cart[item.id]?.unit === "carton" ? item.priceCarton : item.pricePcs);
  const cartTotal = useMemo(() => (catalog.data ?? []).reduce((sum, item) => sum + lineTotal(item), 0), [catalog.data, cart]);
  const cartCount = Object.values(cart).filter((line) => line.quantity > 0).length;
  const orderTotal = (detail.data?.items ?? []).reduce((sum, item) => sum + (item.lineTotal ?? (item.currentPricePcs ?? 0) * item.qtyPcs), 0);
  const create = useMutation({
    mutationFn: () => apiFetch<{ id: string; orderNumber: string }>("/api/v1/partner-orders", { method: "POST", body: JSON.stringify({ items: (catalog.data ?? []).filter((item) => lineQtyPcs(item) > 0).map((item) => ({ productId: item.id, qtyPcs: lineQtyPcs(item), qtyCartons: cart[item.id]?.unit === "carton" ? cart[item.id].quantity : 0 })) }) }),
    onSuccess: async (result) => { setMessage(`Pesanan ${result.orderNumber} berhasil dikirim.`); setCart({}); setCheckoutOpen(false); await qc.invalidateQueries({ queryKey: ["partner-orders"] }); },
    onError: (e) => setMessage(e instanceof Error ? e.message : "Pesanan gagal dikirim."),
  });
  const claim = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/v1/partner-orders/${id}/claim`, { method: "POST", body: "{}" }),
    onSuccess: async () => { setMessage("Pesanan berhasil diklaim."); await qc.invalidateQueries({ queryKey: ["partner-orders"] }); },
    onError: (e) => setMessage(e instanceof Error ? e.message : "Pesanan tidak dapat diklaim."),
  });
  const assign = useMutation({
    mutationFn: ({ id, employeeId }: { id: string; employeeId: string }) => apiFetch(`/api/v1/partner-orders/${id}/assign`, { method: "POST", body: JSON.stringify({ employeeId }) }),
    onSuccess: async () => { setMessage("Pesanan ditugaskan ke Sales cabang."); await qc.invalidateQueries({ queryKey: ["partner-orders"] }); await qc.invalidateQueries({ queryKey: ["partner-order", selected] }); },
    onError: (e) => setMessage(e instanceof Error ? e.message : "Penugasan gagal."),
  });
  const realize = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/v1/partner-orders/${id}/realize`, { method: "POST", headers: { "Idempotency-Key": `realize-${id}` }, body: JSON.stringify({ payments: [{ method: paymentMethod, amount: orderTotal }] }) }),
    onSuccess: async () => { setMessage("Pesanan direalisasikan menjadi penjualan."); await qc.invalidateQueries({ queryKey: ["partner-orders"] }); await detail.refetch(); },
    onError: (e) => setMessage(e instanceof Error ? e.message : "Realisasi gagal."),
  });

  return <div className={partner ? "space-y-4" : "grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(22rem,0.8fr)]"}>
    {partner ? <>
      <section className="overflow-hidden rounded-2xl border border-emerald-900/10 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-950">
        <div className="relative overflow-hidden bg-gradient-to-r from-emerald-950 via-emerald-800 to-emerald-700 px-5 py-6 text-white md:px-7"><div className="max-w-2xl"><p className="text-xs font-extrabold uppercase tracking-[.18em] text-amber-300">Belanja Mitra · Harga resmi</p><h2 className="mt-2 text-2xl font-black md:text-3xl">Katalog produk Ultra Jaya</h2><p className="mt-2 text-sm text-emerald-50/85">Pilih produk, atur jumlah per PCS atau karton, lalu kirim pesanan ke cabang.</p></div><span className="pointer-events-none absolute -right-8 -top-12 h-48 w-48 rounded-full border-[24px] border-white/10" /></div>
        <div className="space-y-4 p-4 md:p-5">
          <label className="relative block"><span className="sr-only">Cari produk Mitra</span><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari produk atau SKU…" className="w-full rounded-xl border border-emerald-800/15 bg-emerald-50/40 px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-emerald-600/30 dark:bg-slate-900" /></label>
          <div className="flex gap-2 overflow-x-auto pb-1">{brands.map((item) => <button key={item} type="button" onClick={() => setBrand(item)} className={`shrink-0 rounded-full px-4 py-2 text-xs font-bold transition ${brand === item ? "bg-emerald-800 text-white shadow" : "border border-emerald-800/15 bg-white text-emerald-950 hover:bg-emerald-50 dark:bg-slate-900 dark:text-emerald-100"}`}>{item}</button>)}</div>
          {catalog.isLoading ? <p className="py-8 text-center text-sm text-slate-500">Memuat katalog…</p> : null}
          {catalog.error ? <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{catalog.error.message}</p> : null}
          {!catalog.isLoading && !visibleCatalog.length ? <p className="rounded-xl border border-dashed p-8 text-center text-sm text-slate-500">Produk tidak ditemukan.</p> : null}
          <div className="grid gap-3 rounded-2xl border border-emerald-900/10 bg-emerald-50/50 p-4 dark:border-slate-700 dark:bg-slate-900/50 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
            <label className="grid gap-1 text-xs font-bold text-slate-600 dark:text-slate-300"><span>Pilih produk untuk pesanan</span><select value={productChoice} onChange={(e) => setProductChoice(e.target.value)} className="min-h-12 rounded-xl border border-emerald-800/20 bg-white px-3 text-sm dark:bg-slate-950"><option value="">Pilih SKU produk…</option>{visibleCatalog.map((item) => <option key={item.id} value={item.id}>{item.sku} · {item.name} · {formatMoney(item.pricePcs)} / PCS · {formatMoney(item.priceCarton)} / karton</option>)}</select></label>
            <button type="button" disabled={!productChoice} onClick={() => { const item = catalog.data?.find((x) => x.id === productChoice); if (!item) return; setCart((old) => ({ ...old, [item.id]: { quantity: (old[item.id]?.quantity ?? 0) + 1, unit: old[item.id]?.unit ?? "pcs" } })); setMessage(`${item.name} ditambahkan ke keranjang.`); }} className="min-h-12 rounded-xl bg-emerald-700 px-5 text-sm font-extrabold text-white disabled:opacity-50">＋ Tambah produk</button>
            {productChoice ? (() => { const picked = catalog.data?.find((x) => x.id === productChoice); return picked ? <div className="flex items-center gap-3 rounded-xl bg-white p-3 dark:bg-slate-950 md:col-span-2"><div className="h-16 w-16 shrink-0"><PartnerProductPhoto fileId={picked.photoFileId ?? null} name={picked.name}/></div><div><p className="font-mono text-xs font-bold text-amber-700">{picked.sku}</p><p className="font-extrabold text-emerald-950 dark:text-emerald-100">{picked.name}</p><p className="text-xs text-slate-500">{picked.pcsPerCarton} PCS/karton · {formatMoney(picked.pricePcs)} per PCS · {formatMoney(picked.priceCarton)} per karton</p></div></div> : null; })() : null}
          </div>
          {!catalog.isLoading && cartCount === 0 ? <p className="rounded-xl border border-dashed p-6 text-center text-sm text-slate-500">Pilih produk, lalu tekan “Tambah produk” untuk mulai menyusun pesanan.</p> : null}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{(catalog.data ?? []).filter((item) => (cart[item.id]?.quantity ?? 0) > 0).map((item) => {
            const line = cart[item.id]!;
            const qtyPcs = lineQtyPcs(item);
            return <article key={item.id} className="overflow-hidden rounded-2xl border border-emerald-900/10 bg-gradient-to-b from-white to-emerald-50/40 transition hover:-translate-y-0.5 hover:shadow-md dark:border-slate-700 dark:from-slate-900 dark:to-slate-900">
              <div className="flex h-40 items-center justify-center bg-white p-3 dark:bg-slate-800"><PartnerProductPhoto fileId={item.photoFileId ?? null} name={item.name}/></div>
              <div className="space-y-3 p-4"><div><p className="font-mono text-[10px] font-bold tracking-wide text-amber-700">{item.sku}</p><h3 className="mt-1 min-h-10 font-extrabold leading-snug text-emerald-950 dark:text-emerald-100">{item.name}</h3><p className="mt-1 text-xs text-slate-500">{item.pcsPerCarton} PCS per karton</p></div>
                <div className="grid grid-cols-2 gap-2"><div className="rounded-xl bg-emerald-50 p-2 dark:bg-emerald-950/40"><p className="text-[10px] font-bold uppercase text-slate-500">Harga PCS</p><p className="text-sm font-extrabold text-emerald-800 dark:text-emerald-200">{formatMoney(item.pricePcs)}</p></div><div className="rounded-xl bg-amber-50 p-2 dark:bg-amber-950/30"><p className="text-[10px] font-bold uppercase text-slate-500">Harga karton</p><p className="text-sm font-extrabold text-amber-800 dark:text-amber-200">{formatMoney(item.priceCarton)}</p></div></div>
                <div className="flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800"><button type="button" onClick={() => setCart((old) => ({ ...old, [item.id]: { ...line, unit: "pcs" } }))} className={`flex-1 rounded-lg py-1.5 text-xs font-bold ${line.unit === "pcs" ? "bg-white text-emerald-800 shadow-sm dark:bg-slate-700" : "text-slate-500"}`}>PCS</button><button type="button" onClick={() => setCart((old) => ({ ...old, [item.id]: { ...line, unit: "carton" } }))} className={`flex-1 rounded-lg py-1.5 text-xs font-bold ${line.unit === "carton" ? "bg-white text-emerald-800 shadow-sm dark:bg-slate-700" : "text-slate-500"}`}>Karton</button></div>
                <div className="flex items-center justify-between gap-2"><div className="flex items-center rounded-xl border border-emerald-800/15"><button type="button" aria-label={`Kurangi ${item.name}`} onClick={() => setCart((old) => { const quantity = Math.max(0, line.quantity - 1); if (!quantity) { const next = { ...old }; delete next[item.id]; return next; } return { ...old, [item.id]: { ...line, quantity } }; })} className="h-10 w-10 text-lg font-bold text-emerald-800">−</button><input aria-label={`Jumlah ${item.name}`} type="number" min={1} value={line.quantity} onChange={(e) => setCart((old) => ({ ...old, [item.id]: { ...line, quantity: Math.max(1, Number(e.target.value) || 1) } }))} className="w-12 bg-transparent text-center text-sm font-bold outline-none"/><button type="button" aria-label={`Tambah ${item.name}`} onClick={() => setCart((old) => ({ ...old, [item.id]: { ...line, quantity: line.quantity + 1 } }))} className="h-10 w-10 text-lg font-bold text-emerald-800">＋</button></div><div className="text-right"><p className="text-[10px] text-slate-500">Subtotal · {line.unit === "carton" ? `${line.quantity} karton` : `${qtyPcs} PCS`}</p><p className="text-sm font-black text-slate-900 dark:text-white">{formatMoney(lineTotal(item))}</p></div></div>
              </div>
            </article>;
          })}</div>
          <div className="sticky bottom-2 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-800/15 bg-white/95 p-4 shadow-xl backdrop-blur dark:bg-slate-950/95"><div><p className="text-xs font-bold uppercase tracking-wide text-slate-500">Keranjang · {cartCount} produk</p><p className="text-xl font-black text-emerald-800 dark:text-emerald-200">{formatMoney(cartTotal)}</p></div><button type="button" disabled={create.isPending || cartTotal <= 0} onClick={() => setCheckoutOpen(true)} className="rounded-xl bg-emerald-700 px-5 py-3 text-sm font-extrabold text-white shadow hover:bg-emerald-800 disabled:opacity-50">Lanjut checkout</button></div>
          {checkoutOpen ? <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 p-3 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="partner-checkout-title"><section className="max-h-[88vh] w-full max-w-xl space-y-4 overflow-auto rounded-2xl bg-white p-5 shadow-2xl dark:bg-slate-900"><header className="flex items-center justify-between gap-3"><h2 id="partner-checkout-title" className="text-xl font-black text-emerald-950 dark:text-white">Checkout pesanan</h2><button type="button" onClick={() => setCheckoutOpen(false)} className="rounded-lg border px-3 py-1.5 text-sm">Tutup</button></header><p className="text-sm text-slate-600 dark:text-slate-300">Periksa barang, jumlah dan harga sebelum mengirim pesanan ke cabang.</p><div className="divide-y">{(catalog.data ?? []).filter((item) => lineQtyPcs(item) > 0).map((item) => <div key={item.id} className="flex items-center gap-3 py-3 text-sm"><div className="h-16 w-14 shrink-0"><PartnerProductPhoto fileId={item.photoFileId ?? null} name={item.name}/></div><div className="min-w-0 flex-1"><p className="font-bold">{item.name}</p><p className="text-slate-500">{cart[item.id]?.quantity} {cart[item.id]?.unit === "carton" ? "karton" : "PCS"} · {lineQtyPcs(item)} PCS</p><p className="text-xs font-semibold text-emerald-700">{cart[item.id]?.unit === "carton" ? formatMoney(item.priceCarton) + " / karton" : formatMoney(item.pricePcs) + " / PCS"}</p></div><strong>{formatMoney(lineTotal(item))}</strong></div>)}</div><div className="flex items-center justify-between border-t pt-3"><span className="font-bold">Total pesanan</span><strong className="text-lg text-emerald-800">{formatMoney(cartTotal)}</strong></div><p className="text-xs text-slate-500">Pembayaran dicatat saat pesanan direalisasikan menjadi penjualan oleh cabang.</p><button type="button" disabled={create.isPending || cartTotal <= 0} onClick={() => create.mutate()} className="w-full rounded-xl bg-emerald-700 px-5 py-3 font-extrabold text-white disabled:opacity-50">{create.isPending ? "Mengirim pesanan…" : "Konfirmasi dan kirim pesanan"}</button></section></div> : null}
        </div>
      </section>
    </> : null}
    <section className="nka-gradient-card p-5">
      <h2 className="mb-4 text-lg font-semibold text-emerald-900 dark:text-emerald-100">{partner ? "Pesanan dan riwayat" : "Pesanan Mitra"}</h2>
      {orders.isLoading ? <p>Memuat pesanan…</p> : null}
      {orders.error ? <p role="alert" className="text-red-700">{orders.error.message}</p> : null}
      {!orders.isLoading && (orders.data?.length ?? 0) === 0 ? <p className="text-sm text-slate-500">Belum ada pesanan.</p> : null}
      <div className="space-y-2">{orders.data?.map((order) => <article key={order.id} className="rounded-xl border border-emerald-700/15 p-3">
        <button type="button" onClick={() => setSelected(order.id)} className="w-full text-left"><div className="flex justify-between gap-2"><strong>{order.orderNumber}</strong><span>{order.status}</span></div><p className="mt-1 text-xs text-slate-500">{new Date(order.submittedAt).toLocaleString("id-ID")}</p></button>
        {roleCode === "SALES" && order.status === "submitted" ? <button type="button" disabled={claim.isPending} onClick={() => claim.mutate(order.id)} className="mt-2 rounded-lg border border-emerald-700/20 px-3 py-1 text-sm">Klaim pesanan</button> : null}
        {canAssign && order.status === "submitted" ? <div className="mt-2 flex flex-wrap gap-2"><label className="sr-only" htmlFor={`assign-${order.id}`}>Sales tujuan</label><select id={`assign-${order.id}`} value={assignment[order.id] ?? ""} onChange={(e) => setAssignment((old) => ({ ...old, [order.id]: e.target.value }))} className="rounded-lg border bg-white px-2 py-1 text-sm dark:bg-slate-900"><option value="">Pilih Sales</option>{employees.data?.filter((e) => e.isActive && e.roleCodes.includes("SALES")).map((e) => <option key={e.id} value={e.id}>{e.employeeCode} · {e.fullName}</option>)}</select><button type="button" disabled={!assignment[order.id] || assign.isPending} onClick={() => assign.mutate({ id: order.id, employeeId: assignment[order.id] })} className="rounded-lg border border-emerald-700/20 px-3 py-1 text-sm disabled:opacity-50">Tugaskan</button></div> : null}
      </article>)}</div>
      {detail.data ? <div className="mt-4 rounded-xl bg-white/50 p-3 dark:bg-slate-900/50">
        <h3 className="font-semibold">{detail.data.orderNumber} · {detail.data.status}</h3>
        <ul className="my-2 space-y-1 text-sm">{detail.data.items.map((item) => <li key={item.productId} className="flex justify-between gap-2"><span>{item.sku} · {item.name} × {item.qtyCartons ? `${item.qtyCartons} karton` : `${item.qtyPcs} PCS`}</span><span>{item.lineTotal == null ? (item.currentPricePcs == null ? "Harga tidak tersedia" : formatMoney(item.currentPricePcs * item.qtyPcs)) : formatMoney(item.lineTotal)}</span></li>)}</ul>
        {partner ? <button type="button" onClick={() => { setCart(Object.fromEntries(detail.data!.items.map((i) => [i.productId, i.qtyCartons ? { quantity: i.qtyCartons, unit: "carton" as const } : { quantity: i.qtyPcs, unit: "pcs" as const }]))); setMessage("Barang pesanan lama dimasukkan kembali ke keranjang memakai harga katalog terkini."); }} className="rounded-lg border border-emerald-700/20 px-3 py-1 text-sm">Beli lagi</button> : null}
        {roleCode === "SALES" && (detail.data.status === "claimed" || (detail.data.status === "assigned" && detail.data.assignedToMe)) ? <div className="mt-3 flex flex-wrap items-end gap-2"><label className="text-sm">Pembayaran<select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} className="ml-2 rounded-lg border bg-white px-2 py-1 dark:bg-slate-900"><option value="cash">Tunai</option><option value="bank_transfer">Transfer bank</option></select></label><span className="text-sm">{formatMoney(orderTotal)}</span><button type="button" disabled={realize.isPending || orderTotal <= 0} onClick={() => realize.mutate(detail.data!.id)} className="rounded-lg bg-emerald-700 px-3 py-1 text-sm text-white">Realisasikan penjualan</button></div> : null}
      </div> : null}
      {message ? <p role="status" className="mt-3 text-sm text-emerald-800">{message}</p> : null}
    </section>
  </div>;
}

function PartnerProductPhoto({ fileId, name }: { fileId: string | null; name: string }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    let active = true, objectUrl = "";
    if (!fileId) { setSrc(""); return; }
    const token = getToken();
    void fetch(`${API_BASE}/api/v1/files/${fileId}/download`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
      .then(async (response) => { if (!response.ok) throw new Error("Foto tidak tersedia"); return URL.createObjectURL(await response.blob()); })
      .then((url) => { objectUrl = url; if (active) setSrc(url); else URL.revokeObjectURL(url); })
      .catch(() => { if (active) setSrc(""); });
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [fileId]);
  return src ? <img src={src} alt={`Foto ${name}`} loading="lazy" className="h-full max-h-36 w-full object-contain" /> : <span className="text-xs text-slate-400">Foto produk</span>;
}
