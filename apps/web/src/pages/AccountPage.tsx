import { FormEvent, useEffect, useState } from "react";
import { KeyRound, Save, ShieldCheck, UserRound } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "../lib/api";

type Profile = { fullName: string; email: string | null; phone: string | null };
const field = "mt-1 w-full rounded-xl border border-emerald-900/15 bg-white/90 px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 dark:border-emerald-700/50 dark:bg-slate-900/80 dark:text-white";

export function AccountPage({ username, roleName }: { username: string; roleName: string }) {
  const qc = useQueryClient();
  const profileQuery = useQuery({ queryKey: ["own-profile"], queryFn: () => apiFetch<Profile>("/api/v1/auth/profile") });
  const [profile, setProfile] = useState<Profile>({ fullName: "", email: "", phone: "" });
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  useEffect(() => {
    if (profileQuery.data) setProfile(profileQuery.data);
  }, [profileQuery.data]);

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setNotice(""); setSavingProfile(true);
    try {
      const updated = await apiFetch<Profile>("/api/v1/auth/profile", { method: "PATCH", body: JSON.stringify(profile) });
      setProfile(updated); setNotice("Profil berhasil diperbarui.");
      await Promise.all([qc.invalidateQueries({ queryKey: ["own-profile"] }), qc.invalidateQueries({ queryKey: ["me"] })]);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Profil belum berhasil disimpan."); }
    finally { setSavingProfile(false); }
  }

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setNotice("");
    if (newPassword.length < 8) { setError("Password baru minimal 8 karakter."); return; }
    if (newPassword !== confirmation) { setError("Konfirmasi password baru belum sama."); return; }
    setSavingPassword(true);
    try {
      await apiFetch("/api/v1/auth/password/change", { method: "POST", body: JSON.stringify({ currentPassword, newPassword }) });
      setCurrentPassword(""); setNewPassword(""); setConfirmation(""); setNotice("Password berhasil diubah.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Password belum berhasil diubah."); }
    finally { setSavingPassword(false); }
  }

  const card = "rounded-2xl border border-emerald-900/10 bg-white/80 p-5 shadow-sm dark:border-emerald-800/40 dark:bg-slate-950/55";
  return <div className="mx-auto max-w-5xl space-y-5 pb-8">
    <section className="nka-glass flex flex-wrap items-center gap-4 border-t-4 border-t-amber-400 p-5">
      <span className="grid h-12 w-12 place-items-center rounded-2xl bg-emerald-900 text-amber-300"><UserRound size={22}/></span>
      <div><p className="text-xs font-extrabold uppercase tracking-[.16em] text-emerald-700 dark:text-emerald-300">Pengaturan akun</p><h2 className="text-xl font-extrabold text-emerald-950 dark:text-white">Profil & keamanan</h2><p className="text-sm text-slate-600 dark:text-slate-300">Kelola informasi akun untuk {username} · {roleName}.</p></div>
    </section>
    {notice ? <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-100">{notice}</p> : null}
    {error ? <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">{error}</p> : null}
    <div className="grid gap-5 lg:grid-cols-2">
      <section className={card}>
        <div className="mb-4 flex items-center gap-3"><span className="rounded-xl bg-emerald-100 p-2 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200"><UserRound size={18}/></span><div><h3 className="font-extrabold text-emerald-950 dark:text-white">Informasi profil</h3><p className="text-xs text-slate-500 dark:text-slate-400">Username dan peran dikelola oleh administrator.</p></div></div>
        {profileQuery.isLoading ? <p className="py-8 text-sm text-slate-500">Memuat profil…</p> : profileQuery.isError ? <p role="alert" className="text-sm text-red-700">Profil tidak dapat dimuat. Muat ulang halaman untuk mencoba lagi.</p> : <form onSubmit={saveProfile} className="space-y-3">
          <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200">Nama lengkap<input required minLength={2} maxLength={120} autoComplete="name" value={profile.fullName} onChange={(e) => setProfile({ ...profile, fullName: e.target.value })} className={field}/></label>
          <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200">Email<input type="email" maxLength={254} autoComplete="email" value={profile.email ?? ""} onChange={(e) => setProfile({ ...profile, email: e.target.value })} className={field} placeholder="nama@perusahaan.com"/></label>
          <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200">Nomor telepon<input type="tel" maxLength={32} autoComplete="tel" value={profile.phone ?? ""} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} className={field} placeholder="08…"/></label>
          <button disabled={savingProfile || profileQuery.isLoading} className="inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-4 py-2.5 text-sm font-bold text-white shadow hover:bg-emerald-900 disabled:opacity-50"><Save size={16}/>{savingProfile ? "Menyimpan…" : "Simpan profil"}</button>
        </form>}
      </section>
      <section className={card}>
        <div className="mb-4 flex items-center gap-3"><span className="rounded-xl bg-amber-100 p-2 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200"><ShieldCheck size={18}/></span><div><h3 className="font-extrabold text-emerald-950 dark:text-white">Keamanan password</h3><p className="text-xs text-slate-500 dark:text-slate-400">Gunakan password minimal 8 karakter.</p></div></div>
        <form onSubmit={changePassword} className="space-y-3">
          <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200">Password saat ini<input required type="password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} className={field}/></label>
          <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200">Password baru<input required minLength={8} type="password" autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className={field}/></label>
          <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200">Ulangi password baru<input required minLength={8} type="password" autoComplete="new-password" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} className={field}/></label>
          <button disabled={savingPassword} className="inline-flex items-center gap-2 rounded-xl bg-amber-600 px-4 py-2.5 text-sm font-bold text-white shadow hover:bg-amber-700 disabled:opacity-50"><KeyRound size={16}/>{savingPassword ? "Menyimpan…" : "Ubah password"}</button>
        </form>
      </section>
    </div>
  </div>;
}
