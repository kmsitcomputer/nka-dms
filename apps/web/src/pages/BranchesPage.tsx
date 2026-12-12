import { useEffect, useMemo, useRef, useState } from "react";
import { Map, Marker, NavigationControl, setWorkerUrl } from "maplibre-gl";
import mapWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Check, MapPinned, Pencil, Plus, Search, X } from "lucide-react";
import { apiFetch } from "../lib/api";
import { MAP_STYLE_DARK, MAP_STYLE_LIGHT } from "../lib/mapStyles";
import { useThemeStore } from "../stores/theme";

setWorkerUrl(mapWorkerUrl);

type Branch = { id: string; code: string; name: string; address: string | null; phone: string | null; isActive: boolean; latitude: number | null; longitude: number | null };
type Form = { code: string; name: string; address: string; phone: string; latitude: number | null; longitude: number | null };
const blank: Form = { code: "", name: "", address: "", phone: "", latitude: null, longitude: null };
const input = "mt-1 w-full rounded-xl border border-emerald-800/15 bg-white/90 px-3 py-2.5 text-sm outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 dark:bg-slate-900/70";

export function BranchesPage({ roleCode }: { roleCode: string }) {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Branch | null>(null);
  const [form, setForm] = useState<Form>(blank);
  const [notice, setNotice] = useState("");
  const theme = useThemeStore((s) => s.theme);
  const central = roleCode === "CENTRAL";
  const query = useQuery({ queryKey: ["branch-management"], queryFn: () => apiFetch<Branch[]>("/api/v1/branches") });
  const rows = useMemo(() => (query.data ?? []).filter((b) => `${b.code} ${b.name} ${b.address ?? ""} ${b.phone ?? ""}`.toLocaleLowerCase("id-ID").includes(search.toLocaleLowerCase("id-ID"))), [query.data, search]);
  const close = () => { setFormOpen(false); setEditing(null); setForm(blank); };
  const save = useMutation({
    mutationFn: () => editing
      ? apiFetch(`/api/v1/branches/${editing.id}`, { method: "PATCH", body: JSON.stringify({ name: form.name.trim(), address: form.address.trim(), phone: form.phone.trim(), ...(form.latitude != null && form.longitude != null ? { latitude: form.latitude, longitude: form.longitude } : {}) }) })
      : apiFetch("/api/v1/branches", { method: "POST", body: JSON.stringify({ code: form.code.trim().toUpperCase(), name: form.name.trim(), address: form.address.trim(), phone: form.phone.trim(), ...(form.latitude != null && form.longitude != null ? { latitude: form.latitude, longitude: form.longitude } : {}) }) }),
    onSuccess: async () => { const text = editing ? "Profil cabang diperbarui." : "Cabang baru berhasil dibuat."; close(); setNotice(text); await qc.invalidateQueries({ queryKey: ["branch-management"] }); },
    onError: (e) => setNotice(e instanceof Error ? e.message : "Data cabang gagal disimpan."),
  });
  const active = useMutation({ mutationFn: (b: Branch) => apiFetch(`/api/v1/branches/${b.id}/${b.isActive ? "deactivate" : "activate"}`, { method: "POST" }), onSuccess: () => qc.invalidateQueries({ queryKey: ["branch-management"] }), onError: (e) => setNotice(e instanceof Error ? e.message : "Status cabang gagal diubah.") });
  const beginEdit = (b: Branch) => { setEditing(b); setForm({ code: b.code, name: b.name, address: b.address ?? "", phone: b.phone ?? "", latitude: b.latitude, longitude: b.longitude }); setFormOpen(true); setNotice(""); };

  return <div className="space-y-4">
    <section className="nka-glass flex flex-wrap items-center justify-between gap-4 border-t-4 border-t-amber-400 p-5"><div className="flex items-center gap-3"><span className="grid h-12 w-12 place-items-center rounded-2xl bg-emerald-800 text-amber-300"><Building2 size={22}/></span><div><p className="text-xs font-extrabold uppercase tracking-[.16em] text-emerald-700 dark:text-emerald-300">Struktur organisasi · Pusat</p><h2 className="text-xl font-extrabold text-emerald-950 dark:text-white">Kelola cabang</h2><p className="text-sm text-slate-600 dark:text-slate-300">Buat profil cabang, perbarui kontak, dan kendalikan status operasional.</p></div></div>{central ? <button type="button" onClick={() => { setEditing(null); setForm(blank); setFormOpen(true); setNotice(""); }} className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white shadow hover:bg-emerald-800"><Plus size={17}/>Cabang baru</button> : null}</section>
    {notice ? <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-100">{notice}</p> : null}
    {central && formOpen ? <section className="overflow-hidden rounded-2xl border border-emerald-800/15 bg-white shadow-lg dark:bg-slate-950"><header className="flex items-center justify-between bg-gradient-to-r from-emerald-950 via-emerald-800 to-emerald-700 px-5 py-4 text-white"><div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-white/10 text-amber-300"><MapPinned size={18}/></span><div><p className="text-[10px] font-extrabold uppercase tracking-widest text-amber-300">Administrasi cabang</p><h3 className="font-extrabold">{editing ? `Edit ${editing.name}` : "Daftarkan cabang"}</h3></div></div><button type="button" aria-label="Tutup" onClick={close} className="rounded-lg p-2 hover:bg-white/10"><X size={18}/></button></header><form className="grid gap-4 p-5 md:grid-cols-2" onSubmit={(e) => { e.preventDefault(); setNotice(""); save.mutate(); }}>
      <label className="text-xs font-semibold">Kode cabang<input required disabled={!!editing} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} placeholder="BDG-01" className={`${input} font-mono disabled:opacity-60`}/>{editing ? <span className="mt-1 block font-normal text-slate-500">Kode yang digunakan transaksi tidak dapat diubah.</span> : null}</label>
      <label className="text-xs font-semibold">Nama cabang<input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Bandung" className={input}/></label>
      <label className="text-xs font-semibold md:col-span-2">Alamat<textarea rows={2} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="Alamat kantor cabang" className={input}/></label>
      <label className="text-xs font-semibold">Telepon<input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="Nomor kontak" className={input}/></label>
      <div className="space-y-2 md:col-span-2"><div><p className="text-xs font-semibold">Lokasi cabang pada peta</p><p className="text-[11px] text-slate-500">Ketuk peta untuk menentukan koordinat lokasi cabang. Lokasi tersimpan akan muncul pada peta distribusi.</p></div><BranchLocationPicker point={form.latitude != null && form.longitude != null ? [form.longitude, form.latitude] : null} dark={theme === "dark"} onChange={(point) => setForm({ ...form, longitude: point[0], latitude: point[1] })}/><p className="text-[11px] text-emerald-800 dark:text-emerald-200">{form.latitude != null && form.longitude != null ? `Koordinat ${form.latitude.toFixed(6)}, ${form.longitude.toFixed(6)}` : "Koordinat belum dipilih"}</p></div>
      <div className="flex items-end gap-2"><button disabled={save.isPending} className="rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">{save.isPending ? "Menyimpan…" : editing ? "Simpan perubahan" : "Buat cabang"}</button><button type="button" onClick={close} className="rounded-xl border px-4 py-2.5 text-sm font-semibold">Batal</button></div>
    </form></section> : null}
    <section className="nka-gradient-card p-5"><div className="mb-4 flex flex-wrap items-end justify-between gap-3"><div><h3 className="text-lg font-extrabold text-emerald-950 dark:text-white">Jaringan cabang</h3><p className="text-sm text-slate-500">{query.isLoading ? "Memuat…" : `${rows.length} cabang dalam cakupan`}</p></div><label className="relative"><span className="sr-only">Cari cabang</span><Search size={16} className="absolute left-3 top-3 text-slate-500"/><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari kode, cabang, alamat…" className="rounded-xl border bg-white/80 py-2 pl-9 pr-3 text-sm dark:bg-slate-900/70"/></label></div>
      {query.isError ? <p role="alert" className="text-sm text-red-700">{query.error.message}</p> : null}{!query.isLoading && !rows.length ? <p className="rounded-xl border border-dashed p-7 text-center text-sm text-slate-500">{search ? "Cabang tidak ditemukan." : "Belum ada cabang dalam cakupan ini."}</p> : null}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{rows.map((b) => <article key={b.id} className="group rounded-2xl border border-emerald-900/10 bg-white/75 p-4 transition hover:-translate-y-0.5 hover:shadow-lg dark:border-slate-700 dark:bg-slate-900/50"><div className="flex items-start gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-emerald-800 to-emerald-500 text-white"><Building2 size={19}/></span><div className="min-w-0 flex-1"><p className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-300">{b.code}</p><h4 className="truncate font-extrabold text-emerald-950 dark:text-white">{b.name}</h4></div><span className={`rounded-full px-2 py-1 text-[10px] font-bold ${b.isActive ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-600"}`}>{b.isActive ? "AKTIF" : "NONAKTIF"}</span></div><p className="mt-3 min-h-10 text-xs text-slate-600 dark:text-slate-300">{b.address || "Alamat belum diisi"}</p><p className="text-xs text-slate-500">{b.phone || "Kontak belum diisi"}</p>{central ? <div className="mt-3 flex justify-end gap-1 border-t pt-3"><button type="button" onClick={() => beginEdit(b)} aria-label={`Edit ${b.name}`} className="rounded-lg p-2 text-emerald-800 hover:bg-emerald-50 dark:text-emerald-200"><Pencil size={16}/></button><button type="button" disabled={active.isPending} onClick={() => { if (window.confirm(`${b.isActive ? "Nonaktifkan" : "Aktifkan kembali"} cabang ${b.name}?`)) active.mutate(b); }} aria-label={b.isActive ? `Nonaktifkan ${b.name}` : `Aktifkan ${b.name}`} className="rounded-lg p-2 text-amber-800 hover:bg-amber-50 disabled:opacity-50">{b.isActive ? <X size={16}/> : <Check size={16}/>}</button></div> : null}</article>)}</div>
    </section>
  </div>;
}

function BranchLocationPicker({ point, dark, onChange }: { point: [number, number] | null; dark: boolean; onChange: (point: [number, number]) => void }) {
  const container = useRef<HTMLDivElement | null>(null);
  const instance = useRef<Map | null>(null);
  const marker = useRef<Marker | null>(null);
  const pointRef = useRef(point);
  pointRef.current = point;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  useEffect(() => {
    if (!container.current) return;
    const map = new Map({ container: container.current, style: dark ? MAP_STYLE_DARK : MAP_STYLE_LIGHT, center: pointRef.current ?? [107.6191, -6.9175], zoom: pointRef.current ? 14 : 10 });
    map.addControl(new NavigationControl(), "top-right");
    const move = (lng: number, lat: number) => {
      marker.current?.remove();
      marker.current = new Marker({ color: "#d4af37", draggable: true }).setLngLat([lng, lat]).addTo(map);
      marker.current.on("dragend", () => { const current = marker.current?.getLngLat(); if (current) onChangeRef.current([current.lng, current.lat]); });
      onChangeRef.current([lng, lat]);
    };
    map.on("click", (event) => move(event.lngLat.lng, event.lngLat.lat));
    if (pointRef.current) marker.current = new Marker({ color: "#d4af37", draggable: true }).setLngLat(pointRef.current).addTo(map);
    if (marker.current) marker.current.on("dragend", () => { const current = marker.current?.getLngLat(); if (current) onChangeRef.current([current.lng, current.lat]); });
    instance.current = map;
    return () => { marker.current?.remove(); map.remove(); instance.current = null; };
  }, [dark]);
  useEffect(() => { if (point && instance.current) { marker.current?.remove(); marker.current = new Marker({ color: "#d4af37", draggable: true }).setLngLat(point).addTo(instance.current); marker.current.on("dragend", () => { const current = marker.current?.getLngLat(); if (current) onChangeRef.current([current.lng, current.lat]); }); instance.current.flyTo({ center: point, zoom: 14 }); } }, [point?.[0], point?.[1]]);
  return <div ref={container} className="h-64 overflow-hidden rounded-xl border border-emerald-800/15" aria-label="Peta lokasi cabang"/>;
}
