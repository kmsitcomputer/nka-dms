import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiFetch } from "../lib/api";

type Row = Record<string, unknown>;
type Column = { key: string; label: string; format?: (value: unknown, row: Row) => string };
type ResourceConfig = { columns: Column[]; searchKeys: string[] };

const resourceConfig: Record<string, ResourceConfig> = {
  "/api/v1/branches": {
    columns: [
      { key: "code", label: "Kode cabang" }, { key: "name", label: "Nama cabang" },
      { key: "address", label: "Alamat" }, { key: "phone", label: "Telepon" },
      { key: "isActive", label: "Status", format: (value) => value ? "Aktif" : "Nonaktif" },
    ], searchKeys: ["code", "name", "address", "phone"],
  },
  "/api/v1/products": {
    columns: [
      { key: "sku", label: "SKU" }, { key: "name", label: "Nama produk" },
      { key: "brand", label: "Merek" }, { key: "category", label: "Kategori" },
      { key: "pcsPerCarton", label: "PCS per karton", format: number },
      { key: "isActive", label: "Status", format: (value) => value ? "Aktif" : "Nonaktif" },
    ], searchKeys: ["sku", "name", "brand", "category"],
  },
  "/api/v1/customers": {
    columns: [
      { key: "name", label: "Nama pelanggan" }, { key: "address", label: "Alamat" },
      { key: "phone", label: "Telepon" }, { key: "isActive", label: "Status", format: (value) => value ? "Aktif" : "Nonaktif" },
    ], searchKeys: ["name", "address", "phone"],
  },
  "/api/v1/inventory/balances": {
    columns: [
      { key: "branchCode", label: "Cabang" }, { key: "sku", label: "SKU" },
      { key: "name", label: "Nama produk" }, { key: "qtyPcs", label: "Stok (PCS)", format: number },
      { key: "display", label: "Jumlah kemasan", format: (_value, row) => {
        const display = row.display as { cartons?: unknown; pcs?: unknown } | undefined;
        return `${fmt(display?.cartons)} karton · ${fmt(display?.pcs)} PCS`;
      } },
    ], searchKeys: ["branchCode", "sku", "name"],
  },
  "/api/v1/sales-verifications/pending": {
    columns: [
      { key: "transactionNumber", label: "Nomor transaksi" },
      { key: "subtotal", label: "Total", format: money },
      { key: "transactionAt", label: "Waktu transaksi", format: dateTime },
    ], searchKeys: ["transactionNumber"],
  },
  "/api/v1/fees/summary": {
    columns: [
      { key: "feeDate", label: "Tanggal", format: dateOnly },
      { key: "scope", label: "Cakupan" }, { key: "amountIdr", label: "Fee final", format: money },
      { key: "paidIdr", label: "Dibayar", format: money }, { key: "outstandingIdr", label: "Belum dibayar", format: money },
      { key: "overpaidIdr", label: "Kelebihan bayar", format: money },
    ], searchKeys: ["feeDate", "scope"],
  },
  "/api/v1/expenses": {
    columns: [
      { key: "expenseDate", label: "Tanggal", format: dateOnly }, { key: "amountIdr", label: "Jumlah", format: money },
      { key: "status", label: "Status" }, { key: "settlementDisposition", label: "Penyelesaian" },
      { key: "salesLiabilityIdr", label: "Beban Sales", format: money },
    ], searchKeys: ["expenseDate", "status", "settlementDisposition"],
  },
};

