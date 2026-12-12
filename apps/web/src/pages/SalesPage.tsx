import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";

import { API_BASE, apiFetch, getToken, uploadImage } from "../lib/api";

type Customer = { id: string; name: string; phone: string };
type CatalogItem = { id: string; sku: string; name: string; pricePcs: number; priceCarton: number; pcsPerCarton: number; photoFileId?: string | null };
type Transaction = { id: string; transactionNumber: string; status: string; subtotal: number; transactionAt: string; customerName?: string | null };
type Line = { productId: string; quantity: number; unit: "pcs" | "carton" };
type CorrectionLine = { productId: string; qtyPcs: number; unitPricePcs: number };
type CorrectionPayment = { method: string; amount: number };
type TransactionDetail = { id: string; transactionNumber: string; status: string; subtotal: number; customerId?: string | null; customerName?: string | null; transactionType: string; items: (CorrectionLine & { sku: string; productName: string })[]; payments: (CorrectionPayment & { attachmentFileId?: string | null })[] };

const rupiah = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });

export function SalesPage({ roleCode }: { roleCode: string }) {
  const client = useQueryClient();
  const [searchParams] = useSearchParams();
  const retail = roleCode === "SALES_RETAIL";
  const customers = useQuery({ queryKey: ["sales-customers", roleCode], queryFn: () => apiFetch<Customer[]>("/api/v1/customers"), enabled: !retail });
  const catalog = useQuery({ queryKey: ["sales-catalog"], queryFn: () => apiFetch<CatalogItem[]>("/api/v1/pricing/catalog") });
  const history = useQuery({ queryKey: ["sales-history"], queryFn: () => apiFetch<Transaction[]>("/api/v1/sales-transactions") });
  const [customerId, setCustomerId] = useState("");
  const routeCustomerId = searchParams.get("customerId") ?? "";
  useEffect(() => {
    if (routeCustomerId && customers.data?.some((customer) => customer.id === routeCustomerId)) setCustomerId(routeCustomerId);
  }, [routeCustomerId, customers.data]);
  const [transactionType, setTransactionType] = useState("canvassing");
  const [method, setMethod] = useState("cash");
  const [attachment, setAttachment] = useState<File | null>(null);
  const [lines, setLines] = useState<Line[]>([{ productId: "", quantity: 1, unit: "pcs" }]);
  const [formError, setFormError] = useState("");
  const [editingId, setEditingId] = useState("");
  const [editingPayments, setEditingPayments] = useState<(CorrectionPayment & { attachmentFileId?: string | null })[]>([]);
  const [editMessage, setEditMessage] = useState("");
  const [correctionId, setCorrectionId] = useState("");
  const [correctionLines, setCorrectionLines] = useState<CorrectionLine[]>([]);
  const [correctionReason, setCorrectionReason] = useState("");
  const [correctionPayments, setCorrectionPayments] = useState<CorrectionPayment[]>([{ method: "cash", amount: 0 }]);
  const [correctionMessage, setCorrectionMessage] = useState("");
  const correctionDetail = useQuery({ queryKey: ["sales-correction-detail", correctionId], queryFn: () => apiFetch<TransactionDetail>(`/api/v1/sales-transactions/${correctionId}`), enabled: !!correctionId && ["CENTRAL", "BRANCH_ADMIN"].includes(roleCode) });
  const canCreateSale = ["CENTRAL", "BRANCH_ADMIN", "BRANCH_OWNER", "SALES", "SALES_RETAIL"].includes(roleCode);
  const canCorrectFinal = ["CENTRAL", "BRANCH_ADMIN"].includes(roleCode);
  const correctedTotal = correctionLines.reduce((sum, line) => sum + line.qtyPcs * line.unitPricePcs, 0);
  const correctedPaymentTotal = correctionPayments.reduce((sum, payment) => sum + payment.amount, 0);
  const editingPaymentTotal = editingPayments.reduce((sum, payment) => sum + payment.amount, 0);
  useEffect(() => {
    if (correctionDetail.data) {
      setCorrectionLines(correctionDetail.data.items.map(({ productId, qtyPcs, unitPricePcs }) => ({ productId, qtyPcs, unitPricePcs })));
      setCorrectionPayments(correctionDetail.data.payments.map(({ method, amount }) => ({ method, amount })));
      setCorrectionReason(""); setCorrectionMessage("");
    }
  }, [correctionDetail.data]);
  const correct = useMutation({
    mutationFn: () => apiFetch<{ status: string; subtotal: number }>(`/api/v1/sales-transactions/${correctionId}/corrections`, {
      method: "POST",
      body: JSON.stringify({ reason: correctionReason.trim(), items: correctionLines.map((line) => ({ productId: line.productId, qtyPcs: line.qtyPcs, unitPricePcs: line.unitPricePcs })), payments: correctionPayments }),
    }),
    onSuccess: async () => { setCorrectionMessage("Koreksi transaksi final tersimpan; stok, fee dan histori diperbarui oleh server."); await client.invalidateQueries({ queryKey: ["sales-history"] }); },
    onError: (error) => setCorrectionMessage(error instanceof Error ? error.message : "Koreksi gagal disimpan."),
  });
  const products = useMemo(() => new Map((catalog.data ?? []).map((item) => [item.id, item])), [catalog.data]);
  const correctionCatalog = useMemo(() => {
    const products = new Map<string, { id: string; sku: string; name: string; pricePcs: number }>((catalog.data ?? []).map((item) => [item.id, item]));
    for (const item of correctionDetail.data?.items ?? []) {
      if (!products.has(item.productId)) products.set(item.productId, { id: item.productId, sku: item.sku, name: item.productName, pricePcs: item.unitPricePcs });
    }
    return [...products.values()];
  }, [catalog.data, correctionDetail.data]);
  const canonicalQty = (line: Line) => line.quantity * (line.unit === "carton" ? products.get(line.productId)?.pcsPerCarton ?? 0 : 1);
  const lineTotal = (line: Line) => line.quantity * (line.unit === "carton" ? products.get(line.productId)?.priceCarton ?? 0 : products.get(line.productId)?.pricePcs ?? 0);
  const total = lines.reduce((sum, line) => sum + Math.max(0, lineTotal(line)), 0);
  const create = useMutation({
    mutationFn: async () => {
      setFormError("");
      const attachmentFileId = attachment ? (await uploadImage(attachment)).id : undefined;
      const body = {
        ...(!retail ? { customerId } : {}),
        transactionType,
        items: lines.map((line) => ({ productId: line.productId, qtyPcs: canonicalQty(line), qtyCartons: line.unit === "carton" ? line.quantity : 0 })),
        payments: editingId ? editingPayments.map((payment, index) => ({ method: payment.method, amount: payment.amount, ...((index === 0 && attachmentFileId) ? { attachmentFileId } : payment.attachmentFileId ? { attachmentFileId: payment.attachmentFileId } : {}) })) : [{ method, amount: total, ...(attachmentFileId ? { attachmentFileId } : {}) }],
      };
      return apiFetch<{ id: string; transactionNumber: string }>(editingId ? `/api/v1/sales-transactions/${editingId}` : "/api/v1/sales-transactions", {
        method: editingId ? "PATCH" : "POST",
        ...(!editingId ? { headers: { "Idempotency-Key": crypto.randomUUID() } } : {}),
        body: JSON.stringify(body),
      });
    },
    onSuccess: async () => {
      setCustomerId(""); setLines([{ productId: "", quantity: 1, unit: "pcs" }]); setAttachment(null); setEditingId(""); setEditingPayments([]); setEditMessage("");
      await client.invalidateQueries({ queryKey: ["sales-history"] });
    },
    onError: (error) => setFormError(error instanceof Error ? error.message : "Transaksi tidak dapat disimpan."),
  });
  const loadError = customers.error ?? catalog.error ?? history.error;
  const beginEdit = async (transaction: Transaction) => {
    setFormError(""); setEditMessage("");
    try {
      const detail = await apiFetch<TransactionDetail>(`/api/v1/sales-transactions/${transaction.id}`);
      if (!detail.payments.length) {
        setEditMessage("Rincian pembayaran transaksi tidak tersedia sehingga transaksi tidak dapat diedit.");
        return;
      }
      setEditingId(detail.id);
      setEditingPayments(detail.payments.map(({ method, amount, attachmentFileId }) => ({ method, amount, attachmentFileId })));
      setCustomerId(detail.customerId ?? ""); setTransactionType(detail.transactionType); setMethod(detail.payments[0].method);
      setLines(detail.items.map((item) => ({ productId: item.productId, quantity: item.qtyPcs, unit: "pcs" as const })));
      setAttachment(null);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (error) { setEditMessage(error instanceof Error ? error.message : "Transaksi gagal dimuat untuk diedit."); }
  };

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(22rem,0.8fr)]">
      {canCreateSale ? (
      <section className="nka-gradient-card p-5">
        <h2 className="mb-4 text-lg font-semibold text-emerald-900 dark:text-emerald-100">{editingId ? "Edit penjualan sebelum verifikasi" : "Catat penjualan"}</h2>
        {editingId ? <div role="status" className="mb-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/30 dark:text-amber-100">Transaksi dalam mode edit. Simpan akan mengirim ulang ke antrean verifikasi Admin. <button type="button" className="ml-2 underline" onClick={() => { setEditingId(""); setEditingPayments([]); setLines([{ productId: "", quantity: 1, unit: "pcs" }]); setCustomerId(""); }}>Batal edit</button></div> : null}
        {routeCustomerId && customerId === routeCustomerId ? <p role="status" className="mb-3 rounded-xl bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-100">Pesanan kunjungan untuk {customers.data?.find((item) => item.id === customerId)?.name ?? "toko terpilih"}. Pelanggan sudah dipilih dari rute kunjungan.</p> : null}
        {loadError ? <p role="alert" className="mb-3 text-sm text-red-700">{loadError instanceof Error ? loadError.message : "Data penjualan gagal dimuat."}</p> : null}
        <form className="space-y-4" onSubmit={(event) => {
          event.preventDefault();
          if ((!retail && !customerId) || total <= 0 || lines.some((line) => !line.productId || !Number.isSafeInteger(line.quantity) || line.quantity <= 0 || canonicalQty(line) <= 0)) {
            setFormError("Produk, kuantitas, dan harga wajib valid."); return;
          }
          if (editingId && (editingPayments.length === 0 || editingPayments.some((payment) => payment.amount <= 0) || editingPaymentTotal !== total)) { setFormError("Sesuaikan pembayaran agar jumlahnya sama persis dengan total transaksi."); return; }
          create.mutate();
        }}>
          {!retail ? <label className="block text-sm">Pelanggan
            <select required value={customerId} onChange={(event) => setCustomerId(event.target.value)} className="mt-1 w-full rounded-xl border border-emerald-700/20 bg-white/80 px-3 py-2 dark:bg-slate-900/70">
              <option value="">Pilih pelanggan</option>{customers.data?.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.phone}</option>)}
            </select>
          </label> : <div className="rounded-xl border border-emerald-700/15 bg-emerald-50/70 px-3 py-2 text-sm dark:bg-emerald-950/30">Penjualan langsung ke cabang · identitas dan cabang mengikuti akun Retail</div>}
          <label className="block text-sm">Jenis transaksi
            <select value={transactionType} onChange={(event) => setTransactionType(event.target.value)} className="mt-1 w-full rounded-xl border border-emerald-700/20 bg-white/80 px-3 py-2 dark:bg-slate-900/70">
              <option value="canvassing">Canvassing</option><option value="taking_order">Taking order</option>
            </select>
          </label>
          <div className="space-y-3">
            {lines.map((line, index) => { const product = products.get(line.productId); const qtyPcs = canonicalQty(line); return <article key={index} className="rounded-2xl border border-emerald-800/15 bg-white/80 p-3 shadow-sm dark:bg-slate-900/60">
              <div className="flex gap-3"><ProductThumb fileId={product?.photoFileId ?? null} name={product?.name ?? "Foto produk"}/><div className="min-w-0 flex-1"><label className="text-xs font-bold text-slate-600 dark:text-slate-300">Pilih produk
                <select required value={line.productId} onChange={(event) => setLines((old) => old.map((row, i) => i === index ? { ...row, productId: event.target.value } : row))} className="mt-1 w-full rounded-xl border border-emerald-700/20 bg-white px-3 py-2.5 text-sm dark:bg-slate-900">
                  <option value="">Cari / pilih SKU</option>{catalog.data?.map((item) => <option key={item.id} value={item.id}>{item.sku} · {item.name}</option>)}
                </select>
              </label>{product ? <div className="mt-1 flex flex-wrap gap-x-3 text-[11px] text-slate-500"><span>{product.pcsPerCarton} PCS/karton</span><span>{rupiah.format(product.pricePcs)}/PCS</span><span>{rupiah.format(product.priceCarton)}/karton</span></div> : null}</div>{lines.length > 1 ? <button type="button" aria-label="Hapus baris produk" onClick={() => setLines((old) => old.filter((_, i) => i !== index))} className="self-start rounded-lg px-2 py-1 text-xs font-semibold text-red-700 hover:bg-red-50">Hapus</button> : null}</div>
              <div className="mt-3 grid grid-cols-[1fr_7rem] gap-2"><div className="flex rounded-xl bg-emerald-50 p-1 dark:bg-emerald-950/40"><button type="button" onClick={() => setLines((old) => old.map((row, i) => i === index ? { ...row, unit: "pcs" } : row))} className={`flex-1 rounded-lg px-2 py-2 text-xs font-bold ${line.unit === "pcs" ? "bg-emerald-700 text-white shadow" : "text-emerald-900 dark:text-emerald-100"}`}>PCS</button><button type="button" disabled={!product} onClick={() => setLines((old) => old.map((row, i) => i === index ? { ...row, unit: "carton" } : row))} className={`flex-1 rounded-lg px-2 py-2 text-xs font-bold disabled:opacity-40 ${line.unit === "carton" ? "bg-emerald-700 text-white shadow" : "text-emerald-900 dark:text-emerald-100"}`}>Karton</button></div><label className="text-[11px] font-bold text-slate-500">Jumlah<input required min={1} step={1} type="number" value={line.quantity} onChange={(event) => setLines((old) => old.map((row, i) => i === index ? { ...row, quantity: Number(event.target.value) } : row))} className="mt-1 w-full rounded-xl border border-emerald-700/20 bg-white px-3 py-2 text-base font-bold dark:bg-slate-900" /></label></div>
              <div className="mt-2 flex items-center justify-between border-t border-emerald-900/10 pt-2 text-xs"><span className="text-slate-500">{product ? `${line.unit === "carton" ? `${line.quantity} karton · ` : ""}${qtyPcs.toLocaleString("id-ID")} PCS masuk stok` : "Pilih produk untuk melihat total"}</span><strong className="text-emerald-900 dark:text-emerald-100">{rupiah.format(product ? lineTotal(line) : 0)}</strong></div>
            </article>; })}
            <button type="button" onClick={() => setLines((old) => [...old, { productId: "", quantity: 1, unit: "pcs" }])} className="inline-flex items-center gap-2 rounded-xl border border-dashed border-emerald-700/30 px-4 py-3 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 dark:text-emerald-200"><span className="text-lg leading-none">+</span>Tambah produk</button>
          </div>
          {editingId ? <fieldset className="space-y-2 text-sm"><legend className="mb-2">Pembayaran transaksi</legend>{editingPayments.map((payment, index) => <div key={`edit-payment-${index}`} className="grid grid-cols-[1fr_8rem_auto] items-end gap-2 rounded-xl border p-2"><label>Metode<select value={payment.method} onChange={(event) => setEditingPayments((old) => old.map((row, i) => i === index ? { ...row, method: event.target.value } : row))} className="mt-1 w-full rounded-lg border p-2 dark:bg-slate-900"><option value="cash">Tunai</option><option value="bank_transfer">Transfer bank</option></select></label><label>Jumlah<input type="number" min={1} value={payment.amount} onChange={(event) => setEditingPayments((old) => old.map((row, i) => i === index ? { ...row, amount: Number(event.target.value) } : row))} className="mt-1 w-full rounded-lg border p-2 dark:bg-slate-900" /></label>{editingPayments.length > 1 ? <button type="button" onClick={() => setEditingPayments((old) => old.filter((_, i) => i !== index))} className="rounded-lg px-2 py-2 text-red-700">Hapus</button> : null}</div>)}<button type="button" onClick={() => setEditingPayments((old) => [...old, { method: "cash", amount: 1 }])} className="rounded-lg border px-3 py-1.5">Tambah metode pembayaran</button><p className={editingPaymentTotal === total ? "text-emerald-700" : "text-amber-700"}>Pembayaran {rupiah.format(editingPaymentTotal)} dari total {rupiah.format(total)}</p></fieldset> : <fieldset className="flex flex-wrap gap-4 text-sm"><legend className="mb-2">Pembayaran lunas</legend>
            <label className="flex items-center gap-2"><input type="radio" name="payment-method" value="cash" checked={method === "cash"} onChange={() => setMethod("cash")} />Tunai</label>
            <label className="flex items-center gap-2"><input type="radio" name="payment-method" value="bank_transfer" checked={method === "bank_transfer"} onChange={() => setMethod("bank_transfer")} />Transfer bank</label>
          </fieldset>}
          <label className="block text-sm">Foto nota / bukti transfer (opsional)
            <input type="file" accept="image/*" onChange={(event) => setAttachment(event.target.files?.[0] ?? null)} className="mt-1 block w-full text-sm" />
          </label>
          <div className="flex items-center justify-between border-t border-emerald-700/15 pt-3"><span>Total</span><strong>{rupiah.format(total)}</strong></div>
          {formError ? <p role="alert" className="text-sm text-red-700">{formError}</p> : null}
          {create.isSuccess ? <p role="status" className="text-sm text-emerald-800">Transaksi {create.data.transactionNumber} {editingId ? "diperbarui" : "tersimpan"} untuk verifikasi.</p> : null}
          <button type="submit" disabled={create.isPending || total <= 0} className="rounded-xl bg-emerald-700 px-4 py-2 font-semibold text-white disabled:opacity-50">{create.isPending ? "Menyimpan…" : editingId ? "Simpan perubahan" : "Simpan penjualan"}</button>
        </form>
      </section>
      ) : <section className="nka-gradient-card p-5"><h2 className="mb-2 text-lg font-semibold text-emerald-900 dark:text-emerald-100">Riwayat penjualan</h2><p className="text-sm text-slate-600 dark:text-slate-300">Role Gudang memiliki akses baca. Pencatatan transaksi hanya tersedia untuk role dengan izin sales.write.</p></section>}
      <section className="nka-gradient-card p-5">
        <h2 className="mb-4 text-lg font-semibold text-emerald-900 dark:text-emerald-100">Riwayat penjualan</h2>
        {history.isLoading ? <p>Memuat transaksi…</p> : null}
        {!history.isLoading && (history.data?.length ?? 0) === 0 ? <p className="text-sm text-slate-500">Belum ada transaksi.</p> : null}
        <div className="space-y-2">{history.data?.map((item) => <article key={item.id} className="rounded-xl border border-emerald-700/15 p-3 text-sm">
          <div className="flex justify-between gap-2"><strong>{item.transactionNumber}</strong><span>{item.status}</span></div>
          <div className="mt-1 font-semibold text-emerald-900 dark:text-emerald-100">{item.customerName || "Penjualan retail"}</div>
          <div className="mt-1 flex justify-between gap-2 text-slate-600 dark:text-slate-300"><time>{new Date(item.transactionAt).toLocaleString("id-ID")}</time><span>{rupiah.format(item.subtotal)}</span></div>
          {canCreateSale && ["draft", "pending_verification"].includes(item.status) && ["SALES", "SALES_RETAIL"].includes(roleCode) ? <button type="button" onClick={() => void beginEdit(item)} className="mt-3 rounded-lg border border-emerald-700/40 px-3 py-1.5 text-emerald-900 dark:text-emerald-200">Edit sebelum verifikasi</button> : null}
          {canCorrectFinal && item.status === "finalized" ? <button type="button" onClick={() => { correct.reset(); setCorrectionId(item.id); setCorrectionMessage(""); }} className="mt-3 rounded-lg border border-amber-700/40 px-3 py-1.5 text-amber-900 dark:text-amber-200">Koreksi transaksi final</button> : null}
        </article>)}</div>
        {editMessage ? <p role="status" className="mt-3 text-sm text-amber-800 dark:text-amber-200">{editMessage}</p> : null}
        {correctionId ? <section className="mt-4 rounded-2xl border border-amber-700/30 bg-amber-50/70 p-4 dark:bg-amber-950/20" aria-label="Koreksi transaksi final">
          <div className="flex flex-wrap items-start justify-between gap-2"><div><h3 className="font-semibold">Koreksi transaksi final</h3><p className="text-sm text-slate-600 dark:text-slate-300">Koreksi Admin dicatat langsung dengan alasan dan snapshot histori; tidak memerlukan persetujuan Pusat tambahan.</p></div><button type="button" onClick={() => setCorrectionId("")} className="rounded-lg border px-3 py-1">Tutup</button></div>
          {correctionDetail.isLoading ? <p className="mt-3">Memuat transaksi…</p> : null}
          {correctionDetail.isError ? <p role="alert" className="mt-3 text-red-700">{correctionDetail.error instanceof Error ? correctionDetail.error.message : "Detail transaksi gagal dimuat."}</p> : null}
          {correctionDetail.data ? <form className="mt-4 space-y-3" onSubmit={(event) => { event.preventDefault(); if (!correctionReason.trim() || correctedTotal <= 0 || correctedPaymentTotal !== correctedTotal || correctionPayments.some((payment) => payment.amount <= 0) || correctionLines.some((line) => !line.productId || line.qtyPcs < 1 || line.unitPricePcs < 0)) return; if (window.confirm(`Simpan koreksi final ${correctionDetail.data?.transactionNumber} dengan omzet ${rupiah.format(correctedTotal)}?`)) correct.mutate(); }}>
            <div className="space-y-2">{correctionLines.map((line, index) => <div key={`${correctionId}-${index}`} className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_6rem_9rem_auto]">
              <label className="text-xs">Produk<select required value={line.productId} onChange={(e) => setCorrectionLines((old) => old.map((row, i) => i === index ? { ...row, productId: e.target.value } : row))} className="mt-1 w-full rounded-lg border bg-white p-2 text-sm dark:bg-slate-900">{correctionCatalog.map((product) => <option key={product.id} value={product.id}>{product.sku} · {product.name}</option>)}</select></label>
              <label className="text-xs">Jumlah PCS<input required min={1} type="number" value={line.qtyPcs} onChange={(e) => setCorrectionLines((old) => old.map((row, i) => i === index ? { ...row, qtyPcs: Number(e.target.value) } : row))} className="mt-1 w-full rounded-lg border p-2 text-sm dark:bg-slate-900" /></label>
              <label className="text-xs">Harga / PCS<input required min={0} type="number" value={line.unitPricePcs} onChange={(e) => setCorrectionLines((old) => old.map((row, i) => i === index ? { ...row, unitPricePcs: Number(e.target.value) } : row))} className="mt-1 w-full rounded-lg border p-2 text-sm dark:bg-slate-900" /></label>
              {correctionLines.length > 1 ? <button type="button" onClick={() => setCorrectionLines((old) => old.filter((_, i) => i !== index))} className="self-end rounded-lg px-2 py-2 text-red-700">Hapus</button> : <span />}
            </div>)}
              <div className="flex flex-wrap items-center gap-3"><button type="button" onClick={() => setCorrectionLines((old) => [...old, { productId: catalog.data?.[0]?.id ?? "", qtyPcs: 1, unitPricePcs: catalog.data?.[0]?.pricePcs ?? 0 }])} disabled={!catalog.data?.length} className="rounded-lg border px-3 py-2 text-sm">Tambah produk</button><strong className="ml-auto">Total terkoreksi: {rupiah.format(correctedTotal)}</strong></div>
            </div>
            <label className="block text-sm">Alasan koreksi<input required minLength={3} value={correctionReason} onChange={(e) => setCorrectionReason(e.target.value)} className="mt-1 w-full rounded-lg border p-2 dark:bg-slate-900" /></label>
            <fieldset className="space-y-2"><legend className="text-sm font-medium">Pembayaran terkoreksi</legend>{correctionPayments.map((payment, index) => <div key={`payment-${index}`} className="grid grid-cols-[minmax(0,1fr)_minmax(7rem,0.8fr)_auto] gap-2"><label className="text-xs">Metode<select value={payment.method} onChange={(e) => setCorrectionPayments((old) => old.map((row, i) => i === index ? { ...row, method: e.target.value } : row))} className="mt-1 w-full rounded-lg border p-2 text-sm dark:bg-slate-900"><option value="cash">Tunai</option><option value="bank_transfer">Transfer bank</option></select></label><label className="text-xs">Jumlah IDR<input type="number" min={1} value={payment.amount} onChange={(e) => setCorrectionPayments((old) => old.map((row, i) => i === index ? { ...row, amount: Number(e.target.value) } : row))} className="mt-1 w-full rounded-lg border p-2 text-sm dark:bg-slate-900" /></label>{correctionPayments.length > 1 ? <button type="button" onClick={() => setCorrectionPayments((old) => old.filter((_, i) => i !== index))} className="self-end px-2 py-2 text-red-700">Hapus</button> : <span />}</div>)}<div className="flex flex-wrap items-center gap-3"><button type="button" onClick={() => setCorrectionPayments((old) => [...old, { method: "cash", amount: 1 }])} className="rounded-lg border px-3 py-2 text-sm">Tambah metode pembayaran</button><span className="ml-auto text-sm">Total pembayaran: {rupiah.format(correctedPaymentTotal)} {correctedPaymentTotal === correctedTotal ? "✓" : `· harus sama dengan ${rupiah.format(correctedTotal)}`}</span></div></fieldset>
            <div className="flex flex-wrap items-center gap-3"><button disabled={correct.isPending || correct.isSuccess || correctedTotal <= 0 || correctedPaymentTotal !== correctedTotal || !correctionReason.trim()} className="rounded-xl bg-amber-700 px-4 py-2 font-semibold text-white disabled:opacity-50">{correct.isPending ? "Menyimpan…" : correct.isSuccess ? "Koreksi tersimpan" : "Konfirmasi koreksi final"}</button>{correctionMessage ? <p role={correct.isError ? "alert" : "status"} className="text-sm">{correctionMessage}</p> : null}</div>
          </form> : null}
        </section> : null}
      </section>
    </div>
  );
}

function ProductThumb({ fileId, name }: { fileId: string | null; name: string }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    let active = true;
    let objectUrl = "";
    if (!fileId) { setSrc(""); return; }
    const token = getToken();
    void fetch(`${API_BASE}/api/v1/files/${fileId}/download`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
      .then(async (response) => { if (!response.ok) throw new Error("Foto tidak tersedia"); return URL.createObjectURL(await response.blob()); })
      .then((url) => { objectUrl = url; if (active) setSrc(url); else URL.revokeObjectURL(url); })
      .catch(() => { if (active) setSrc(""); });
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [fileId]);
  return src ? <img src={src} alt={name} className="h-20 w-16 shrink-0 rounded-xl border border-emerald-900/10 bg-white object-contain p-1"/> : <div aria-label="Foto produk belum tersedia" className="grid h-20 w-16 shrink-0 place-items-center rounded-xl border border-dashed bg-slate-50 text-center text-[9px] text-slate-400">Foto<br/>belum ada</div>;
}
