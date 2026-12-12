import { useMutation, useQuery } from "@tanstack/react-query";

import { apiFetch } from "../lib/api";
import { GlassSurface } from "../components/ui/Surface";

type Branch = { id: string; code: string; name: string };
type Customer = { id: string; name: string; branchId: string };

export function CustomerTransferPage({ roleCode }: { roleCode: string }) {
  const branches = useQuery({ queryKey: ["branches"], queryFn: () => apiFetch<Branch[]>("/api/v1/branches") });
  const customers = useQuery({ queryKey: ["customers-transfer"], queryFn: () => apiFetch<Customer[]>("/api/v1/customers") });
  const transfer = useMutation({
    mutationFn: (body: { customerId: string; toBranchId: string }) =>
      apiFetch<{ status: string }>("/api/v1/customer-reassignments", { method: "POST", body: JSON.stringify(body) }),
  });

  if (roleCode !== "CENTRAL") {
    return (
      <GlassSurface className="p-6 text-slate-700 dark:text-slate-200">
        Transfer pelanggan antar cabang hanya dapat dilakukan oleh Pusat.
      </GlassSurface>
    );
  }

  return (
    <GlassSurface className="p-6 space-y-4">
      <h2 className="text-lg font-semibold text-emerald-900 dark:text-emerald-100">Transfer Pelanggan Antar Cabang</h2>
      <p className="text-sm text-slate-600 dark:text-slate-400">
        Identitas pelanggan dan akun Mitra tetap; histori transaksi pada cabang asal tidak dipindahkan. Transfer dengan pesanan Mitra aktif ditolak hingga keputusan Owner (FAV-T08).
      </p>
      <form
        className="grid gap-4 md:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          const customerId = String(fd.get("customerId"));
          const toBranchId = String(fd.get("toBranchId"));
          transfer.mutate({ customerId, toBranchId });
        }}
      >
        <label className="block text-sm">
          Pelanggan
          <select name="customerId" required className="mt-1 w-full rounded-xl border px-3 py-2 dark:bg-slate-900/60">
            <option value="">Pilih pelanggan</option>
            {(customers.data ?? []).map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          Cabang tujuan
          <select name="toBranchId" required className="mt-1 w-full rounded-xl border px-3 py-2 dark:bg-slate-900/60">
            <option value="">Pilih cabang</option>
            {(branches.data ?? []).map((b) => (
              <option key={b.id} value={b.id}>{b.code} — {b.name}</option>
            ))}
          </select>
        </label>
        <div className="md:col-span-2">
          <button
            type="submit"
            disabled={transfer.isPending}
            className="rounded-xl bg-emerald-700 text-white px-4 py-2 font-medium disabled:opacity-60"
          >
            {transfer.isPending ? "Memproses…" : "Transfer"}
          </button>
        </div>
      </form>
      {transfer.isError ? <p className="text-red-600 text-sm">{transfer.error instanceof Error ? transfer.error.message : "Gagal"}</p> : null}
      {transfer.isSuccess ? <p className="text-emerald-700 text-sm">Transfer berhasil. Muat ulang daftar pelanggan jika diperlukan.</p> : null}
    </GlassSurface>
  );
}