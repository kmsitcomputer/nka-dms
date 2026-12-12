import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, Check, History, ImagePlus, Pencil, Plus, RefreshCw, Search, X } from "lucide-react";

import { API_BASE, apiFetch, getToken, uploadProductPhoto } from "../lib/api";

type Product = { id: string; sku: string; name: string; brandId: string | null; brand: string | null; categoryId: string | null; category: string | null; barcode: string | null; pcsPerCarton: number; isActive: boolean; pricePcs: number | null; priceCarton: number | null; photoFileId?: string | null };
type PriceVersion = { id: string; versionCode: string; effectiveAt: string; createdAt: string; pricePcs: number; priceCarton: number; pcsPerCarton: number };
type NamedOption = { id: string; name: string; isActive: boolean };
type ProductForm = { sku: string; name: string; brandId: string; categoryId: string; barcode: string; pcsPerCarton: string; pricePcs: string; priceCarton: string; scheduledEffectiveAt: string };
const blank: ProductForm = { sku: "", name: "", brandId: "", categoryId: "", barcode: "", pcsPerCarton: "1", pricePcs: "", priceCarton: "", scheduledEffectiveAt: "" };
const rupiah = (value: number | null) => value == null ? "—" : new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(value);
const unitPrice = (carton: number, pcsPerCarton: number) => {
  if (!Number.isSafeInteger(carton) || carton <= 0 || !Number.isSafeInteger(pcsPerCarton) || pcsPerCarton <= 0) return 0;
  const quotient = Math.floor(carton / pcsPerCarton);
  return quotient + (2 * (carton - quotient * pcsPerCarton) >= pcsPerCarton ? 1 : 0);
};
const field = "mt-1 w-full rounded-xl border border-emerald-700/20 bg-white/90 px-3 py-2.5 text-sm dark:bg-slate-900/70";

