import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Crosshair, Save } from "lucide-react";
import { apiFetch } from "../lib/api";

type SystemSettings = Record<string, unknown> & { gps_validation_radius?: { radiusMeters?: number } };

export function SystemSettingsPage({ roleCode }: { roleCode: string }) {
  const queryClient = useQueryClient();
  const settings = useQuery({
    queryKey: ["system-settings"],
    queryFn: () => apiFetch<SystemSettings>("/api/v1/system/settings"),
    enabled: roleCode === "CENTRAL",
  });
  const [radius, setRadius] = useState("");
  const [message, setMessage] = useState("");
  useEffect(() => {
    const value = settings.data?.gps_validation_radius?.radiusMeters;
    setRadius(typeof value === "number" && value > 0 ? String(value) : "");
  }, [settings.data]);

  const save = useMutation({
    mutationFn: () => apiFetch<{ radiusMeters: number }>("/api/v1/system/settings/gps-validation-radius", {
      method: "PUT", body: JSON.stringify({ radiusMeters: Number(radius) }),
    }),
    onSuccess: async (result) => {
      setMessage(`Radius validasi GPS tersimpan: ${result.radiusMeters} meter.`);
      await queryClient.invalidateQueries({ queryKey: ["system-settings"] });
    },
    onError: (error) => setMessage(error instanceof Error ? error.message : "Konfigurasi gagal disimpan."),
  });

  if (roleCode !== "CENTRAL") return <section className="rounded-2xl border border-red-200 bg-white p-6 text-red-800">Pengaturan sistem hanya tersedia untuk Pusat.</section>;
  return <div className="space-y-5">
    <header className="nka-glass rounded-2xl border-t-4 border-amber-400 p-6">
      <p className="text-xs font-bold uppercase tracking-[.16em] text-emerald-700 dark:text-emerald-300">Administrasi · Pusat</p>
      <h2 className="mt-1 text-2xl font-extrabold text-emerald-950 dark:text-white">Konfigurasi validasi GPS</h2>
      <p className="mt-1 max-w-3xl text-sm text-slate-600 dark:text-slate-300">Atur jarak toleransi antara posisi Sales saat check-in dan koordinat pelanggan. Di luar radius sistem memberi peringatan dan meminta alasan; kunjungan tetap dapat dicatat.</p>
    </header>
    <section className="rounded-2xl border border-emerald-900/10 bg-white p-6 shadow-sm dark:border-emerald-800 dark:bg-slate-900">
      <div className="flex items-start gap-3"><span className="rounded-xl bg-emerald-100 p-3 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200"><Crosshair size={22}/></span><div><h3 className="font-bold text-emerald-950 dark:text-white">Radius kunjungan Sales</h3><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Nilai disimpan dalam meter dan langsung dipakai validasi check-in online maupun sinkronisasi offline.</p></div></div>
      {settings.isLoading ? <p className="mt-5 text-sm text-slate-500">Memuat konfigurasi…</p> : null}
      {settings.isError ? <div role="alert" className="mt-5 flex items-center gap-2 rounded-xl bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950/40 dark:text-red-200"><AlertCircle size={17}/>{settings.error instanceof Error ? settings.error.message : "Konfigurasi tidak dapat dimuat."}<button type="button" className="ml-auto font-bold underline" onClick={() => void settings.refetch()}>Coba lagi</button></div> : null}
      {!settings.isLoading && !settings.isError && !settings.data?.gps_validation_radius ? <p className="mt-5 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:bg-amber-950/30 dark:text-amber-100">Radius belum dikonfigurasi. Check-in kunjungan belum dapat disinkronkan sampai Pusat menyimpan nilai yang ditetapkan.</p> : null}
      {!settings.isLoading && !settings.isError && typeof settings.data?.gps_validation_radius?.radiusMeters === "number" ? <p className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm font-semibold text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-100">Radius aktif saat ini: {settings.data.gps_validation_radius.radiusMeters} meter.</p> : null}
      <form className="mt-5 flex flex-wrap items-end gap-3" onSubmit={(event) => { event.preventDefault(); setMessage(""); save.mutate(); }}>
        <label className="grid min-w-56 gap-1.5 text-sm font-semibold text-slate-800 dark:text-slate-100">Batas toleransi GPS (meter)<input aria-label="Batas toleransi GPS dalam meter" type="number" inputMode="decimal" min="0.1" step="any" required value={radius} onChange={(event) => setRadius(event.target.value)} placeholder="Masukkan nilai radius" className="rounded-xl border border-emerald-900/20 bg-white px-3 py-2.5 dark:border-emerald-700 dark:bg-slate-950"/><span className="text-xs font-normal text-slate-500">Harus lebih besar dari 0 meter.</span></label>
        <button type="submit" disabled={!radius || !Number.isFinite(Number(radius)) || Number(radius) <= 0 || save.isPending || settings.isLoading} className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 font-bold text-white hover:bg-emerald-800 disabled:opacity-50"><Save size={17}/>{save.isPending ? "Menyimpan…" : "Simpan konfigurasi"}</button>
      </form>
      {message ? <p role="status" className={`mt-4 rounded-xl p-3 text-sm ${save.isError ? "bg-red-50 text-red-800 dark:bg-red-950/40 dark:text-red-200" : "bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-100"}`}>{message}</p> : null}
    </section>
  </div>;
}
