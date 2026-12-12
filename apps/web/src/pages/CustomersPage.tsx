import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, LocateFixed, MapPinned, Pencil, Plus, RotateCcw, Search, UserRound, X } from "lucide-react";
import { Map, Marker, NavigationControl, setWorkerUrl } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";

import { apiFetch, uploadImage } from "../lib/api";
import { MAP_STYLE_DARK, MAP_STYLE_LIGHT } from "../lib/mapStyles";
import { useThemeStore } from "../stores/theme";

setWorkerUrl(workerUrl);

type Customer = { id: string; name: string; address: string; phone: string; branchId: string; isActive: boolean; photoFileId: string | null; latitude: number | null; longitude: number | null };
const field = "mt-1 w-full rounded-xl border border-emerald-700/20 bg-white/90 px-3 py-2.5 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/15 dark:bg-slate-900/70";

export function CustomersPage({ roleCode }: { roleCode: string }) {
  const qc = useQueryClient();
  const dark = useThemeStore((state) => state.theme === "dark");
  const mapHost = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<Map | null>(null);
  const markerRef = useRef<Marker | null>(null);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Customer | null>(null);
  const [form, setForm] = useState({ name: "", address: "", phone: "", latitude: "", longitude: "" });
  const [photo, setPhoto] = useState<File | null>(null);
  const [message, setMessage] = useState("");
  const canEdit = ["CENTRAL", "BRANCH_OWNER", "BRANCH_ADMIN", "SALES"].includes(roleCode);
  const customers = useQuery({ queryKey: ["customers-management"], queryFn: () => apiFetch<Customer[]>("/api/v1/customers?limit=200&includeInactive=true") });
  const rows = useMemo(() => (customers.data ?? []).filter((item) => `${item.name} ${item.phone} ${item.address}`.toLocaleLowerCase("id-ID").includes(search.toLocaleLowerCase("id-ID"))), [customers.data, search]);
  const save = useMutation({
    mutationFn: async () => {
      if (!selected) throw new Error("Pilih pelanggan yang akan diubah.");
      const photoFileId = photo ? (await uploadImage(photo)).id : undefined;
      return apiFetch(`/api/v1/customers/${selected.id}`, { method: "PATCH", body: JSON.stringify({ name: form.name.trim(), address: form.address.trim(), phone: form.phone.trim(), ...(form.latitude && form.longitude ? { latitude: Number(form.latitude), longitude: Number(form.longitude) } : {}), ...(photoFileId ? { photoFileId } : {}) }) });
    },
    onSuccess: async () => { setMessage("Data pelanggan berhasil diperbarui."); setSelected(null); setPhoto(null); await qc.invalidateQueries({ queryKey: ["customers-management"] }); await qc.invalidateQueries({ queryKey: ["sales-customers"] }); },
    onError: (error) => setMessage(error instanceof Error ? error.message : "Data pelanggan tidak dapat diperbarui."),
  });
  const status = useMutation({ mutationFn: (customer: Customer) => apiFetch(`/api/v1/customers/${customer.id}/${customer.isActive ? "deactivate" : "activate"}`, { method: "POST" }), onSuccess: () => qc.invalidateQueries({ queryKey: ["customers-management"] }), onError: (error) => setMessage(error instanceof Error ? error.message : "Status pelanggan tidak berubah.") });

  useEffect(() => {
    if (!selected || !mapHost.current) return;
    mapRef.current?.remove(); markerRef.current = null;
    const latitude = Number(form.latitude) || -6.9175;
    const longitude = Number(form.longitude) || 107.6191;
    const map = new Map({ container: mapHost.current, style: dark ? MAP_STYLE_DARK : MAP_STYLE_LIGHT, center: [longitude, latitude], zoom: form.latitude && form.longitude ? 16 : 12 });
    map.addControl(new NavigationControl({ showCompass: true }), "top-right");
    const marker = new Marker({ color: "#d4a72c", draggable: true }).setLngLat([longitude, latitude]).addTo(map);
    map.on("click", (event) => { const { lat, lng } = event.lngLat; marker.setLngLat([lng, lat]); setForm((old) => ({ ...old, latitude: lat.toFixed(6), longitude: lng.toFixed(6) })); });
    marker.on("dragend", () => { const point = marker.getLngLat(); setForm((old) => ({ ...old, latitude: point.lat.toFixed(6), longitude: point.lng.toFixed(6) })); });
    mapRef.current = map; markerRef.current = marker;
    return () => { map.remove(); mapRef.current = null; markerRef.current = null; };
  // The map is created when the edit target or theme changes; marker moves are handled by map events.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.id, dark]);

  function edit(customer: Customer) {
    setMessage(""); setSelected(customer); setPhoto(null);
    setForm({ name: customer.name, address: customer.address, phone: customer.phone, latitude: customer.latitude == null ? "" : String(customer.latitude), longitude: customer.longitude == null ? "" : String(customer.longitude) });
  }

  return <div className="space-y-4">
    <section className="nka-glass flex flex-wrap items-center justify-between gap-3 border-t-4 border-t-amber-400 p-5">
      <div><p className="text-xs font-extrabold uppercase tracking-[0.16em] text-emerald-700 dark:text-emerald-300">Master Data · Cakupan akun</p><h2 className="mt-1 text-xl font-extrabold text-emerald-950 dark:text-white">Pelanggan & warung</h2><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Data tetap milik cabang, dapat diperbarui oleh pengguna dengan akses pelanggan.</p></div>
      {canEdit ? <Link to="/customers/register" className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white shadow transition hover:-translate-y-0.5 hover:bg-emerald-800"><Plus size={17}/>Daftarkan pelanggan</Link> : null}
    </section>
    {message ? <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-100">{message}</p> : null}
    {selected ? <section className="overflow-hidden rounded-2xl border border-emerald-800/15 bg-white shadow-lg dark:border-emerald-700/30 dark:bg-slate-950">
      <header className="flex items-center justify-between gap-4 bg-gradient-to-r from-emerald-950 via-emerald-800 to-emerald-700 px-5 py-4 text-white"><div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-white/10 text-amber-300"><Pencil size={18}/></span><div><p className="text-[10px] font-extrabold uppercase tracking-[0.17em] text-amber-300">Edit data pelanggan</p><h3 className="font-extrabold">{selected.name}</h3></div></div><button type="button" onClick={() => setSelected(null)} aria-label="Tutup formulir" className="grid h-9 w-9 place-items-center rounded-xl hover:bg-white/10"><X size={18}/></button></header>
      <form className="grid gap-4 p-5 md:grid-cols-2" onSubmit={(event) => { event.preventDefault(); setMessage(""); save.mutate(); }}>
        <label className="text-xs font-semibold">Nama pelanggan / warung<input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={field}/></label>
        <label className="text-xs font-semibold">Nomor telepon<input required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={field}/></label>
        <label className="text-xs font-semibold md:col-span-2">Alamat lengkap<textarea required rows={2} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className={field}/></label>
        <div className="rounded-2xl border border-emerald-800/10 bg-gradient-to-br from-emerald-50/70 to-white p-4 dark:border-emerald-800/30 dark:from-emerald-950/30 dark:to-slate-900 md:col-span-2"><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><div><h4 className="flex items-center gap-2 text-sm font-extrabold text-emerald-950 dark:text-emerald-100"><MapPinned size={16}/>Titik lokasi pelanggan</h4><p className="mt-1 text-xs text-slate-500">Klik peta atau geser pin emas untuk menyimpan posisi terbaru.</p></div><button type="button" onClick={() => { if (!navigator.geolocation) { setMessage("Browser tidak mendukung GPS."); return; } navigator.geolocation.getCurrentPosition((position) => setForm((old) => ({ ...old, latitude: position.coords.latitude.toFixed(6), longitude: position.coords.longitude.toFixed(6) })), () => setMessage("Lokasi GPS tidak dapat diakses."), { enableHighAccuracy: true, timeout: 12000 }); }} className="inline-flex items-center gap-2 rounded-xl border border-emerald-700/20 bg-white px-3 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-50 dark:bg-slate-900 dark:text-emerald-100"><LocateFixed size={15}/>Gunakan GPS</button></div><div ref={mapHost} className="h-64 overflow-hidden rounded-xl border border-emerald-900/15" aria-label="Peta untuk memilih lokasi pelanggan"/><div className="mt-3 grid grid-cols-2 gap-3"><label className="text-xs font-semibold">Latitude<input type="number" step="any" min={-90} max={90} value={form.latitude} onChange={(e) => setForm({ ...form, latitude: e.target.value })} className={field}/></label><label className="text-xs font-semibold">Longitude<input type="number" step="any" min={-180} max={180} value={form.longitude} onChange={(e) => setForm({ ...form, longitude: e.target.value })} className={field}/></label></div><p className="mt-2 text-[11px] text-slate-500">© OpenStreetMap · OpenFreeMap · MapLibre</p></div>
        <label className="text-xs font-semibold md:col-span-2"><span className="flex items-center gap-2"><Camera size={15}/>Ganti foto warung <span className="font-normal text-slate-500">opsional · JPEG, PNG atau WebP</span></span><input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} className="mt-2 block w-full rounded-xl border border-dashed border-emerald-700/30 bg-emerald-50/40 p-3 text-sm dark:bg-slate-900/50"/>{selected.photoFileId && !photo ? <span className="mt-1 block text-[11px] font-normal text-emerald-800 dark:text-emerald-200">Foto saat ini tersimpan. Pilih file hanya jika ingin menggantinya.</span> : null}</label>
        {save.isError ? <p role="alert" className="text-sm text-red-700 md:col-span-2">{save.error.message}</p> : null}
        <div className="flex flex-wrap gap-2 md:col-span-2"><button disabled={save.isPending} className="rounded-xl bg-gradient-to-r from-emerald-800 to-emerald-600 px-5 py-2.5 text-sm font-extrabold text-white shadow disabled:opacity-50">{save.isPending ? "Menyimpan…" : "Simpan pembaruan"}</button><button type="button" onClick={() => setSelected(null)} className="rounded-xl border px-4 py-2.5 text-sm font-semibold">Batal</button></div>
      </form>
    </section> : null}
    <section className="nka-gradient-card p-5">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3"><div><h3 className="text-lg font-bold text-emerald-950 dark:text-white">Daftar pelanggan</h3><p className="text-sm text-slate-500">{customers.isLoading ? "Memuat data…" : `${rows.length} pelanggan dalam cakupan`}</p></div><label className="relative"><span className="sr-only">Cari pelanggan</span><Search size={16} className="absolute left-3 top-3 text-slate-500"/><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari nama, telepon, alamat…" className="rounded-xl border bg-white/80 py-2 pl-9 pr-3 text-sm dark:bg-slate-900/70"/></label></div>
      {customers.isError ? <p role="alert" className="text-sm text-red-700">{customers.error.message}</p> : null}
      {!customers.isLoading && !customers.isError && !rows.length ? <div className="rounded-2xl border border-dashed border-emerald-800/20 bg-white/40 p-8 text-center dark:bg-slate-950/20"><span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-emerald-100 text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-200"><UserRound size={23}/></span><p className="mt-3 font-bold text-emerald-950 dark:text-white">{search ? "Pelanggan tidak ditemukan" : "Belum ada pelanggan pada cakupan ini"}</p>{canEdit && !search ? <Link to="/customers/register" className="mt-2 inline-flex font-semibold text-emerald-800 underline dark:text-emerald-200">Daftarkan pelanggan pertama →</Link> : null}</div> : null}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{rows.map((customer) => <article key={customer.id} className="group rounded-2xl border border-emerald-800/10 bg-white/70 p-4 transition hover:-translate-y-0.5 hover:border-emerald-600/30 hover:shadow-md dark:border-slate-700 dark:bg-slate-900/50"><div className="flex items-start gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-emerald-700 to-emerald-500 text-white"><UserRound size={19}/></span><div className="min-w-0 flex-1"><h4 className="truncate font-extrabold text-emerald-950 dark:text-white">{customer.name}</h4><p className="text-sm text-slate-600 dark:text-slate-300">{customer.phone}</p></div><span className={`rounded-full px-2 py-1 text-[10px] font-bold ${customer.isActive ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-600"}`}>{customer.isActive ? "AKTIF" : "NONAKTIF"}</span></div><p className="mt-3 min-h-10 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{customer.address}</p><div className="mt-3 flex items-center justify-between gap-2 border-t border-emerald-900/10 pt-3 dark:border-slate-700"><span className="truncate text-[11px] text-slate-500">{customer.latitude != null && customer.longitude != null ? <Link to="/customers/map" className="inline-flex items-center gap-1 text-emerald-800 hover:underline dark:text-emerald-200"><MapPinned size={13}/>Lokasi tersimpan</Link> : "Lokasi belum diatur"}</span>{canEdit ? <div className="flex gap-1"><button type="button" aria-label={`Ubah ${customer.name}`} onClick={() => edit(customer)} className="rounded-lg p-2 text-emerald-800 hover:bg-emerald-50 dark:text-emerald-200 dark:hover:bg-emerald-950/50"><Pencil size={15}/></button><button type="button" aria-label={customer.isActive ? `Nonaktifkan ${customer.name}` : `Aktifkan ${customer.name}`} disabled={status.isPending} onClick={() => { if (window.confirm(`${customer.isActive ? "Nonaktifkan" : "Aktifkan kembali"} ${customer.name}? Riwayat transaksi tidak dihapus.`)) status.mutate(customer); }} className="rounded-lg p-2 text-amber-800 hover:bg-amber-50 disabled:opacity-50 dark:text-amber-200 dark:hover:bg-amber-950/50">{customer.isActive ? <X size={15}/> : <RotateCcw size={15}/>}</button></div> : null}</div></article>)}</div>
    </section>
  </div>;
}
