import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ArrowRight, Check, Circle, ReceiptText, RefreshCw, ShoppingBag, Truck } from "lucide-react";

import { API_BASE, apiFetch, getToken } from "../../lib/api";
import { ActionLink, DashboardIntro, DashboardLoadState, KpiCard, KpiStrip, Panel, fmtNum } from "./DashboardPrimitives";

type PartnerDash = { orders: number; pendingOrders: number };
type Product = { id: string; sku: string; name: string; pcsPerCarton: number; pricePcs: number; priceCarton: number; photoFileId?: string | null; effectiveAt: string };
type PartnerOrder = { id: string; orderNumber: string; status: string; submittedAt: string; assignedTo?: string | null };

export function PartnerDashboard() {
  const dash = useQuery({ queryKey: ["dashboard", "partner"], queryFn: () => apiFetch<PartnerDash>("/api/v1/dashboard/partner") });
  const products = useQuery({ queryKey: ["pricing-catalog-partner"], queryFn: () => apiFetch<Product[]>("/api/v1/pricing/catalog") });
  const orders = useQuery({ queryKey: ["partner-orders", "dashboard"], queryFn: () => apiFetch<PartnerOrder[]>("/api/v1/partner-orders") });
  const latestOrder = orders.data?.[0] ?? null;

  if (dash.isLoading) return <DashboardLoadState loading title="Memuat beranda Mitra" description="Mengambil ringkasan pesanan toko." />;
  if (dash.isError || !dash.data) return <DashboardLoadState loading={false} title="Beranda Mitra belum dapat dimuat" description="Coba ambil ulang ringkasan pesanan toko." onRetry={dash.refetch} retrying={dash.isFetching} />;

  return (
    <div className="space-y-4">
      <DashboardIntro eyebrow="Mitra · Layanan Pesanan B2B" title="Katalog dan pesanan toko" subtitle="Lanjutkan belanja dari katalog resmi dan pantau status order yang tersimpan.">
        <Link to="/products" className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white shadow hover:bg-emerald-800">Buka katalog <ArrowRight size={16} /></Link>
      </DashboardIntro>
      <KpiStrip>
        <KpiCard title="Total pesanan" value={fmtNum(dash.data.orders)} accent="gold" icon={<ReceiptText size={21} />} to="/orders" />
        <KpiCard title="Pesanan berjalan" value={fmtNum(dash.data.pendingOrders)} accent="orange" icon={<Truck size={21} />} to="/orders" />
        <KpiCard title="Produk aktif" value={products.isError ? "—" : products.isLoading ? "…" : fmtNum(products.data?.length ?? 0)} sub={products.isError ? "Periksa panel katalog" : "Harga mengikuti katalog resmi"} icon={<ShoppingBag size={21} />} to="/products" />
      </KpiStrip>
      <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
      <Panel title="Produk dari katalog aktif" className="border-l-4 border-l-emerald-600">
        <div className="grid gap-3 sm:grid-cols-2">
          {products.isLoading ? (
            <div className="col-span-full grid gap-3 sm:grid-cols-2" role="status" aria-label="Memuat katalog">
              {[0, 1, 2].map((item) => <div key={item} className="h-28 animate-pulse rounded-xl border border-emerald-100 bg-emerald-50/70 dark:border-slate-700 dark:bg-slate-800" />)}
            </div>
          ) : products.isError ? (
            <div role="alert" className="col-span-full flex flex-wrap items-center justify-between gap-3 rounded-xl border border-orange-200 bg-orange-50/70 p-4 dark:border-orange-900 dark:bg-orange-950/30">
              <p className="text-sm text-orange-900 dark:text-orange-100">Katalog belum dapat dimuat. Coba lagi untuk memperbarui daftar produk.</p>
              <button type="button" onClick={() => void products.refetch()} disabled={products.isFetching} className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"><RefreshCw size={15} className={products.isFetching ? "animate-spin" : ""} /> Coba lagi</button>
            </div>
          ) : (products.data ?? []).slice(0, 6).map((p) => (
            <Link key={p.id} to={`/orders?productId=${encodeURIComponent(p.id)}`} className="group nka-gradient-card flex min-h-32 gap-3 rounded-2xl border border-emerald-900/10 p-3 transition hover:-translate-y-0.5 hover:shadow-md dark:border-slate-700" aria-label={`Tambahkan ${p.name} ke keranjang pesanan`}>
              <PartnerProductPhoto fileId={p.photoFileId ?? null} name={p.name}/><div className="min-w-0 flex-1"><p className="font-semibold text-emerald-900 dark:text-emerald-100">{p.name}</p>
              <p className="mt-1 text-xs text-slate-500">{p.sku} · {fmtNum(p.pcsPerCarton)} PCS/karton</p>
              <p className="mt-2 text-sm font-extrabold text-emerald-800 dark:text-emerald-200">{new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(p.pricePcs)} / PCS</p>
              <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">{new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(p.priceCarton)} / karton</p><span className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-emerald-800 dark:text-emerald-200"><ShoppingBag size={14}/> Tambah ke keranjang</span></div>
            </Link>
          ))}
          {!products.isLoading && !products.isError && (products.data ?? []).length === 0 ? <div className="col-span-full rounded-xl border border-dashed border-emerald-200 bg-emerald-50/60 p-5 text-sm text-emerald-950 dark:border-slate-700 dark:bg-slate-900/60 dark:text-emerald-100"><p className="font-semibold">Belum ada produk aktif dengan harga efektif pada katalog Mitra.</p><Link to="/products" className="mt-2 inline-flex font-semibold text-emerald-800 underline dark:text-emerald-200">Buka katalog resmi →</Link></div> : null}
        </div>
      </Panel>
      <Panel title="Status pesanan terakhir" className="border-l-4 border-l-amber-400">
        {orders.isLoading ? <div className="h-28 animate-pulse rounded-xl bg-emerald-50 dark:bg-slate-800" role="status" aria-label="Memuat status pesanan" /> : orders.isError ? (
          <div role="alert" className="rounded-xl border border-orange-200 bg-orange-50/70 p-4 text-sm text-orange-950 dark:border-orange-900 dark:bg-orange-950/30 dark:text-orange-100">
            <p>Status pesanan belum dapat dimuat.</p>
            <button type="button" onClick={() => void orders.refetch()} disabled={orders.isFetching} className="mt-2 inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-3 py-2 font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"><RefreshCw size={15} className={orders.isFetching ? "animate-spin" : ""}/> Coba lagi</button>
          </div>
        ) : latestOrder ? <Link to="/orders" aria-label={`Lacak pesanan ${latestOrder.orderNumber}, status ${partnerOrderStage(latestOrder.status).label}`} className="block rounded-2xl border border-emerald-900/10 bg-gradient-to-br from-white via-emerald-50/70 to-amber-50/70 p-4 transition hover:-translate-y-0.5 hover:shadow-md dark:border-slate-700 dark:from-slate-900 dark:via-emerald-950/30 dark:to-amber-950/20">
          <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-extrabold text-emerald-950 dark:text-emerald-100">{latestOrder.orderNumber}</span><span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-900 dark:bg-emerald-900/60 dark:text-emerald-100">{partnerOrderStage(latestOrder.status).label}</span></div>
          <div className="mt-4 grid grid-cols-4">
            {["Dibuat", "Ditugaskan", "Diproses", "Selesai"].map((stage, index) => {
              const active = index <= partnerOrderStage(latestOrder.status).step;
              return <div key={stage} className="relative flex flex-col items-center gap-2 text-center">
                {index < 3 ? <span aria-hidden="true" className={`absolute left-1/2 top-3 h-0.5 w-full ${index < partnerOrderStage(latestOrder.status).step ? "bg-emerald-600" : "bg-slate-200 dark:bg-slate-700"}`} /> : null}
                <span className={`relative z-10 grid h-6 w-6 place-items-center rounded-full ${active ? "bg-emerald-700 text-white" : "bg-slate-200 text-slate-500 dark:bg-slate-700 dark:text-slate-300"}`}>{active ? <Check size={14}/> : <Circle size={10}/>}</span>
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">{stage}</span>
              </div>;
            })}
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-emerald-900/10 pt-3 text-xs dark:border-slate-700"><time className="text-slate-600 dark:text-slate-300" dateTime={latestOrder.submittedAt}>{new Date(latestOrder.submittedAt).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" })}</time><span className="inline-flex items-center gap-1 font-bold text-emerald-800 dark:text-emerald-200">Lacak detail <ArrowRight size={14}/></span></div>
        </Link> : <div className="rounded-xl border border-dashed border-emerald-200 bg-emerald-50/50 p-4 text-sm text-emerald-950 dark:border-slate-700 dark:bg-slate-900/60 dark:text-emerald-100">Belum ada pesanan. Pilih produk dari katalog untuk mulai berbelanja.<Link to="/products" className="mt-2 inline-flex items-center gap-1 font-semibold underline">Buka katalog <ArrowRight size={14}/></Link></div>}
      </Panel>
      <Panel title="Pesanan toko" className="border-l-4 border-l-amber-400">
        <div className="grid gap-2">
          <ActionLink to="/orders" title="Riwayat pesanan" detail={`${fmtNum(dash.data.orders)} pesanan tercatat`} icon={<ReceiptText size={19} />} />
          <ActionLink to="/orders" title="Pesanan berjalan" detail={`${fmtNum(dash.data.pendingOrders)} belum selesai`} icon={<Truck size={19} />} tone="gold" />
          <ActionLink to="/products" title="Cari produk" detail="Pilih produk dan mulai order" icon={<ShoppingBag size={19} />} tone="orange" />
        </div>
      </Panel>
      </div>
    </div>
  );
}

function partnerOrderStage(status: string): { step: number; label: string } {
  switch (status) {
    case "submitted": return { step: 0, label: "Menunggu ditugaskan" };
    case "assigned": return { step: 1, label: "Ditugaskan ke Sales" };
    case "claimed": return { step: 2, label: "Sedang diproses" };
    case "realized": return { step: 3, label: "Selesai" };
    default: return { step: 0, label: status };
  }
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
  return src ? <img src={src} alt={`Foto ${name}`} loading="lazy" className="h-28 w-24 shrink-0 rounded-xl bg-white object-contain p-1" /> : <span className="grid h-28 w-24 shrink-0 place-items-center rounded-xl bg-white text-xs text-slate-400">Foto</span>;
}
