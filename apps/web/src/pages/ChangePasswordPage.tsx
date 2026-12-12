import { FormEvent, useState } from "react";
import { apiFetch } from "../lib/api";

export function ChangePasswordPage() {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (newPassword.length < 8) {
      setError("Password baru minimal 8 karakter.");
      return;
    }
    if (newPassword !== confirmation) {
      setError("Konfirmasi password baru belum sama.");
      return;
    }
    setSaving(true);
    try {
      await apiFetch("/api/v1/auth/password/change", {
        method: "POST",
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      window.location.replace("/");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Password belum berhasil diperbarui.");
    } finally {
      setSaving(false);
    }
  }

  const input = "w-full rounded-xl border border-emerald-200/70 bg-white/90 px-3 py-2.5 text-slate-900 outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 dark:border-emerald-700/60 dark:bg-emerald-950/70 dark:text-white";
  return (
    <div className="min-h-screen flex items-center justify-center p-4 nka-login-backdrop">
      <section className="w-full max-w-[460px] nka-login-glass p-7 md:p-9 shadow-glass border border-white/30 dark:border-emerald-800/50">
        <img src="/brand/NKA-Logo-Resmi.png" alt="Niaga Kita Abadi" className="mx-auto w-full max-h-[112px] object-contain" />
        <div className="mt-5">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-700 dark:text-amber-400">Keamanan akun</p>
          <h1 className="mt-1 text-2xl font-black text-emerald-950 dark:text-emerald-50">Buat password baru</h1>
          <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-300">Password sementara harus diganti sebelum Anda membuka dashboard Niaga Kita.</p>
        </div>
        <form onSubmit={submit} className="mt-6 space-y-4">
          <label className="block text-sm font-semibold text-slate-700 dark:text-emerald-100">Password saat ini
            <input required type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} className={`${input} mt-1.5`} />
          </label>
          <label className="block text-sm font-semibold text-slate-700 dark:text-emerald-100">Password baru
            <input required minLength={8} type="password" autoComplete="new-password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} className={`${input} mt-1.5`} />
            <span className="mt-1 block text-xs font-normal text-slate-500 dark:text-slate-400">Minimal 8 karakter.</span>
          </label>
          <label className="block text-sm font-semibold text-slate-700 dark:text-emerald-100">Ulangi password baru
            <input required minLength={8} type="password" autoComplete="new-password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} className={`${input} mt-1.5`} />
          </label>
          {error ? <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">{error}</p> : null}
          <button type="submit" disabled={saving} className="w-full rounded-xl bg-gradient-to-r from-emerald-800 via-emerald-700 to-emerald-600 py-3 font-bold text-white shadow-lg shadow-emerald-900/20 transition hover:brightness-110 disabled:cursor-wait disabled:opacity-60">
            {saving ? "Menyimpan…" : "Simpan password baru"}
          </button>
        </form>
      </section>
    </div>
  );
}
