import { ThemedActivityIndicator } from "../../src/ui/ThemedActivityIndicator";
import { resolveMobileStyle } from "../../src/theme/resolveMobileStyle";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { Alert, Button, Image, Modal, ScrollView, Text, TextInput, View, StyleSheet, Pressable } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { ProductImage } from "../../src/ui/ProductImage";
import { API_BASE, apiFetch, getToken, uploadImageFromUri } from "../../src/api";
import { cacheBootstrap, enqueueOffline, readCachedEntities } from "../../src/offline/db";
import { useSession } from "../../src/session/SessionContext";
import { useMobileTheme } from "../../src/theme/ThemeContext";

type Customer = { id: string; name: string; phone?: string };
type CatalogItem = { id: string; sku: string; name: string; pricePcs: number; priceCarton: number; pcsPerCarton: number; photoFileId?: string | null };
type SaleLine = { productId: string; quantity: string; unit: "pcs" | "carton" };
type Tx = { id: string; transactionNumber: string; status: string; subtotal: number; customerName?: string | null };
type CorrectionLine = { productId: string; sku: string; name: string; qtyPcs: number; unitPricePcs: number };
type CorrectionPayment = { method: "cash" | "bank_transfer"; amount: number };
type TxDetail = Tx & { customerId?: string | null; transactionType: string; items: Array<{ productId: string; sku: string; productName: string; qtyPcs: number; unitPricePcs: number }>; payments: (CorrectionPayment & { attachmentFileId?: string | null })[] };

