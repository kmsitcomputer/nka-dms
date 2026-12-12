import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiFetch } from "../lib/api";

type Customer = { id: string; name: string; phone: string };
type Account = { id: string; customerId: string; customerName: string; username: string; activatedAt: string };

export function PartnerAccountsPage() {
  const qc = useQueryClient();
  const customers = useQuery({ queryKey: ["partner-account-customers"], queryFn: () => apiFetch<Customer[]>("/api/v1/customers") });
  const accounts = useQuery({ queryKey: ["partner-accounts"], queryFn: () => apiFetch<Account[]>("/api/v1/partner-accounts") });
  const [customerId, setCustomerId] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const linked = new Set((accounts.data ?? []).map((account) => account.customerId));
  const activate = useMutation({
    mutationFn: () => apiFetch("/api/v1/partner-accounts", { method: "POST", body: JSON.stringify({ customerId, username, email: email || undefined, temporaryPassword: password }) }),
    onSuccess: async () => { setMessage("Akun Mitra aktif. Pengguna wajib mengganti password sementara saat login pertama."); setCustomerId(""); setUsername(""); setEmail(""); setPassword(""); await qc.invalidateQueries({ queryKey: ["partner-accounts"] }); },
    onError: (error) => setMessage(error instanceof Error ? error.message : "Akun Mitra tidak dapat diaktifkan."),
  });
  return <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(22rem,0.8fr)]">
    <section className="nka-gradient-card p-5">
      <h2 className="mb-2 text-lg font-semibold text-emerald-900 dark:text-emerald-100">Aktifkan akun Mitra</h2>
      <p className="mb-4 text-sm text-slate-600 dark:text-slate-300">Akun ditautkan ke pelanggan terdaftar. Password sementara harus diganti saat login pertama.</p>
      <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); setMessage(""); activate.mutate(); }}>
        <label className="block text-sm">Pelanggan terdaftar
          <select required value={customerId} onChange={(e) => setCustomerId(e.target.value)} className="mt-1 w-full rounded-xl border border-emerald-700/20 bg-white/80 px-3 py-2 dark:bg-slate-900/70">
            <option value="">Pilih pelanggan</option>{customers.data?.filter((customer) => !linked.has(customer.id)).map((customer) => <option key={customer.id} value={customer.id}>{customer.name} · {customer.phone}</option>)}
          </select>
        </label>
        <label className="block text-sm">Username<input required autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} className="mt-1 w-full rounded-xl border border-emerald-700/20 bg-white/80 px-3 py-2 dark:bg-slate-900/70" /></label>
        <label className="block text-sm">Email (opsional)<input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1 w-full rounded-xl border border-emerald-700/20 bg-white/80 px-3 py-2 dark:bg-slate-900/70" /></label>
        <label className="block text-sm">Password sementara (minimal 8 karakter)<input required minLength={8} type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className="mt-1 w-full rounded-xl border border-emerald-700/20 bg-white/80 px-3 py-2 dark:bg-slate-900/70" /></label>
        {message ? <p role="status" className="text-sm text-emerald-800">{message}</p> : null}
        <button disabled={activate.isPending} className="rounded-xl bg-emerald-700 px-4 py-2 font-semibold text-white disabled:opacity-50">{activate.isPending ? "Mengaktifkan…" : "Aktifkan akun"}</button>
      </form>
    </section>
    <section className="nka-gradient-card p-5">
      <h2 className="mb-4 text-lg font-semibold text-emerald-900 dark:text-emerald-100">Akun Mitra aktif</h2>
      {accounts.isLoading ? <p>Memuat akun…</p> : null}
      {accounts.error ? <p role="alert" className="text-red-700">{accounts.error.message}</p> : null}
      {!accounts.isLoading && (accounts.data?.length ?? 0) === 0 ? <p className="text-sm text-slate-500">Belum ada akun Mitra pada scope ini.</p> : null}
      <ul className="space-y-2">{accounts.data?.map((account) => <li key={account.id} className="rounded-xl border border-emerald-700/15 p-3"><strong>{account.customerName}</strong><p className="text-sm text-slate-600 dark:text-slate-300">{account.username}</p><time className="text-xs text-slate-500">Aktif sejak {new Date(account.activatedAt).toLocaleString("id-ID")}</time></li>)}</ul>
    </section>
  </div>;
}