export function ResourceListPage({ title, path, roleCode }: { title: string; path: string; roleCode?: string }) {
  const queryClient = useQueryClient();
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const pageSize = 20;
  const config = resourceConfig[path];
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["list", path],
    queryFn: () => apiFetch<unknown[]>(path),
  });
  const verify = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/v1/sales-transactions/${id}/verify`, { method: "POST" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["list", path] }),
  });

  const rows = (data ?? []).filter(isRecord);
  const filtered = useMemo(() => rows.filter((row) => config.searchKeys.some((key) => {
    const value = row[key];
    return (typeof value === "string" || typeof value === "number") && String(value).toLocaleLowerCase("id-ID").includes(query.toLocaleLowerCase("id-ID"));
  })), [data, query, config]);
  const pageCount = Math.ceil(filtered.length / pageSize);
  const visible = filtered.slice(page * pageSize, (page + 1) * pageSize);

  return (
    <section className="nka-gradient-card p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-lg font-semibold text-emerald-900 dark:text-emerald-100">{title}</h2><p className="mt-1 text-sm text-slate-500">{isLoading ? "Memuat data…" : `${fmt(filtered.length)} data`}</p></div>
        <label className="grid gap-1 text-sm"><span>Cari {title.toLocaleLowerCase("id-ID")}</span><input value={query} onChange={(event) => { setQuery(event.target.value); setPage(0); }} placeholder={`Cari ${title.toLocaleLowerCase("id-ID")}`} className="min-w-56 rounded-xl border border-emerald-700/20 bg-white/80 px-3 py-2 text-sm dark:bg-slate-900/70" /></label>
      </div>
      {isLoading ? <p role="status">Memuat…</p> : null}
      {isError ? <p role="alert" className="text-red-600">{error instanceof Error ? error.message : "Data gagal dimuat."}</p> : null}
      {!config ? <p role="alert" className="text-red-600">Konfigurasi tampilan {title} belum tersedia.</p> : null}
      {!isLoading && !isError && filtered.length === 0 ? <p className="rounded-xl bg-white/50 p-5 text-center text-slate-500 dark:bg-slate-950/20">{query ? "Data tidak ditemukan." : `Belum ada ${title.toLocaleLowerCase("id-ID")}.`}</p> : null}
      {visible.length > 0 && config ? (
        <div className="overflow-auto rounded-xl border border-emerald-800/10">
          <table className="w-full text-sm">
            <thead><tr className="bg-emerald-900/[0.04] text-left dark:bg-white/[0.04]">{config.columns.map((column) => <th key={column.key} className="whitespace-nowrap px-3 py-2.5 font-semibold">{column.label}</th>)}{path === "/api/v1/sales-verifications/pending" && ["CENTRAL", "BRANCH_ADMIN"].includes(roleCode ?? "") ? <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Tindakan</th> : null}</tr></thead>
            <tbody>{visible.map((row, index) => <tr key={String(row.id ?? `${page}-${index}`)} className="border-t border-slate-200/60 dark:border-slate-700/60">{config.columns.map((column) => <td key={column.key} className="max-w-72 truncate px-3 py-2.5" title={formatValue(column, row)}>{formatValue(column, row)}</td>)}{path === "/api/v1/sales-verifications/pending" && ["CENTRAL", "BRANCH_ADMIN"].includes(roleCode ?? "") ? <td className="whitespace-nowrap px-3 py-2.5"><button type="button" disabled={verify.isPending} onClick={() => { if (window.confirm(`Verifikasi transaksi ${String(row.transactionNumber ?? "")}?`)) verify.mutate(String(row.id)); }} className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">Verifikasi</button></td> : null}</tr>)}</tbody>
          </table>
        </div>
      ) : null}
      {verify.isError ? <p role="alert" className="mt-3 text-sm text-red-700">{verify.error instanceof Error ? verify.error.message : "Verifikasi transaksi gagal."}</p> : null}
      {pageCount > 1 ? <div className="mt-4 flex items-center justify-end gap-3 text-sm"><button type="button" disabled={page === 0} onClick={() => setPage((value) => Math.max(0, value - 1))} className="rounded-lg px-3 py-2 disabled:opacity-40">Sebelumnya</button><span>Halaman {page + 1} dari {pageCount}</span><button type="button" disabled={page + 1 >= pageCount} onClick={() => setPage((value) => Math.min(pageCount - 1, value + 1))} className="rounded-lg px-3 py-2 disabled:opacity-40">Berikutnya</button></div> : null}
    </section>
  );
}

function isRecord(value: unknown): value is Row { return typeof value === "object" && value !== null && !Array.isArray(value); }
function formatValue(column: Column, row: Row) { const value = row[column.key]; if (column.format) return column.format(value, row); if (value == null || value === "") return "—"; if (typeof value === "string" || typeof value === "number") return String(value); return "—"; }
function fmt(value: unknown) { return typeof value === "number" && Number.isFinite(value) ? new Intl.NumberFormat("id-ID").format(value) : "0"; }
function number(value: unknown) { return fmt(value); }
function money(value: unknown) { return typeof value === "number" ? new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(value) : "—"; }
function dateTime(value: unknown) { return typeof value === "string" ? new Date(value).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" }) : "—"; }
function dateOnly(value: unknown) { return typeof value === "string" ? new Date(value).toLocaleDateString("id-ID", { timeZone: "Asia/Jakarta" }) : "—"; }