const rupiah = (n: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(n);

export default function SalesTab() {
  const { dark } = useMobileTheme();
  const { user } = useSession();
  const router = useRouter();
  const { customerId: routeCustomerId } = useLocalSearchParams<{ customerId?: string }>();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [history, setHistory] = useState<Tx[]>([]);
  const [customerId, setCustomerId] = useState("");
  const [lines, setLines] = useState<SaleLine[]>([{ productId: "", quantity: "1", unit: "pcs" }]);
  const [method, setMethod] = useState<"cash" | "bank_transfer">("cash");
  const [transactionType, setTransactionType] = useState("canvassing");
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [photoMime, setPhotoMime] = useState("image/jpeg");
  const [photoName, setPhotoName] = useState<string | undefined>();
  const [productPickerIndex, setProductPickerIndex] = useState<number | null>(null);
  const [productSearch, setProductSearch] = useState("");
  const [customerPickerOpen, setCustomerPickerOpen] = useState(false);
  const [customerSearch, setCustomerSearch] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [correction, setCorrection] = useState<TxDetail | null>(null);
  const [correctionLines, setCorrectionLines] = useState<CorrectionLine[]>([]);
  const [correctionPayments, setCorrectionPayments] = useState<CorrectionPayment[]>([]);
  const [correctionReason, setCorrectionReason] = useState("");
  const [correctionBusy, setCorrectionBusy] = useState(false);
  const [correctionSaved, setCorrectionSaved] = useState(false);
  const [correctionMessage, setCorrectionMessage] = useState("");
  const [editingId, setEditingId] = useState("");
  const [editingPayments, setEditingPayments] = useState<(CorrectionPayment & { attachmentFileId?: string | null })[]>([]);
  const [editMessage, setEditMessage] = useState("");

  // Keep the POS form aligned with the API's sales.write permission. Warehouse
  // has sales.read for reports/history, but must not see a direct-sale editor.
  const retail = user?.roleCode === "SALES_RETAIL";
  const canSell = user && ["SALES", "SALES_RETAIL", "BRANCH_ADMIN", "BRANCH_OWNER", "CENTRAL"].includes(user.roleCode);
  const canCorrectFinal = user && ["CENTRAL", "BRANCH_ADMIN"].includes(user.roleCode);
  const canonicalQty = (line: SaleLine) => Number(line.quantity) * (line.unit === "carton" ? catalog.find((p) => p.id === line.productId)?.pcsPerCarton ?? 0 : 1);
  const total = useMemo(() => lines.reduce((sum, line) => { const p = catalog.find((item) => item.id === line.productId); return sum + Math.max(0, line.quantity ? Number(line.quantity) : 0) * (line.unit === "carton" ? p?.priceCarton ?? 0 : p?.pricePcs ?? 0); }, 0), [lines, catalog]);
  const correctionTotal = correctionLines.reduce((sum, line) => sum + line.qtyPcs * line.unitPricePcs, 0);
  const correctionPaid = correctionPayments.reduce((sum, payment) => sum + payment.amount, 0);
  const editingPaid = editingPayments.reduce((sum, payment) => sum + payment.amount, 0);

  useEffect(() => {
    if (routeCustomerId && customers.some((customer) => customer.id === routeCustomerId)) setCustomerId(routeCustomerId);
  }, [routeCustomerId, customers]);

  const refresh = useCallback(() => {
    if (!canSell) return;
    setLoading(true);
    Promise.all([
      retail ? Promise.resolve("") : apiFetch<Customer[]>("/api/v1/customers").then((data) => {
        cacheBootstrap({ products: [], customers: data });
        setCustomers(data);
        return "";
      }).catch((e: unknown) => {
        const cached = readCachedEntities<Customer>("customer");
        setCustomers(cached);
        return cached.length
          ? "Koneksi pelanggan terputus; data tersimpan ditampilkan."
          : `Pelanggan gagal dimuat: ${e instanceof Error ? e.message : "periksa koneksi dan sesi Anda."}`;
      }),
      apiFetch<CatalogItem[]>("/api/v1/pricing/catalog").then((data) => {
        cacheBootstrap({ products: data, customers: [] });
        setCatalog(data);
        return "";
      }).catch((e: unknown) => {
        const cached = readCachedEntities<CatalogItem>("product");
        setCatalog(cached);
        return cached.length
          ? "Koneksi katalog terputus; katalog tersimpan ditampilkan."
          : `Katalog gagal dimuat: ${e instanceof Error ? e.message : "periksa koneksi dan sesi Anda."}`;
      }),
      apiFetch<Tx[]>("/api/v1/sales-transactions").then((data) => { setHistory(data); return ""; }).catch((e: unknown) => {
        setHistory([]);
        return `Riwayat gagal dimuat: ${e instanceof Error ? e.message : "periksa koneksi dan sesi Anda."}`;
      }),
    ])
      .then((messages) => setErr(messages.filter(Boolean).join(" ")))
      .catch((e: unknown) => setErr(e instanceof Error ? e.message : "Gagal memuat"))
      .finally(() => setLoading(false));
  }, [canSell, retail]);

  useFocusEffect(useCallback(() => { refresh(); }, [refresh]));

  async function pickPhoto() {
    const r = await ImagePicker.launchImageLibraryAsync({ quality: 0.7 });
    if (!r.canceled && r.assets[0]) {
      setPhotoUri(r.assets[0].uri);
      setPhotoMime(r.assets[0].mimeType ?? "image/jpeg");
      setPhotoName(r.assets[0].fileName ?? undefined);
    }
  }

  async function submitOnline() {
    if ((!retail && !customerId) || total <= 0 || lines.some((line) => !line.productId || !Number.isSafeInteger(Number(line.quantity)) || Number(line.quantity) <= 0 || canonicalQty(line) <= 0)) {
      setErr("Lengkapi produk dan jumlah PCS/karton yang valid.");
      return;
    }
    if (editingId && (editingPayments.length === 0 || editingPayments.some((payment) => payment.amount <= 0) || editingPaid !== total)) {
      setErr("Sesuaikan jumlah pembayaran agar sama persis dengan total transaksi.");
      return;
    }
    setBusy(true);
    setErr("");
    try {
      const attachmentFileId = photoUri ? (await uploadImageFromUri(photoUri, photoMime, photoName)).id : undefined;
      const body = {
          ...(!retail ? { customerId } : {}),
          transactionType,
          items: lines.map((line) => ({ productId: line.productId, qtyPcs: canonicalQty(line), qtyCartons: line.unit === "carton" ? Number(line.quantity) : 0 })),
          payments: editingId ? editingPayments.map((payment, index) => ({ method: payment.method, amount: payment.amount, ...((index === 0 && attachmentFileId) ? { attachmentFileId } : payment.attachmentFileId ? { attachmentFileId: payment.attachmentFileId } : {}) })) : [{ method, amount: total, ...(attachmentFileId ? { attachmentFileId } : {}) }],
      };
      await apiFetch(editingId ? `/api/v1/sales-transactions/${editingId}` : "/api/v1/sales-transactions", {
        method: editingId ? "PATCH" : "POST",
        ...(!editingId ? { headers: { "Idempotency-Key": `m-${Date.now()}-${Math.random().toString(36).slice(2)}` } } : {}),
        body: JSON.stringify(body),
      });
      setMsg(editingId ? "Perubahan penjualan tersimpan dan menunggu verifikasi Admin." : "Penjualan tersimpan untuk verifikasi.");
      setCustomerId("");
      setLines([{ productId: "", quantity: "1", unit: "pcs" }]);
      setPhotoUri(null); setPhotoMime("image/jpeg"); setPhotoName(undefined);
      setEditingId(""); setEditingPayments([]); setEditMessage("");
      setTransactionType("canvassing");
      refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Gagal simpan");
    } finally {
      setBusy(false);
    }
  }

  async function beginEdit(transaction: Tx) {
    setEditMessage(""); setErr("");
    try {
      const detail = await apiFetch<TxDetail>(`/api/v1/sales-transactions/${transaction.id}`);
      if (!detail.payments.length) {
        setEditMessage("Rincian pembayaran transaksi tidak tersedia sehingga transaksi tidak dapat diedit.");
        return;
      }
      setEditingId(detail.id);
      setEditingPayments(detail.payments.map(({ method, amount, attachmentFileId }) => ({ method, amount, attachmentFileId })));
      setCustomerId(detail.customerId ?? ""); setMethod(detail.payments[0].method); setTransactionType(detail.transactionType);
      setLines(detail.items.map((item) => ({ productId: item.productId, quantity: String(item.qtyPcs), unit: "pcs" as const })));
      setPhotoUri(null); setMsg(`Edit ${detail.transactionNumber} sebelum verifikasi Admin.`);
    } catch (error) { setEditMessage(error instanceof Error ? error.message : "Transaksi gagal dimuat untuk diedit."); }
  }

  function queueOffline() {
    if ((!retail && !customerId) || total <= 0 || lines.some((line) => !line.productId || !Number.isSafeInteger(Number(line.quantity)) || Number(line.quantity) <= 0 || canonicalQty(line) <= 0)) {
      setErr("Pilih produk, lalu isi jumlah PCS/karton yang valid sebelum mengantrekan penjualan.");
      return;
    }
    const key = `sale-${Date.now()}`;
    const transactionAt = new Date().toISOString();
    enqueueOffline("sale", {
      ...(!retail ? { customerId } : {}),
      transactionType: "canvassing",
      transactionAt,
      items: lines.map((line) => ({ productId: line.productId, qtyPcs: canonicalQty(line), qtyCartons: line.unit === "carton" ? Number(line.quantity) : 0 })),
      payments: [{ method, amount: total }],
      photoUri,
      photoMime,
      photoName,
      queuedAt: transactionAt,
    }, key);
    setErr("");
    setMsg(`Penjualan tersimpan di perangkat dengan total ${rupiah(total)}. Penjualan akan dikirim dan diterapkan saat perangkat kembali online.`);
  }

  async function openCorrection(transaction: Tx) {
    setCorrectionMessage("");
    try {
      const detail = await apiFetch<TxDetail>(`/api/v1/sales-transactions/${transaction.id}`);
      setCorrection(detail);
      setCorrectionLines(detail.items.map((item) => ({ ...item, name: item.productName })));
      setCorrectionPayments(detail.payments.map((payment) => ({ ...payment })));
      setCorrectionReason(""); setCorrectionSaved(false);
    } catch (error) {
      setErr(error instanceof Error ? error.message : "Detail transaksi gagal dimuat.");
    }
  }

  async function saveCorrection() {
    if (!correction || !correctionReason.trim() || correctionLines.length === 0 || correctionTotal <= 0 || correctionPaid !== correctionTotal || correctionLines.some((item) => !item.productId || item.qtyPcs < 1 || item.unitPricePcs < 0) || correctionPayments.some((item) => item.amount <= 0)) {
      setCorrectionMessage("Alasan wajib diisi; kuantitas/harga harus valid dan total pembayaran harus sama dengan omzet koreksi.");
      return;
    }
    setCorrectionBusy(true); setCorrectionMessage("");
    try {
      await apiFetch(`/api/v1/sales-transactions/${correction.id}/corrections`, {
        method: "POST",
        body: JSON.stringify({ reason: correctionReason.trim(), items: correctionLines.map(({ productId, qtyPcs, unitPricePcs }) => ({ productId, qtyPcs, unitPricePcs })), payments: correctionPayments }),
      });
      setCorrectionSaved(true);
      setCorrectionMessage("Koreksi tersimpan. Stok, omzet, fee, pembayaran dan histori diperbarui.");
      refresh();
    } catch (error) {
      setCorrectionMessage(error instanceof Error ? error.message : "Koreksi gagal disimpan.");
    } finally {
      setCorrectionBusy(false);
    }
  }

  function confirmCorrection() {
    if (!correction) return;
    Alert.alert("Konfirmasi koreksi final", `Simpan koreksi ${correction.transactionNumber} dengan omzet ${rupiah(correctionTotal)}?`, [
      { text: "Batal", style: "cancel" },
      { text: "Simpan koreksi", onPress: () => { void saveCorrection(); } },
    ]);
  }

  if (!canSell) {
    return <View style={resolveMobileStyle(styles.box)}><Text style={resolveMobileStyle(styles.title)}>Penjualan</Text><Text style={resolveMobileStyle(styles.defaultText)}>Role {user?.roleCode} tidak mencatat penjualan langsung — gunakan menu sesuai hak akses.</Text></View>;
  }

  return (
    <ScrollView contentContainerStyle={resolveMobileStyle(styles.scroll)}>
      <Text style={resolveMobileStyle(styles.title)}>{editingId ? "Edit penjualan sebelum verifikasi" : "Penjualan"}</Text>
      {editingId ? <Pressable accessibilityRole="button" onPress={() => { setEditingId(""); setEditingPayments([]); setLines([{ productId: "", quantity: "1", unit: "pcs" }]); setCustomerId(""); setMsg(""); }} style={resolveMobileStyle(styles.offlineAction)}><Text style={resolveMobileStyle(styles.actionButtonText)}>Batal edit</Text></Pressable> : null}
      {routeCustomerId && customerId === routeCustomerId ? <Text accessibilityRole="text" style={resolveMobileStyle(styles.ok)}>Pesanan kunjungan untuk {customers.find((customer) => customer.id === customerId)?.name ?? "toko terpilih"}; pelanggan sudah dipilih dari rute.</Text> : null}
      {loading ? <ThemedActivityIndicator color="#047857" /> : null}
      {err ? <Text style={resolveMobileStyle(styles.error)}>{err}</Text> : null}
      {msg ? <Text style={resolveMobileStyle(styles.ok)}>{msg}</Text> : null}
      {!retail ? <Pressable onPress={() => router.push("/(tabs)/offline")} style={resolveMobileStyle(styles.offlineOps)}><Text style={resolveMobileStyle(styles.offlineOpsTitle)}>BIOP & Retur Offline</Text><Text style={resolveMobileStyle(styles.offlineOpsCaption)}>Catat BIOP atau permintaan penukaran saat tanpa jaringan</Text></Pressable> : <View style={resolveMobileStyle(styles.offlineOps)}><Text style={resolveMobileStyle(styles.offlineOpsTitle)}>Penjualan langsung Retail</Text><Text style={resolveMobileStyle(styles.offlineOpsCaption)}>Transaksi terkait ke cabang dan akun ini; data pribadi konsumen tidak dicatat.</Text></View>}

      {!retail ? <><Text style={resolveMobileStyle(styles.label)}>Pelanggan</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={customerId ? `Pilih pelanggan, saat ini ${customers.find((c) => c.id === customerId)?.name ?? "dipilih"}` : "Pilih pelanggan"} onPress={() => { setCustomerSearch(""); setCustomerPickerOpen(true); }} style={resolveMobileStyle(styles.productDropdown)}><Text numberOfLines={1} style={resolveMobileStyle(styles.productDropdownText)}>{customers.find((c) => c.id === customerId)?.name ?? "Pilih pelanggan"}</Text><Text style={resolveMobileStyle(styles.dropdownChevron)}>▾</Text></Pressable></> : null}

      <View style={resolveMobileStyle(styles.cartHeader)}><View style={resolveMobileStyle(styles.cartHeaderText)}><Text style={resolveMobileStyle(styles.sectionTitle)}>Keranjang penjualan</Text><Text style={resolveMobileStyle(styles.caption)}>Pilih produk dari daftar foto dan SKU, lalu isi jumlah PCS atau karton.</Text></View><Pressable accessibilityRole="button" onPress={() => setLines((old) => [...old, { productId: "", quantity: "1", unit: "pcs" }])} style={resolveMobileStyle(styles.addLine)}><Text style={resolveMobileStyle(styles.addLineText)}>＋ Produk</Text></Pressable></View>
      {lines.map((line, index) => { const product = catalog.find((item) => item.id === line.productId); const qtyPcs = canonicalQty(line); const lineTotal = Number(line.quantity || 0) * (line.unit === "carton" ? product?.priceCarton ?? 0 : product?.pricePcs ?? 0); return <View key={`sale-line-${index}`} style={resolveMobileStyle(styles.saleLine)}>
        <View style={resolveMobileStyle(styles.productSelect)}><ProductThumb fileId={product?.photoFileId ?? null} name={product?.name ?? "Produk"}/><View style={{ flex: 1, gap: 5 }}><Text style={resolveMobileStyle(styles.label)}>Produk</Text><Pressable accessibilityRole="button" accessibilityLabel={product ? `Pilih produk, saat ini ${product.sku} ${product.name}` : "Pilih produk dari katalog"} onPress={() => { setProductSearch(""); setProductPickerIndex(index); }} style={resolveMobileStyle(styles.productDropdown)}><Text numberOfLines={2} style={resolveMobileStyle(styles.productDropdownText)}>{product ? `${product.sku} · ${product.name}` : "Pilih SKU produk"}</Text><Text style={resolveMobileStyle(styles.dropdownChevron)}>▾</Text></Pressable></View>{lines.length > 1 ? <Pressable onPress={() => setLines((old) => old.filter((_, i) => i !== index))} accessibilityLabel="Hapus produk"><Text style={resolveMobileStyle(styles.removeText)}>×</Text></Pressable> : null}</View>
        {product ? <><Text style={resolveMobileStyle(styles.caption)}>{product.pcsPerCarton} PCS/karton · {rupiah(product.pricePcs)}/PCS · {rupiah(product.priceCarton)}/karton</Text><View style={resolveMobileStyle(styles.quantityRow)}><View style={resolveMobileStyle(styles.unitSwitch)}><Pressable onPress={() => setLines((old) => old.map((row, i) => i === index ? { ...row, unit: "pcs" } : row))} style={[resolveMobileStyle(styles.unitButton), line.unit === "pcs" && resolveMobileStyle(styles.unitButtonOn)]}><Text style={line.unit === "pcs" ? resolveMobileStyle(styles.unitTextOn) : resolveMobileStyle(styles.unitText)}>PCS</Text></Pressable><Pressable onPress={() => setLines((old) => old.map((row, i) => i === index ? { ...row, unit: "carton" } : row))} style={[resolveMobileStyle(styles.unitButton), line.unit === "carton" && resolveMobileStyle(styles.unitButtonOn)]}><Text style={line.unit === "carton" ? resolveMobileStyle(styles.unitTextOn) : resolveMobileStyle(styles.unitText)}>Karton</Text></Pressable></View><View style={resolveMobileStyle(styles.stepper)}><Pressable onPress={() => setLines((old) => old.map((row, i) => i === index ? { ...row, quantity: String(Math.max(1, (Number(row.quantity) || 1) - 1)) } : row))} style={resolveMobileStyle(styles.stepButton)}><Text style={resolveMobileStyle(styles.stepText)}>−</Text></Pressable><TextInput placeholderTextColor={dark ? "#a7c7b5" : "#94a3b8"} accessibilityLabel="Jumlah produk" keyboardType="number-pad" value={line.quantity} onChangeText={(value) => setLines((old) => old.map((row, i) => i === index ? { ...row, quantity: value.replace(/[^0-9]/g, "") } : row))} style={resolveMobileStyle(styles.quantityInput)}/><Pressable onPress={() => setLines((old) => old.map((row, i) => i === index ? { ...row, quantity: String((Number(row.quantity) || 0) + 1) } : row))} style={resolveMobileStyle(styles.stepButton)}><Text style={resolveMobileStyle(styles.stepText)}>＋</Text></Pressable></View></View><View style={resolveMobileStyle(styles.lineFooter)}><Text style={resolveMobileStyle(styles.caption)}>{line.unit === "carton" ? `${line.quantity} karton · ` : ""}{qtyPcs.toLocaleString("id-ID")} PCS ke stok</Text><Text style={resolveMobileStyle(styles.lineTotal)}>{rupiah(lineTotal)}</Text></View></> : null}
      </View>; })}
      {editingId ? <View style={resolveMobileStyle(styles.box)}><Text style={resolveMobileStyle(styles.sectionTitle)}>Pembayaran transaksi</Text>{editingPayments.map((payment, index) => <View key={`edit-payment-${index}`} style={resolveMobileStyle(styles.correctionPayment)}><View style={resolveMobileStyle(styles.row)}><Pressable onPress={() => setEditingPayments((old) => old.map((row, i) => i === index ? { ...row, method: "cash" } : row))} style={[resolveMobileStyle(styles.pay), payment.method === "cash" && resolveMobileStyle(styles.payOn)]}><Text style={[resolveMobileStyle(styles.paymentText), payment.method === "cash" && { color: "#172312" }]}>Tunai</Text></Pressable><Pressable onPress={() => setEditingPayments((old) => old.map((row, i) => i === index ? { ...row, method: "bank_transfer" } : row))} style={[resolveMobileStyle(styles.pay), payment.method === "bank_transfer" && resolveMobileStyle(styles.payOn)]}><Text style={[resolveMobileStyle(styles.paymentText), payment.method === "bank_transfer" && { color: "#172312" }]}>Transfer</Text></Pressable></View><View style={resolveMobileStyle(styles.correctionPaymentAmountRow)}><TextInput placeholderTextColor={dark ? "#a7c7b5" : "#94a3b8"} accessibilityLabel={`Pembayaran ${index + 1}`} keyboardType="number-pad" value={String(payment.amount)} onChangeText={(value) => setEditingPayments((old) => old.map((row, i) => i === index ? { ...row, amount: Number(value) || 0 } : row))} style={[resolveMobileStyle(styles.input), resolveMobileStyle(styles.paymentAmountInput)]} placeholder="Jumlah IDR"/>{editingPayments.length > 1 ? <Pressable onPress={() => setEditingPayments((old) => old.filter((_, i) => i !== index))}><Text style={resolveMobileStyle(styles.removeText)}>Hapus</Text></Pressable> : null}</View></View>)}<Button title="Tambah metode pembayaran" onPress={() => setEditingPayments((old) => [...old, { method: "cash", amount: 1 }])} color="#b45309"/><Text style={editingPaid === total ? resolveMobileStyle(styles.ok) : resolveMobileStyle(styles.error)}>Pembayaran {rupiah(editingPaid)} dari total {rupiah(total)}</Text></View> : <View style={resolveMobileStyle(styles.row)}>
        <Pressable onPress={() => setMethod("cash")} style={[resolveMobileStyle(styles.pay), method === "cash" && resolveMobileStyle(styles.payOn)]}><Text style={[resolveMobileStyle(styles.paymentText), method === "cash" && { color: "#172312" }]}>Tunai</Text></Pressable>
        <Pressable onPress={() => setMethod("bank_transfer")} style={[resolveMobileStyle(styles.pay), method === "bank_transfer" && resolveMobileStyle(styles.payOn)]}><Text style={[resolveMobileStyle(styles.paymentText), method === "bank_transfer" && { color: "#172312" }]}>Transfer</Text></Pressable>
      </View>}
      <View style={resolveMobileStyle(styles.totalBar)}><View><Text style={resolveMobileStyle(styles.caption)}>TOTAL PEMBAYARAN</Text><Text style={resolveMobileStyle(styles.total)}>{rupiah(total)}</Text></View><Text style={resolveMobileStyle(styles.itemCount)}>{lines.length} item</Text></View>
      <Pressable accessibilityRole="button" onPress={pickPhoto} style={[resolveMobileStyle(styles.actionButton), resolveMobileStyle(styles.photoAction)]}><Text style={resolveMobileStyle(styles.actionButtonText)}>Pilih foto nota</Text></Pressable>
      <Pressable accessibilityRole="button" onPress={submitOnline} disabled={busy} style={[resolveMobileStyle(styles.actionButton), resolveMobileStyle(styles.saveAction), busy && resolveMobileStyle(styles.actionDisabled)]}><Text style={resolveMobileStyle(styles.actionButtonText)}>{busy ? "Menyimpan…" : editingId ? "Simpan perubahan" : "Simpan (online)"}</Text></Pressable>
      {!editingId ? <Pressable accessibilityRole="button" onPress={queueOffline} style={[resolveMobileStyle(styles.actionButton), resolveMobileStyle(styles.offlineAction)]}><Text style={resolveMobileStyle(styles.actionButtonText)}>Antrekan offline</Text></Pressable> : null}

      <Text style={[resolveMobileStyle(styles.title), { marginTop: 16 }]}>Riwayat</Text>
      {history.slice(0, 10).map((t) => (
        <View key={t.id} style={resolveMobileStyle(styles.history)}>
          <Text style={resolveMobileStyle(styles.name)}>{t.transactionNumber}</Text>
          <Text style={resolveMobileStyle(styles.defaultText)}>{t.customerName || "Penjualan retail"}</Text>
          <Text style={resolveMobileStyle(styles.defaultText)}>{t.status} · {rupiah(t.subtotal)}</Text>
          {user && ["SALES", "SALES_RETAIL"].includes(user.roleCode) && ["draft", "pending_verification"].includes(t.status) ? <Pressable onPress={() => void beginEdit(t)} style={resolveMobileStyle(styles.correctionButton)}><Text style={resolveMobileStyle(styles.correctionButtonText)}>Edit sebelum verifikasi</Text></Pressable> : null}
          {canCorrectFinal && t.status === "finalized" ? <Pressable onPress={() => void openCorrection(t)} style={resolveMobileStyle(styles.correctionButton)}><Text style={resolveMobileStyle(styles.correctionButtonText)}>Koreksi transaksi final</Text></Pressable> : null}
        </View>
      ))}
      {editMessage ? <Text style={resolveMobileStyle(styles.error)}>{editMessage}</Text> : null}
      {canCorrectFinal && correction ? <View style={resolveMobileStyle(styles.correctionBox)}>
        <View style={resolveMobileStyle(styles.correctionHeader)}><Text style={resolveMobileStyle(styles.correctionTitle)}>Koreksi {correction.transactionNumber}</Text><Pressable onPress={() => setCorrection(null)}><Text style={resolveMobileStyle(styles.closeText)}>Tutup</Text></Pressable></View>
        <Text style={resolveMobileStyle(styles.note)}>Koreksi Admin dicatat dengan alasan dan snapshot; tidak memerlukan persetujuan Pusat tambahan.</Text>
        {correctionLines.map((line, index) => <View key={`line-${index}`} style={resolveMobileStyle(styles.correctionLine)}>
          <Text style={resolveMobileStyle(styles.name)}>{line.sku} · {line.name}</Text>
          <View style={resolveMobileStyle(styles.correctionRow)}><TextInput placeholderTextColor={dark ? "#a7c7b5" : "#94a3b8"} keyboardType="number-pad" value={String(line.qtyPcs)} onChangeText={(value) => setCorrectionLines((old) => old.map((row, i) => i === index ? { ...row, qtyPcs: Number(value) || 0 } : row))} style={[resolveMobileStyle(styles.input), resolveMobileStyle(styles.smallInput)]} placeholder="PCS"/><TextInput placeholderTextColor={dark ? "#a7c7b5" : "#94a3b8"} keyboardType="number-pad" value={String(line.unitPricePcs)} onChangeText={(value) => setCorrectionLines((old) => old.map((row, i) => i === index ? { ...row, unitPricePcs: Number(value) || 0 } : row))} style={[resolveMobileStyle(styles.input), resolveMobileStyle(styles.smallInput)]} placeholder="Harga/PCS"/>{correctionLines.length > 1 ? <Pressable onPress={() => setCorrectionLines((old) => old.filter((_, i) => i !== index))}><Text style={resolveMobileStyle(styles.removeText)}>Hapus</Text></Pressable> : null}</View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={resolveMobileStyle(styles.chips)}>{catalog.map((product) => <Pressable key={product.id} onPress={() => setCorrectionLines((old) => old.map((row, i) => i === index ? { ...row, productId: product.id, sku: product.sku, name: product.name } : row))} style={[resolveMobileStyle(styles.chip), line.productId === product.id && resolveMobileStyle(styles.chipOn)]}><Text style={line.productId === product.id ? resolveMobileStyle(styles.chipTextOn) : resolveMobileStyle(styles.chipText)}>{product.sku}</Text></Pressable>)}</ScrollView>
        </View>)}
        <Button title="Tambah produk" disabled={!catalog.length} onPress={() => { const product = catalog[0]; if (product) setCorrectionLines((old) => [...old, { productId: product.id, sku: product.sku, name: product.name, qtyPcs: 1, unitPricePcs: product.pricePcs }]); }} color="#047857" />
        <Text style={resolveMobileStyle(styles.correctionTotal)}>Omzet terkoreksi: {rupiah(correctionTotal)}</Text>
        <Text style={resolveMobileStyle(styles.label)}>Pembayaran terkoreksi</Text>
        {correctionPayments.map((payment, index) => <View key={`payment-${index}`} style={resolveMobileStyle(styles.correctionPayment)}>
          <View style={resolveMobileStyle(styles.row)}><Pressable onPress={() => setCorrectionPayments((old) => old.map((row, i) => i === index ? { ...row, method: "cash" } : row))} style={[resolveMobileStyle(styles.pay), payment.method === "cash" && resolveMobileStyle(styles.payOn)]}><Text style={[resolveMobileStyle(styles.paymentText), payment.method === "cash" && { color: "#172312" }]}>Tunai</Text></Pressable><Pressable onPress={() => setCorrectionPayments((old) => old.map((row, i) => i === index ? { ...row, method: "bank_transfer" } : row))} style={[resolveMobileStyle(styles.pay), payment.method === "bank_transfer" && resolveMobileStyle(styles.payOn)]}><Text style={[resolveMobileStyle(styles.paymentText), payment.method === "bank_transfer" && { color: "#172312" }]}>Transfer</Text></Pressable></View>
          <View style={resolveMobileStyle(styles.correctionPaymentAmountRow)}><TextInput placeholderTextColor={dark ? "#a7c7b5" : "#94a3b8"} accessibilityLabel={`Jumlah pembayaran koreksi ${index + 1}`} keyboardType="number-pad" value={String(payment.amount)} onChangeText={(value) => setCorrectionPayments((old) => old.map((row, i) => i === index ? { ...row, amount: Number(value) || 0 } : row))} style={[resolveMobileStyle(styles.input), resolveMobileStyle(styles.paymentAmountInput)]} placeholder="Jumlah IDR"/>{correctionPayments.length > 1 ? <Pressable onPress={() => setCorrectionPayments((old) => old.filter((_, i) => i !== index))}><Text style={resolveMobileStyle(styles.removeText)}>Hapus</Text></Pressable> : null}</View>
        </View>)}
        <Button title="Tambah metode pembayaran" onPress={() => setCorrectionPayments((old) => [...old, { method: "cash", amount: 1 }])} color="#b45309" />
        <Text style={correctionPaid === correctionTotal ? resolveMobileStyle(styles.ok) : resolveMobileStyle(styles.error)}>Total pembayaran: {rupiah(correctionPaid)} {correctionPaid === correctionTotal ? "✓" : `— harus sama dengan ${rupiah(correctionTotal)}`}</Text>
        <TextInput placeholderTextColor={dark ? "#a7c7b5" : "#94a3b8"} value={correctionReason} onChangeText={setCorrectionReason} style={resolveMobileStyle(styles.input)} placeholder="Alasan koreksi (wajib)" />
        {correctionMessage ? <Text style={resolveMobileStyle(styles.ok)}>{correctionMessage}</Text> : null}
        <Button title={correctionBusy ? "Menyimpan…" : correctionSaved ? "Koreksi tersimpan" : "Konfirmasi koreksi final"} onPress={confirmCorrection} disabled={correctionBusy || correctionSaved || correctionLines.length === 0 || correctionTotal <= 0 || correctionPayments.length === 0 || correctionPaid !== correctionTotal || !correctionReason.trim()} color="#b45309" />
      </View> : null}
      <Modal visible={productPickerIndex !== null} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setProductPickerIndex(null)}>
        <View style={resolveMobileStyle(styles.pickerPage)}>
          <View style={resolveMobileStyle(styles.pickerHeader)}><View><Text style={resolveMobileStyle(styles.pickerTitle)}>Pilih produk</Text><Text style={resolveMobileStyle(styles.caption)}>{catalog.length} SKU tersedia</Text></View><Pressable accessibilityRole="button" onPress={() => setProductPickerIndex(null)} style={resolveMobileStyle(styles.pickerClose)}><Text style={resolveMobileStyle(styles.pickerCloseText)}>Tutup</Text></Pressable></View>
          <TextInput placeholderTextColor={dark ? "#a7c7b5" : "#94a3b8"} autoFocus value={productSearch} onChangeText={setProductSearch} placeholder="Cari nama atau SKU" accessibilityLabel="Cari produk" style={resolveMobileStyle(styles.pickerSearch)}/>
          <ScrollView contentContainerStyle={{ gap: 8, paddingBottom: 28 }} keyboardShouldPersistTaps="handled">
            {catalog.filter((item) => `${item.sku} ${item.name}`.toLocaleLowerCase("id-ID").includes(productSearch.trim().toLocaleLowerCase("id-ID"))).map((item) => <Pressable key={item.id} accessibilityRole="button" onPress={() => { if (productPickerIndex !== null) setLines((old) => old.map((row, i) => i === productPickerIndex ? { ...row, productId: item.id } : row)); setProductPickerIndex(null); }} style={resolveMobileStyle(styles.productOption)}>
              <ProductThumb fileId={item.photoFileId ?? null} name={item.name}/><View style={{ flex: 1, gap: 3 }}><Text style={resolveMobileStyle(styles.productOptionName)}>{item.name}</Text><Text style={resolveMobileStyle(styles.productOptionMeta)}>{item.sku} · {item.pcsPerCarton} PCS/karton</Text><Text style={resolveMobileStyle(styles.productOptionPrice)}>{rupiah(item.pricePcs)}/PCS · {rupiah(item.priceCarton)}/karton</Text></View><Text style={resolveMobileStyle(styles.optionChevron)}>›</Text>
            </Pressable>)}
          </ScrollView>
        </View>
      </Modal>
      <Modal visible={!retail && customerPickerOpen} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setCustomerPickerOpen(false)}>
        <View style={resolveMobileStyle(styles.pickerPage)}>
          <View style={resolveMobileStyle(styles.pickerHeader)}><View><Text style={resolveMobileStyle(styles.pickerTitle)}>Pilih pelanggan</Text><Text style={resolveMobileStyle(styles.caption)}>{customers.length} pelanggan tersedia</Text></View><Pressable accessibilityRole="button" onPress={() => setCustomerPickerOpen(false)} style={resolveMobileStyle(styles.pickerClose)}><Text style={resolveMobileStyle(styles.pickerCloseText)}>Tutup</Text></Pressable></View>
          <TextInput placeholderTextColor={dark ? "#a7c7b5" : "#94a3b8"} autoFocus value={customerSearch} onChangeText={setCustomerSearch} placeholder="Cari nama atau nomor telepon" accessibilityLabel="Cari pelanggan" style={resolveMobileStyle(styles.pickerSearch)}/>
          <ScrollView contentContainerStyle={{ gap: 8, paddingBottom: 28 }} keyboardShouldPersistTaps="handled">
            {customers.filter((item) => `${item.name} ${item.phone ?? ""}`.toLocaleLowerCase("id-ID").includes(customerSearch.trim().toLocaleLowerCase("id-ID"))).map((item) => <Pressable key={item.id} accessibilityRole="button" onPress={() => { setCustomerId(item.id); setCustomerPickerOpen(false); }} style={resolveMobileStyle(styles.productOption)}>
              <View style={resolveMobileStyle(styles.customerAvatar)}><Text style={resolveMobileStyle(styles.customerAvatarText)}>{item.name.trim().slice(0, 1).toLocaleUpperCase("id-ID")}</Text></View><View style={{ flex: 1, gap: 3 }}><Text style={resolveMobileStyle(styles.productOptionName)}>{item.name}</Text>{item.phone ? <Text style={resolveMobileStyle(styles.productOptionMeta)}>{item.phone}</Text> : null}</View><Text style={resolveMobileStyle(styles.optionChevron)}>›</Text>
            </Pressable>)}
          </ScrollView>
        </View>
      </Modal>
    </ScrollView>
  );
}