export function ProductsPage({ roleCode }: { roleCode: string }) {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [taxonomyOpen, setTaxonomyOpen] = useState(false);
  const [brandName, setBrandName] = useState("");
  const [categoryName, setCategoryName] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [form, setForm] = useState<ProductForm>(blank);
  const [formPhoto, setFormPhoto] = useState<File | null>(null);
  const [message, setMessage] = useState("");
  const [historyProduct, setHistoryProduct] = useState<Product | null>(null);
  const products = useQuery({ queryKey: ["products-admin"], queryFn: () => apiFetch<Product[]>("/api/v1/products") });
  const brands = useQuery({ queryKey: ["product-brands"], queryFn: () => apiFetch<NamedOption[]>("/api/v1/products/brands") });
  const categories = useQuery({ queryKey: ["product-categories"], queryFn: () => apiFetch<NamedOption[]>("/api/v1/products/categories") });
  const priceHistory = useQuery({ queryKey: ["product-price-history", historyProduct?.id], enabled: !!historyProduct, queryFn: () => apiFetch<PriceVersion[]>(`/api/v1/pricing/versions?productId=${encodeURIComponent(historyProduct!.id)}`) });
  const canManage = roleCode === "CENTRAL";
  const rows = useMemo(() => (products.data ?? []).filter((p) => `${p.sku} ${p.name} ${p.brand ?? ""} ${p.category ?? ""} ${p.barcode ?? ""}`.toLocaleLowerCase("id-ID").includes(search.toLocaleLowerCase("id-ID"))), [products.data, search]);
  const closeForm = () => { setFormOpen(false); setEditing(null); setForm(blank); setFormPhoto(null); setMessage(""); };
  const refreshTaxonomy = async () => Promise.all([qc.invalidateQueries({ queryKey: ["product-brands"] }), qc.invalidateQueries({ queryKey: ["product-categories"] })]);
  const addTaxonomy = useMutation({ mutationFn: ({ kind, name }: { kind: "brands" | "categories"; name: string }) => apiFetch(`/api/v1/products/${kind}`, { method: "POST", body: JSON.stringify({ name }) }), onSuccess: async (_, variables) => { if (variables.kind === "brands") setBrandName(""); else setCategoryName(""); setMessage(`${variables.kind === "brands" ? "Merek" : "Kategori"} berhasil ditambahkan.`); await refreshTaxonomy(); }, onError: (error) => setMessage(error instanceof Error ? error.message : "Data merek/kategori gagal disimpan.") });
  const updateTaxonomy = useMutation({ mutationFn: ({ kind, item, name, isActive }: { kind: "brands" | "categories"; item: NamedOption; name: string; isActive: boolean }) => apiFetch(`/api/v1/products/${kind}/${item.id}`, { method: "PATCH", body: JSON.stringify({ name, isActive }) }), onSuccess: async () => { setMessage("Perubahan merek/kategori tersimpan."); await refreshTaxonomy(); }, onError: (error) => setMessage(error instanceof Error ? error.message : "Perubahan merek/kategori gagal.") });
  const save = useMutation({
    mutationFn: async () => {
      let photoError: string | null = null;
      const carton = Number(form.priceCarton), ppc = Number(form.pcsPerCarton), pcs = unitPrice(carton, ppc);
      if (!Number.isInteger(ppc) || ppc < 1 || !Number.isSafeInteger(carton) || carton < 1 || !Number.isSafeInteger(pcs) || pcs < 1) throw new Error("Harga karton dan PCS per karton harus berupa bilangan positif.");
      let productId = editing?.id;
      if (!editing) {
        const created = await apiFetch<{ id: string }>("/api/v1/products", { method: "POST", body: JSON.stringify({ sku: form.sku.trim(), name: form.name.trim(), brandId: form.brandId || null, categoryId: form.categoryId || null, barcode: form.barcode.trim(), pcsPerCarton: ppc, pricePcs: pcs, priceCarton: carton, isActive: false }) });
        productId = created.id;
      } else {
        const priceChanged = pcs !== editing.pricePcs || carton !== editing.priceCarton;
        const scheduledAt = form.scheduledEffectiveAt ? new Date(form.scheduledEffectiveAt) : null;
        if (form.scheduledEffectiveAt && (!scheduledAt || Number.isNaN(scheduledAt.getTime()) || scheduledAt.getTime() <= Date.now())) throw new Error("Jadwal harga harus menggunakan tanggal dan waktu yang masih akan datang.");
        if (scheduledAt && !priceChanged) throw new Error("Ubah harga terlebih dahulu sebelum membuat jadwal harga.");
        await apiFetch(`/api/v1/products/${editing.id}`, { method: "PATCH", body: JSON.stringify({ name: form.name.trim(), brandId: form.brandId || editing.brandId, categoryId: form.categoryId || editing.categoryId, barcode: form.barcode.trim(), pcsPerCarton: ppc }) });
        if (priceChanged) {
          await apiFetch("/api/v1/pricing/versions", { method: "POST", body: JSON.stringify({ versionCode: `UI-${Date.now()}`, effectiveAt: scheduledAt?.toISOString() ?? new Date().toISOString(), items: [{ productId: editing.id, pricePcs: pcs, priceCarton: carton }] }) });
        }
      }
      if (formPhoto && productId) {
        try { await uploadProductPhoto(productId, formPhoto); }
        catch (error) { photoError = error instanceof Error ? error.message : "unggah foto gagal"; }
      }
      return { photoError };
    },
    onSuccess: async ({ photoError }) => { if (photoError) { setMessage(`Data produk tersimpan, tetapi foto gagal diunggah (${photoError}). Pilih ulang foto dan simpan lagi untuk mencoba ulang.`); } else { closeForm(); setMessage(editing ? "Perubahan produk tersimpan." : "Produk berhasil dibuat."); } await Promise.all([qc.invalidateQueries({ queryKey: ["products-admin"] }), qc.invalidateQueries({ queryKey: ["pricing-catalog-partner"] }), qc.invalidateQueries({ queryKey: ["sales-catalog"] })]); },
    onError: (error) => setMessage(error instanceof Error ? error.message : "Produk tidak dapat disimpan."),
  });
  const status = useMutation({ mutationFn: (product: Product) => apiFetch(`/api/v1/products/${product.id}/${product.isActive ? "deactivate" : "activate"}`, { method: "POST" }), onSuccess: () => qc.invalidateQueries({ queryKey: ["products-admin"] }), onError: (error) => setMessage(error instanceof Error ? error.message : "Status produk tidak berubah.") });
  const photoUpload = useMutation({ mutationFn: ({ productId, file }: { productId: string; file: File }) => uploadProductPhoto(productId, file), onSuccess: async () => { setMessage("Foto produk tersimpan di media katalog."); await Promise.all([qc.invalidateQueries({ queryKey: ["products-admin"] }), qc.invalidateQueries({ queryKey: ["pricing-catalog-partner"] }), qc.invalidateQueries({ queryKey: ["sales-catalog"] })]); }, onError: (error) => setMessage(error instanceof Error ? error.message : "Foto produk tidak dapat diunggah.") });

  function beginEdit(product: Product) {
    setMessage(""); setFormOpen(true); setEditing(product); setFormPhoto(null); setFormPhoto(null);
    setForm({ sku: product.sku, name: product.name, brandId: product.brandId ?? "", categoryId: product.categoryId ?? "", barcode: product.barcode ?? "", pcsPerCarton: String(product.pcsPerCarton), pricePcs: String(product.pricePcs ?? ""), priceCarton: String(product.priceCarton ?? ""), scheduledEffectiveAt: "" });
  }

  return <div className="space-y-4">
    <section className="nka-glass flex flex-wrap items-center justify-between gap-3 border-t-4 border-t-amber-400 p-5">
      <div><p className="text-xs font-extrabold uppercase tracking-[0.16em] text-emerald-700 dark:text-emerald-300">Master Data · Pusat</p><h2 className="mt-1 text-xl font-extrabold text-emerald-950 dark:text-white">Produk</h2><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Satuan PCS per karton serta harga PCS dan karton mengikuti katalog Pusat.</p></div>
      {canManage ? <div className="flex flex-wrap gap-2"><button type="button" onClick={() => setTaxonomyOpen((value) => !value)} className="inline-flex items-center gap-2 rounded-xl border border-emerald-700/25 px-4 py-2.5 text-sm font-bold text-emerald-900 dark:text-emerald-100"><Pencil size={16}/>{taxonomyOpen ? "Tutup merek & kategori" : "Kelola merek & kategori"}</button><button type="button" onClick={() => { setEditing(null); setForm(blank); setFormPhoto(null); setFormOpen(true); setMessage(""); }} className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-800"><Plus size={17}/>Produk baru</button></div> : null}
    </section>
    {message ? <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-100">{message}</p> : null}
    {canManage && taxonomyOpen ? <section className="grid gap-4 rounded-2xl border border-emerald-700/15 bg-white p-5 shadow-sm dark:bg-slate-950 md:grid-cols-2"><div><h3 className="font-extrabold text-emerald-950 dark:text-emerald-100">Merek</h3><form className="my-3 flex gap-2" onSubmit={(event) => { event.preventDefault(); const name = brandName.trim(); if (name) addTaxonomy.mutate({ kind: "brands", name }); }}><input aria-label="Nama merek baru" required value={brandName} onChange={(event) => setBrandName(event.target.value)} placeholder="Nama merek" className={field}/><button disabled={addTaxonomy.isPending} className="shrink-0 rounded-xl bg-emerald-700 px-3 font-bold text-white">Tambah</button></form><div className="space-y-2">{(brands.data ?? []).map((item) => <TaxonomyRow key={item.id} item={item} disabled={updateTaxonomy.isPending} onSave={(name) => updateTaxonomy.mutate({ kind: "brands", item, name, isActive: item.isActive })} onToggle={() => updateTaxonomy.mutate({ kind: "brands", item, name: item.name, isActive: !item.isActive })}/>)}</div></div><div><h3 className="font-extrabold text-emerald-950 dark:text-emerald-100">Kategori</h3><form className="my-3 flex gap-2" onSubmit={(event) => { event.preventDefault(); const name = categoryName.trim(); if (name) addTaxonomy.mutate({ kind: "categories", name }); }}><input aria-label="Nama kategori baru" required value={categoryName} onChange={(event) => setCategoryName(event.target.value)} placeholder="Nama kategori" className={field}/><button disabled={addTaxonomy.isPending} className="shrink-0 rounded-xl bg-emerald-700 px-3 font-bold text-white">Tambah</button></form><div className="space-y-2">{(categories.data ?? []).map((item) => <TaxonomyRow key={item.id} item={item} disabled={updateTaxonomy.isPending} onSave={(name) => updateTaxonomy.mutate({ kind: "categories", item, name, isActive: item.isActive })} onToggle={() => updateTaxonomy.mutate({ kind: "categories", item, name: item.name, isActive: !item.isActive })}/>)}</div></div><p className="text-xs text-slate-500 md:col-span-2">Data yang sudah dipakai produk tidak dihapus. Merek/kategori yang masih terhubung ke produk aktif tidak dapat dinonaktifkan.</p></section> : null}
    {canManage && formOpen ? <section className="overflow-hidden rounded-2xl border border-emerald-800/15 bg-white shadow-lg shadow-emerald-950/5 dark:border-emerald-700/30 dark:bg-slate-950">
      <header className="flex items-center justify-between gap-4 bg-gradient-to-r from-emerald-950 via-emerald-800 to-emerald-700 px-5 py-4 text-white md:px-6">
        <div className="flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-2xl border border-white/15 bg-white/10 text-amber-300"><Pencil size={20}/></span><div><p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-amber-300">Master katalog · Pusat</p><h3 className="mt-0.5 text-lg font-extrabold">{editing ? `Perbarui ${editing.sku}` : "Rancang produk baru"}</h3></div></div>
        <button type="button" aria-label="Tutup formulir" onClick={closeForm} className="grid h-9 w-9 place-items-center rounded-xl text-white/80 transition hover:bg-white/10 hover:text-white"><X size={19}/></button>
      </header>
      <form className="grid gap-5 p-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(15rem,0.75fr)] md:p-6" onSubmit={(event) => { event.preventDefault(); setMessage(""); save.mutate(); }}>
        <div className="space-y-5">
          <div className="rounded-2xl border border-emerald-800/10 bg-gradient-to-br from-emerald-50/80 to-white p-4 dark:border-emerald-800/30 dark:from-emerald-950/30 dark:to-slate-900">
            <div className="mb-3 flex items-center gap-2"><span className="grid h-7 w-7 place-items-center rounded-lg bg-emerald-700 text-xs font-black text-white">01</span><div><h4 className="text-sm font-extrabold text-emerald-950 dark:text-emerald-100">Identitas produk</h4><p className="text-xs text-slate-500">SKU, nama dan pengelompokan katalog.</p></div></div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">Kode SKU<input required disabled={!!editing} value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} placeholder="Contoh: NKA-001" className={`${field} font-mono text-sm focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15 disabled:bg-slate-100 dark:disabled:bg-slate-800`}/>{editing ? <span className="mt-1 block text-[11px] font-normal text-slate-500">SKU tidak dapat diganti setelah produk digunakan.</span> : null}</label>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">Nama produk<input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Nama resmi produk" className={`${field} text-sm focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15`}/></label>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">Merek<select value={form.brandId} onChange={(e) => setForm({ ...form, brandId: e.target.value })} className={`${field} focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15`}><option value="">Pilih merek</option>{brands.data?.filter((x) => x.isActive).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">Kategori<select value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })} className={`${field} focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15`}><option value="">Pilih kategori</option>{categories.data?.filter((x) => x.isActive).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-200 sm:col-span-2">Barcode <span className="font-normal text-slate-500">opsional</span><input value={form.barcode} onChange={(e) => setForm({ ...form, barcode: e.target.value })} placeholder="Masukkan barcode bila tersedia" className={`${field} font-mono focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15`}/></label>
            </div>
          </div>
          <div className="rounded-2xl border border-amber-800/10 bg-gradient-to-br from-amber-50/80 to-white p-4 dark:border-amber-800/30 dark:from-amber-950/20 dark:to-slate-900">
            <div className="mb-3 flex items-center gap-2"><span className="grid h-7 w-7 place-items-center rounded-lg bg-amber-500 text-xs font-black text-emerald-950">02</span><div><h4 className="text-sm font-extrabold text-emerald-950 dark:text-emerald-100">Satuan & harga resmi</h4><p className="text-xs text-slate-500">Kuantitas fisik memakai konversi khusus SKU; harga ditetapkan Pusat.</p></div></div>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">PCS per karton<input required min={1} step={1} type="number" value={form.pcsPerCarton} onChange={(e) => setForm({ ...form, pcsPerCarton: e.target.value })} className={`${field} text-base font-bold tabular-nums focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15`}/></label>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">Harga per PCS<input readOnly value={unitPrice(Number(form.priceCarton), Number(form.pcsPerCarton)) || ""} aria-describedby="pcs-price-rule" className={`${field} text-base font-bold tabular-nums bg-emerald-50 dark:bg-slate-800`}/><span id="pcs-price-rule" className="mt-1 block text-[11px] font-normal text-slate-500">Otomatis: harga karton ÷ isi karton, dibulatkan ke rupiah terdekat.</span></label>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">Harga per karton<input required min={1} step={1} type="number" value={form.priceCarton} onChange={(e) => setForm({ ...form, priceCarton: e.target.value })} className={`${field} text-base font-bold tabular-nums focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15`}/></label>
            </div>
            {editing ? <label className="mt-4 block text-xs font-semibold text-slate-700 dark:text-slate-200">Jadwalkan harga (opsional)<input type="datetime-local" value={form.scheduledEffectiveAt} onChange={(e) => setForm({ ...form, scheduledEffectiveAt: e.target.value })} className={`${field} mt-1`}/><span className="mt-1 block text-[11px] font-normal text-slate-500">Kosongkan agar harga berlaku segera. Jadwal memakai waktu lokal perangkat.</span></label> : null}
          </div>
          <label className="block cursor-pointer rounded-2xl border border-dashed border-emerald-700/35 bg-emerald-50/60 p-4 transition hover:border-emerald-600 hover:bg-emerald-50 dark:bg-emerald-950/20">
            <span className="flex items-center gap-2 text-sm font-extrabold text-emerald-900 dark:text-emerald-100"><ImagePlus size={17}/>{formPhoto ? "Ganti foto yang dipilih" : editing?.photoFileId ? "Tambah foto / jadikan foto utama" : "Pilih foto produk"}</span>
            <span className="mt-1 block text-xs text-slate-600 dark:text-slate-300">JPEG, PNG, atau WebP · maksimal 10 MB. Foto diunggah setelah master tersimpan.</span>
            <input className="mt-3 block w-full text-xs" type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setFormPhoto(event.currentTarget.files?.[0] ?? null)}/>
            {formPhoto ? <span className="mt-2 block truncate text-xs font-semibold text-emerald-800 dark:text-emerald-200">{formPhoto.name}</span> : null}
          </label>
          {save.isError ? <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200">{save.error.message}</p> : null}
          <div className="flex flex-wrap gap-2"><button disabled={save.isPending} className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-800 to-emerald-600 px-5 py-3 text-sm font-extrabold text-white shadow-md shadow-emerald-900/15 transition hover:-translate-y-0.5 hover:shadow-lg disabled:translate-y-0 disabled:opacity-50">{save.isPending ? <RefreshCw size={16} className="animate-spin"/> : <Check size={17}/>} {save.isPending ? "Menyimpan katalog…" : editing ? "Simpan perubahan" : "Simpan produk baru"}</button><button type="button" onClick={closeForm} className="rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">Batal</button></div>
        </div>
        <aside className="space-y-3">
          <div className="rounded-2xl bg-gradient-to-br from-emerald-950 via-emerald-900 to-emerald-700 p-5 text-white shadow-md">
            <p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-amber-300">Pratinjau katalog</p><h4 className="mt-3 text-lg font-extrabold">{form.name.trim() || "Nama produk"}</h4><p className="mt-1 font-mono text-xs text-emerald-100/75">{form.sku.trim() || "SKU-000"}</p>
            <div className="mt-5 grid grid-cols-2 gap-2"><div className="rounded-xl border border-white/10 bg-white/10 p-3"><p className="text-[10px] uppercase tracking-wide text-emerald-100/70">Harga PCS</p><p className="mt-1 text-sm font-extrabold text-white">{rupiah(unitPrice(Number(form.priceCarton), Number(form.pcsPerCarton)) || null)}</p></div><div className="rounded-xl border border-amber-300/20 bg-amber-300/10 p-3"><p className="text-[10px] uppercase tracking-wide text-amber-200/80">Harga karton</p><p className="mt-1 text-sm font-extrabold text-amber-100">{rupiah(Number(form.priceCarton) || null)}</p></div></div>
            <div className="mt-3 flex items-center justify-between rounded-xl bg-black/15 px-3 py-2.5 text-xs"><span className="text-emerald-100/80">Konversi kemasan</span><strong className="text-amber-200">1 karton = {Number(form.pcsPerCarton) || 0} PCS</strong></div>
          </div>
          <div className="rounded-2xl border border-emerald-800/10 bg-emerald-50/70 p-4 dark:border-emerald-800/30 dark:bg-emerald-950/25"><p className="text-xs font-bold text-emerald-900 dark:text-emerald-100">Perubahan harga</p><p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">Harga baru masuk sebagai versi efektif saat ini. Riwayat harga sebelumnya tetap tersimpan pada katalog.</p></div>
        </aside>
      </form>
    </section> : null}
    <section className="nka-gradient-card p-5">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3"><div><h3 className="text-lg font-bold text-emerald-950 dark:text-white">Katalog produk</h3><p className="text-sm text-slate-500">{products.isLoading ? "Memuat katalog…" : `${rows.length} produk`}</p></div><label className="relative"><span className="sr-only">Cari produk</span><Search size={16} className="absolute left-3 top-3 text-slate-500"/><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari SKU, nama, merek…" className="rounded-xl border bg-white/80 py-2 pl-9 pr-3 text-sm dark:bg-slate-900/70"/></label></div>
      {products.isError ? <div role="alert" className="flex items-center gap-2 text-sm text-red-700"><span>{products.error.message}</span><button type="button" onClick={() => void products.refetch()}><RefreshCw size={15}/><span className="sr-only">Muat ulang</span></button></div> : null}
      {!products.isLoading && !products.isError && rows.length === 0 ? <p className="rounded-xl border border-dashed p-6 text-center text-sm text-slate-500">{search ? "Produk tidak ditemukan." : "Belum ada produk pada katalog."}</p> : null}
      {rows.length ? <div className="overflow-x-auto rounded-xl border border-emerald-900/10"><table className="w-full text-left text-sm"><thead className="bg-emerald-900/[0.05]"><tr>{["Foto", "SKU", "Produk", "Merek / kategori", "Isi karton", "Harga PCS", "Harga karton", "Status", "Riwayat harga", ...(canManage ? ["Tindakan"] : [])].map((label) => <th key={label} className="whitespace-nowrap px-3 py-3 font-semibold">{label}</th>)}</tr></thead><tbody>{rows.map((product) => <tr key={product.id} className="border-t border-emerald-900/10 dark:border-slate-700"><td className="px-3 py-2"><div className="flex flex-col items-center gap-1"><ProductPhoto fileId={product.photoFileId ?? null} name={product.name}/>{canManage ? <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-emerald-700/20 px-2 py-1 text-[10px] font-bold text-emerald-800 hover:bg-emerald-50"><ImagePlus size={13}/>{photoUpload.isPending ? "Unggah…" : product.photoFileId ? "Ganti / tambah foto" : "Tambah foto"}<input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" disabled={photoUpload.isPending} onChange={(event) => { const file = event.currentTarget.files?.[0]; if (file) photoUpload.mutate({ productId: product.id, file }); event.currentTarget.value = ""; }}/></label> : null}</div></td><td className="px-3 py-3 font-mono text-xs">{product.sku}</td><td className="px-3 py-3 font-semibold">{product.name}{product.barcode ? <span className="block text-xs font-normal text-slate-500">Barcode {product.barcode}</span> : null}</td><td className="px-3 py-3">{product.brand ?? "—"}<span className="block text-xs text-slate-500">{product.category ?? "—"}</span></td><td className="px-3 py-3">{product.pcsPerCarton} PCS</td><td className="px-3 py-3">{rupiah(product.pricePcs)}</td><td className="px-3 py-3">{rupiah(product.priceCarton)}</td><td className="px-3 py-3"><span className={`rounded-full px-2 py-1 text-xs font-semibold ${product.isActive ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>{product.isActive ? "Aktif" : "Nonaktif"}</span></td><td className="px-3 py-3"><button type="button" onClick={() => setHistoryProduct(product)} className="inline-flex items-center gap-1 rounded-lg border border-emerald-700/20 px-2 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 dark:text-emerald-200"><History size={14}/>Lihat</button></td>{canManage ? <td className="px-3 py-3"><div className="flex gap-1"><button type="button" aria-label={`Ubah ${product.name}`} onClick={() => beginEdit(product)} className="rounded-lg p-2 text-emerald-800 hover:bg-emerald-50"><Pencil size={16}/></button><button type="button" aria-label={product.isActive ? `Nonaktifkan ${product.name}` : `Aktifkan ${product.name}`} disabled={status.isPending || (!product.isActive && !product.photoFileId)} title={!product.isActive && !product.photoFileId ? "Tambahkan foto sebelum mengaktifkan" : undefined} onClick={() => { if (window.confirm(`${product.isActive ? "Nonaktifkan" : "Aktifkan kembali"} ${product.name}?`)) status.mutate(product); }} className="rounded-lg p-2 text-amber-800 hover:bg-amber-50 disabled:opacity-50">{product.isActive ? <Ban size={16}/> : <Check size={16}/>}</button></div></td> : null}</tr>)}</tbody></table></div> : null}
      {historyProduct ? <div role="dialog" aria-modal="true" aria-labelledby="price-history-title" className="fixed inset-0 z-50 grid place-items-center bg-slate-950/50 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) setHistoryProduct(null); }}><section className="max-h-[85vh] w-full max-w-2xl overflow-hidden rounded-2xl border border-emerald-700/15 bg-white shadow-2xl dark:bg-slate-950"><header className="flex items-start justify-between gap-3 border-b border-emerald-900/10 bg-gradient-to-r from-emerald-950 to-emerald-800 p-5 text-white"><div><p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-amber-300">Riwayat versi harga</p><h3 id="price-history-title" className="mt-1 text-lg font-extrabold">{historyProduct.name}</h3><p className="font-mono text-xs text-white/70">{historyProduct.sku}</p></div><button type="button" aria-label="Tutup riwayat harga" onClick={() => setHistoryProduct(null)} className="rounded-lg p-2 text-white/80 hover:bg-white/10"><X size={18}/></button></header><div className="max-h-[65vh] space-y-3 overflow-y-auto p-5">{priceHistory.isLoading ? <p role="status" className="py-8 text-center text-sm text-slate-500">Memuat riwayat…</p> : priceHistory.isError ? <div role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">{priceHistory.error.message}<button type="button" onClick={() => void priceHistory.refetch()} className="ml-2 font-bold underline">Coba lagi</button></div> : priceHistory.data?.length ? priceHistory.data.map((version, index) => { const scheduled = new Date(version.effectiveAt).getTime() > Date.now(); const current = !scheduled && !priceHistory.data?.slice(0, index).some((prior) => new Date(prior.effectiveAt).getTime() <= Date.now()); return <article key={version.id} className="rounded-xl border border-emerald-900/10 bg-emerald-50/50 p-4 dark:bg-slate-900"><div className="flex flex-wrap items-center justify-between gap-2"><span className="font-mono text-xs font-bold text-emerald-900 dark:text-emerald-200">{version.versionCode}</span><span className={`rounded-full px-2 py-1 text-[10px] font-bold ${scheduled ? "bg-amber-100 text-amber-800" : current ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>{scheduled ? "Terjadwal" : current ? "Harga berlaku" : "Riwayat"}</span></div><p className="mt-2 text-sm font-bold">{rupiah(version.pricePcs)} / PCS <span className="text-slate-400">·</span> {rupiah(version.priceCarton)} / karton</p><p className="mt-1 text-xs text-slate-500">Berlaku {new Date(version.effectiveAt).toLocaleString("id-ID")} · {version.pcsPerCarton} PCS/karton</p></article> }) : <p className="rounded-xl border border-dashed p-6 text-center text-sm text-slate-500">Belum ada riwayat harga untuk produk ini.</p>}</div></section></div> : null}
    </section>
  </div>;
}

function ProductPhoto({ fileId, name }: { fileId: string | null; name: string }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    let active = true;
    let objectUrl = "";
    if (!fileId) { setSrc(""); return; }
    const token = getToken();
    void fetch(`${API_BASE}/api/v1/files/${fileId}/download`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
      .then(async (response) => {
        if (!response.ok) throw new Error("Foto tidak tersedia");
        return URL.createObjectURL(await response.blob());
      })
      .then((url) => { objectUrl = url; if (active) setSrc(url); else URL.revokeObjectURL(url); })
      .catch(() => { if (active) setSrc(""); });
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [fileId]);
  return src ? <img src={src} alt={name} loading="lazy" className="h-14 w-14 rounded-xl border border-emerald-900/10 bg-white object-contain p-1" /> : <span aria-label="Foto produk belum tersedia" title="Foto produk belum tersedia" className="grid h-14 w-14 place-items-center rounded-xl border border-dashed border-slate-300 bg-slate-50 text-[10px] text-slate-400">Tanpa foto</span>;
}

function TaxonomyRow({ item, disabled, onSave, onToggle }: { item: NamedOption; disabled: boolean; onSave: (name: string) => void; onToggle: () => void }) {
  const [name, setName] = useState(item.name);
  useEffect(() => setName(item.name), [item.name]);
  return <form className="flex items-center gap-2 rounded-xl border border-emerald-900/10 p-2 dark:border-slate-700" onSubmit={(event) => { event.preventDefault(); const next = name.trim(); if (next && next !== item.name) onSave(next); }}><input aria-label={`Nama ${item.name}`} value={name} onChange={(event) => setName(event.target.value)} className="min-w-0 flex-1 rounded-lg border bg-white px-2 py-1.5 text-sm dark:bg-slate-900"/><button type="submit" disabled={disabled || !name.trim() || name.trim() === item.name} className="rounded-lg border px-2 py-1.5 text-xs font-bold disabled:opacity-40">Simpan</button><button type="button" disabled={disabled} onClick={onToggle} className={`rounded-lg px-2 py-1.5 text-xs font-bold ${item.isActive ? "bg-emerald-100 text-emerald-900" : "bg-slate-100 text-slate-600"}`}>{item.isActive ? "Aktif" : "Nonaktif"}</button></form>;
}
