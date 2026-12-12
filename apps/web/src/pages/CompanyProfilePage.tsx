import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Save } from "lucide-react";

import { apiFetch } from "../lib/api";

type CompanyProfile = {
  id: string;
  legalName: string;
  tradeName: string;
  tagline: string;
  motto: string;
  npwp: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
};
type Form = { [K in keyof Omit<CompanyProfile, "id">]: string };
const empty: Form = { legalName: "", tradeName: "", tagline: "", motto: "", npwp: "", address: "", phone: "", email: "" };
const fields: Array<{ key: keyof Form; label: string; type?: string; wide?: boolean }> = [
  { key: "legalName", label: "Nama badan hukum" },
  { key: "tradeName", label: "Nama dagang" },
  { key: "tagline", label: "Tagline" },
  { key: "motto", label: "Moto" },
  { key: "npwp", label: "NPWP" },
  { key: "phone", label: "Nomor telepon", type: "tel" },
  { key: "email", label: "Email perusahaan", type: "email" },
  { key: "address", label: "Alamat perusahaan", wide: true },
];

export function CompanyProfilePage({ roleCode }: { roleCode: string }) {
  const qc = useQueryClient();
  const [form, setForm] = useState<Form>(empty);
  const [message, setMessage] = useState("");
  const profile = useQuery({
    queryKey: ["company-profile"],
    queryFn: () => apiFetch<CompanyProfile>("/api/v1/company/profile"),
    enabled: roleCode === "CENTRAL",
  });

  useEffect(() => {
    if (profile.data) {
      const { id: _id, ...values } = profile.data;
      setForm({ ...empty, ...values, npwp: values.npwp ?? "", address: values.address ?? "", phone: values.phone ?? "", email: values.email ?? "" });
    }
  }, [profile.data]);

  const original = useMemo(() => {
    if (!profile.data) return "";
    const { id: _id, ...values } = profile.data;
    return JSON.stringify({ ...empty, ...values, npwp: values.npwp ?? "", address: values.address ?? "", phone: values.phone ?? "", email: values.email ?? "" });
  }, [profile.data]);
  const dirty = original !== "" && original !== JSON.stringify(form);

  const save = useMutation({
    mutationFn: () => apiFetch<CompanyProfile>("/api/v1/company/profile", {
      method: "PUT",
      // The existing handler applies COALESCE to nullable columns. Send an empty
      // string for cleared inputs so the stored value is actually cleared instead
      // of silently retaining the previous value.
      body: JSON.stringify(Object.fromEntries(Object.entries(form).map(([key, value]) => [key, value.trim()]))),
    }),
    onSuccess: async (result) => {
      setMessage("Profil perusahaan berhasil disimpan.");
      qc.setQueryData(["company-profile"], result);
      await qc.invalidateQueries({ queryKey: ["company-profile"] });
    },
    onError: (error) => setMessage(error instanceof Error ? error.message : "Profil perusahaan gagal disimpan."),
  });

  if (roleCode !== "CENTRAL") return <section className="rounded-2xl border border-red-200 bg-white p-6 text-red-800">Profil perusahaan hanya dapat dikelola Pusat.</section>;

  const input = "mt-1 min-h-11 w-full rounded-xl border border-emerald-900/15 bg-white px-3 py-2 text-sm outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15 dark:border-slate-700 dark:bg-slate-950";
  return <div className="space-y-5">
    <header className="nka-glass overflow-hidden border-t-4 border-t-amber-400">
      <div className="flex items-center gap-4 bg-gradient-to-r from-emerald-950 via-emerald-800 to-emerald-700 p-5 text-white sm:p-7">
        <span className="grid h-12 w-12 place-items-center rounded-2xl bg-white/10 text-amber-300"><Building2 size={24}/></span>
        <div><p className="text-[10px] font-extrabold uppercase tracking-[.18em] text-amber-300">Administrasi · Pusat</p><h2 className="text-xl font-black">Profil Perusahaan</h2><p className="text-sm text-emerald-50/80">Identitas legal dan kontak perusahaan yang digunakan Niaga Kita.</p></div>
      </div>
    </header>

    <section className="nka-gradient-card p-5 sm:p-7">
      {profile.isLoading ? <p role="status" className="py-8 text-center text-sm text-slate-500">Memuat profil perusahaan…</p> : null}
      {profile.isError ? <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:bg-rose-950/30 dark:text-rose-200">{profile.error instanceof Error ? profile.error.message : "Profil perusahaan tidak dapat dimuat."}<button type="button" onClick={() => void profile.refetch()} className="ml-3 font-bold underline">Coba lagi</button></div> : null}
      {profile.data ? <form className="space-y-5" onSubmit={(event) => { event.preventDefault(); setMessage(""); save.mutate(); }}>
        <div className="grid gap-4 sm:grid-cols-2">
          {fields.map(({ key, label, type = "text", wide }) => <label key={key} className={`block text-xs font-bold text-slate-700 dark:text-slate-200 ${wide ? "sm:col-span-2" : ""}`}>
            {label}
            {key === "address" ? <textarea aria-label={label} rows={3} value={form[key] ?? ""} onChange={(event) => setForm((old) => ({ ...old, [key]: event.target.value }))} className={input}/> : <input aria-label={label} type={type} value={form[key] ?? ""} onChange={(event) => setForm((old) => ({ ...old, [key]: event.target.value }))} className={input}/>}
          </label>)}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-emerald-900/10 pt-4 dark:border-slate-700">
          <p className="text-xs text-slate-500">Perubahan disimpan ke profil perusahaan dan dicatat pada audit sistem.</p>
          <button type="submit" disabled={!dirty || save.isPending || profile.isLoading} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-800 to-emerald-600 px-5 text-sm font-extrabold text-white shadow disabled:cursor-not-allowed disabled:opacity-50"><Save size={17}/>{save.isPending ? "Menyimpan…" : "Simpan profil"}</button>
        </div>
        {message ? <p role={save.isError ? "alert" : "status"} className={`rounded-xl p-3 text-sm ${save.isError ? "bg-rose-50 text-rose-800 dark:bg-rose-950/30 dark:text-rose-200" : "bg-emerald-50 text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-100"}`}>{message}</p> : null}
      </form> : null}
    </section>
  </div>;
}