function ProductThumb({ fileId, name }: { fileId: string | null; name: string }) {
  return <ProductImage fileId={fileId} name={name} style={resolveMobileStyle(styles.salePhoto)} />;
}

const styles = StyleSheet.create({
  scroll: { padding: 16, gap: 10, backgroundColor: "#ecfdf5", flexGrow: 1 },
  box: { flex: 1, padding: 16, backgroundColor: "#ecfdf5" },
  title: { fontSize: 20, fontWeight: "700", color: "#047857" },
  label: { fontWeight: "600", color: "#334155" },
  note: { fontSize: 12, color: "#64748b", lineHeight: 18 },
  input: { backgroundColor: "#fff", color: "#173b2c", borderRadius: 12, padding: 12 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 20, backgroundColor: "#fff", borderWidth: 1, borderColor: "#a7f3d0" },
  chipOn: { backgroundColor: "#047857", borderColor: "#047857" },
  chipText: { fontSize: 12, color: "#334155" },
  chipTextOn: { fontSize: 12, color: "#fff" },
  row: { flexDirection: "row", gap: 8 },
  pay: { flex: 1, padding: 10, borderRadius: 10, backgroundColor: "#fff", alignItems: "center" },
  payOn: { backgroundColor: "#d4af37" },
  paymentText: { color: "#173b2c", fontWeight: "700" },
  defaultText: { color: "#173b2c" },
  total: { fontSize: 18, fontWeight: "700", color: "#fff" },
  cartHeader: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-start", gap: 8, marginTop: 5 },
  cartHeaderText: { flex: 1, minWidth: 0, gap: 2 },
  sectionTitle: { fontSize: 16, fontWeight: "900", color: "#12352a" },
  caption: { color: "#647b70", fontSize: 11, lineHeight: 16 },
  addLine: { flexShrink: 0, borderWidth: 1, borderColor: "#08784f", borderRadius: 11, paddingHorizontal: 12, paddingVertical: 9 },
  addLineText: { color: "#08784f", fontWeight: "800", fontSize: 12 },
  actionButton: { minHeight: 48, borderRadius: 12, justifyContent: "center", alignItems: "center", paddingHorizontal: 16, paddingVertical: 12 },
  actionButtonText: { color: "#fff", fontWeight: "800", fontSize: 14 },
  photoAction: { backgroundColor: "#b45309" },
  saveAction: { backgroundColor: "#047857" },
  offlineAction: { backgroundColor: "#065f46" },
  actionDisabled: { opacity: 0.55 },
  saleLine: { padding: 12, backgroundColor: "#fff", borderRadius: 16, borderWidth: 1, borderColor: "#c9ddd1", gap: 8, elevation: 1 },
  productSelect: { flexDirection: "row", gap: 10, alignItems: "center" },
  productDropdown: { minHeight: 44, flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: "#c9ddd1", borderRadius: 11, backgroundColor: "#fbfefc", paddingHorizontal: 11, paddingVertical: 8, gap: 8 },
  productDropdownText: { flex: 1, color: "#173b2c", fontSize: 12, fontWeight: "700" },
  dropdownChevron: { color: "#08784f", fontSize: 18, fontWeight: "900" },
  pickerPage: { flex: 1, padding: 16, paddingTop: 22, gap: 12, backgroundColor: "#f0faf4" },
  pickerHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  pickerTitle: { color: "#075b40", fontSize: 20, fontWeight: "900" },
  pickerClose: { backgroundColor: "#e2f0e7", borderRadius: 10, paddingHorizontal: 13, paddingVertical: 9 },
  pickerCloseText: { color: "#075b40", fontWeight: "800" },
  pickerSearch: { backgroundColor: "#fff", borderWidth: 1, borderColor: "#c9ddd1", borderRadius: 12, paddingHorizontal: 13, paddingVertical: 12, color: "#173b2c" },
  productOption: { flexDirection: "row", alignItems: "center", gap: 11, backgroundColor: "#fff", borderWidth: 1, borderColor: "#dcebe1", borderRadius: 14, padding: 10 },
  productOptionName: { color: "#173b2c", fontSize: 13, fontWeight: "800" },
  productOptionMeta: { color: "#647b70", fontSize: 11 },
  productOptionPrice: { color: "#08784f", fontSize: 11, fontWeight: "800" },
  customerAvatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: "#e0f2e9", alignItems: "center", justifyContent: "center" },
  customerAvatarText: { color: "#08784f", fontSize: 18, fontWeight: "900" },
  optionChevron: { color: "#08784f", fontSize: 24, fontWeight: "700", paddingHorizontal: 3 },
  salePhoto: { width: 64, height: 72, borderRadius: 10, backgroundColor: "#f8fafc" },
  salePhotoFallback: { alignItems: "center", justifyContent: "center", borderWidth: 1, borderStyle: "dashed", borderColor: "#cbd5e1" },
  fallbackText: { color: "#94a3b8", fontSize: 10 },
  quantityRow: { flexDirection: "row", gap: 8, alignItems: "center" },
  unitSwitch: { flex: 1, flexDirection: "row", backgroundColor: "#eaf4ee", padding: 3, borderRadius: 11 },
  unitButton: { flex: 1, paddingVertical: 9, alignItems: "center", borderRadius: 9 },
  unitButtonOn: { backgroundColor: "#08784f" },
  unitText: { color: "#31584a", fontSize: 11, fontWeight: "700" },
  unitTextOn: { color: "#fff", fontSize: 11, fontWeight: "800" },
  stepper: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: "#d5e4db", borderRadius: 11, backgroundColor: "#fff" },
  stepButton: { paddingHorizontal: 12, paddingVertical: 8 },
  stepText: { color: "#08784f", fontSize: 18, fontWeight: "800" },
  quantityInput: { minWidth: 40, padding: 5, color: "#173b2c", textAlign: "center", fontWeight: "800" },
  lineFooter: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderTopWidth: 1, borderColor: "#edf2ef", paddingTop: 7 },
  lineTotal: { color: "#075b40", fontWeight: "900", fontSize: 14 },
  totalBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: "#075b40", borderRadius: 16, padding: 14 },
  itemCount: { color: "#d4e8dc", fontSize: 12, fontWeight: "700" },
  roundingNote: { color: "#92400e", backgroundColor: "#fffbeb", borderRadius: 9, padding: 8, fontSize: 10, lineHeight: 15 },
  history: { backgroundColor: "#fff", padding: 12, borderRadius: 10, marginBottom: 6 },
  name: { fontWeight: "700", color: "#111827" },
  error: { color: "#b91c1c" },
  ok: { color: "#065f46" },
  correctionButton: { alignSelf: "flex-start", marginTop: 8, borderWidth: 1, borderColor: "#b45309", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  offlineOps: { backgroundColor: "#fff8df", borderColor: "#d7a92e", borderWidth: 1, borderRadius: 12, padding: 12, gap: 3 },
  offlineOpsTitle: { color: "#075b40", fontWeight: "800" },
  offlineOpsCaption: { color: "#587368", fontSize: 12 },
  correctionButtonText: { color: "#92400e", fontWeight: "700" },
  correctionBox: { backgroundColor: "#fffbeb", borderRadius: 16, padding: 14, gap: 10, borderWidth: 1, borderColor: "#fcd34d" },
  correctionHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  correctionTitle: { fontSize: 18, fontWeight: "700", color: "#78350f" },
  closeText: { color: "#92400e", fontWeight: "600", padding: 8 },
  correctionLine: { backgroundColor: "#fff", padding: 10, borderRadius: 12, gap: 8 },
  correctionRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  correctionPayment: { gap: 8 },
  correctionPaymentAmountRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  paymentAmountInput: { flex: 1, minWidth: 0 },
  correctionTotal: { color: "#075b40", fontWeight: "800", fontSize: 16 },
  smallInput: { flex: 1 },
  removeText: { color: "#b91c1c", padding: 8 },
});
