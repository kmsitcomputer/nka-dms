import { ThemedActivityIndicator } from "../../src/ui/ThemedActivityIndicator";
import { resolveMobileStyle } from "../../src/theme/resolveMobileStyle";
import { useCallback, useMemo, useState, useEffect, useRef } from "react";
import { Alert, Button, Image, Modal, Pressable, ScrollView, StyleSheet, Text, View, TextInput } from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { ProductImage } from "../../src/ui/ProductImage";
import { API_BASE, apiFetch, getToken } from "../../src/api";
import { useSession } from "../../src/session/SessionContext";
import { useMobileTheme } from "../../src/theme/ThemeContext";

type Product = { id: string; sku: string; name: string; pricePcs: number; priceCarton: number; pcsPerCarton: number; photoFileId?: string | null };
type CartLine = { quantity: number; unit: "pcs" | "carton" };
type OrderRow = { id: string; orderNumber: string; status: string; submittedAt: string; assignedTo: string | null };
type Employee = { id: string; employeeCode: string; fullName: string; isActive: boolean; roleCodes: string[] };
type OrderItem = { productId: string; sku: string; name: string; qtyPcs: number; qtyCartons?: number; lineTotal?: number; currentPricePcs: number | null };
type OrderDetail = OrderRow & { assignedToMe: boolean; items: OrderItem[] };
const money = (value: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(value);

export default function OrdersTab() {
  useMobileTheme();
  const { user } = useSession();
  const params = useLocalSearchParams<{ productId?: string }>();
  const router = useRouter();
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [catalog, setCatalog] = useState<Product[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [cart, setCart] = useState<Record<string, CartLine>>({});
  const [productSearch, setProductSearch] = useState("");
  const [selectedProductId, setSelectedProductId] = useState("");
  const [productPickerOpen, setProductPickerOpen] = useState(false);
  const [detail, setDetail] = useState<OrderDetail | null>(null);
  const [assignment, setAssignment] = useState<Record<string, string>>({});
  const [paymentMethod, setPaymentMethod] = useState<"cash" | "bank_transfer">("cash");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const handledProduct = useRef("");

  const partner = user?.roleCode === "PARTNER";
  const canAssign = ["CENTRAL", "BRANCH_OWNER", "BRANCH_ADMIN"].includes(user?.roleCode ?? "");
  const qtyPcs = (item: Product) => (cart[item.id]?.quantity ?? 0) * (cart[item.id]?.unit === "carton" ? item.pcsPerCarton : 1);
  const lineTotal = (item: Product) => { const line = cart[item.id]; return !line ? 0 : line.quantity * (line.unit === "carton" ? item.priceCarton : item.pricePcs); };
  const cartTotal = useMemo(() => catalog.reduce((sum, item) => sum + lineTotal(item), 0), [catalog, cart]);
  const detailTotal = (detail?.items ?? []).reduce((sum, item) => sum + (item.lineTotal ?? (item.currentPricePcs ?? 0) * item.qtyPcs), 0);
  const cartProducts = Object.values(cart).filter((line) => line.quantity > 0).length;

  const refresh = useCallback(async () => {
    setLoading(true); setError("");
    const requests: Promise<unknown>[] = [apiFetch<OrderRow[]>("/api/v1/partner-orders")];
    if (partner) requests.push(apiFetch<Product[]>("/api/v1/pricing/catalog"));
    if (canAssign) requests.push(apiFetch<Employee[]>("/api/v1/employees"));
    const results = await Promise.allSettled(requests);
    const orderResult = results[0];
    if (orderResult.status === "fulfilled") setOrders(Array.isArray(orderResult.value) ? orderResult.value as OrderRow[] : []);
    else { setOrders([]); setError(orderResult.reason instanceof Error ? orderResult.reason.message : "Pesanan tidak dapat dimuat."); }
    let index = 1;
    if (partner) {
      const result = results[index++];
      if (result.status === "fulfilled") setCatalog(Array.isArray(result.value) ? result.value as Product[] : []);
      else { setCatalog([]); setError(result.reason instanceof Error ? result.reason.message : "Katalog Mitra tidak dapat dimuat."); }
    }
    if (canAssign) {
      const result = results[index];
      if (result.status === "fulfilled") setEmployees(Array.isArray(result.value) ? result.value as Employee[] : []);
      else setError(result.reason instanceof Error ? result.reason.message : "Daftar Sales tidak dapat dimuat.");
    }
    setLoading(false);
  }, [canAssign, partner]);

  useFocusEffect(useCallback(() => { setMessage(""); setDetail(null); void refresh(); }, [refresh]));

  useEffect(() => {
    const productId = params.productId;
    if (!partner || !productId || !catalog.some((item) => item.id === productId) || handledProduct.current === productId) return;
    handledProduct.current = productId;
    setCart((current) => ({ ...current, [productId]: { quantity: (current[productId]?.quantity ?? 0) + 1, unit: current[productId]?.unit ?? "pcs" } }));
    setSelectedProductId(productId);
    setMessage("Produk ditambahkan ke keranjang. Atur PCS atau karton sebelum checkout.");
    router.setParams({ productId: undefined });
  }, [catalog, params.productId, partner, router]);

  async function openDetail(row: OrderRow) {
    setBusy(true); setError("");
    try { setDetail(await apiFetch<OrderDetail>(`/api/v1/partner-orders/${row.id}`)); }
    catch (e) { setError(e instanceof Error ? e.message : "Rincian pesanan gagal dimuat."); }
    finally { setBusy(false); }
  }

  async function createOrder() {
    const items = catalog.filter((product) => qtyPcs(product) > 0).map((product) => ({ productId: product.id, qtyPcs: qtyPcs(product), qtyCartons: cart[product.id]?.unit === "carton" ? cart[product.id].quantity : 0 }));
    if (!items.length) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const result = await apiFetch<{ orderNumber: string }>("/api/v1/partner-orders", { method: "POST", body: JSON.stringify({ items }) });
      setMessage(`Pesanan ${result.orderNumber} berhasil dikirim.`); setCart({}); setCheckoutOpen(false); await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Pesanan gagal dikirim."); }
    finally { setBusy(false); }
  }

  async function orderAction(id: string, action: "claim" | "assign" | "realize") {
    setBusy(true); setError(""); setMessage("");
    try {
      if (action === "assign") {
        const employeeId = assignment[id];
        if (!employeeId) throw new Error("Pilih Sales cabang terlebih dahulu.");
        await apiFetch(`/api/v1/partner-orders/${id}/assign`, { method: "POST", body: JSON.stringify({ employeeId }) });
        setMessage("Pesanan ditugaskan ke Sales cabang.");
      } else if (action === "claim") {
        await apiFetch(`/api/v1/partner-orders/${id}/claim`, { method: "POST", body: "{}" });
        setMessage("Pesanan berhasil diklaim.");
      } else {
        await apiFetch(`/api/v1/partner-orders/${id}/realize`, { method: "POST", headers: { "Idempotency-Key": `realize-${id}` }, body: JSON.stringify({ payments: [{ method: paymentMethod, amount: detailTotal }] }) });
        setMessage("Pesanan direalisasikan menjadi penjualan.");
      }
      await refresh();
      if (detail?.id === id) await openDetail({ ...detail, id });
    } catch (e) { setError(e instanceof Error ? e.message : "Tindakan pesanan gagal."); }
    finally { setBusy(false); }
  }

  function buyAgain() {
    if (!detail) return;
    setCart(Object.fromEntries(detail.items.map((item) => [item.productId, item.qtyCartons ? { quantity: item.qtyCartons, unit: "carton" as const } : { quantity: item.qtyPcs, unit: "pcs" as const }])));
    setMessage("Barang dimasukkan kembali ke keranjang dengan harga katalog terkini.");
  }

  function addSelectedProduct() {
    const product = catalog.find((item) => item.id === selectedProductId);
    if (!product) { setError("Pilih produk dari katalog terlebih dahulu."); return; }
    setCart((old) => ({ ...old, [product.id]: { quantity: (old[product.id]?.quantity ?? 0) + 1, unit: old[product.id]?.unit ?? "pcs" } }));
    setMessage(`${product.name} ditambahkan ke keranjang.`);
    setError("");
  }

  const sales = employees.filter((employee) => employee.isActive && employee.roleCodes.includes("SALES"));
  const canRealize = !!detail && ["SALES", "BRANCH_ADMIN", "BRANCH_OWNER", "CENTRAL"].includes(user?.roleCode ?? "") && (detail.status === "claimed" || (detail.status === "assigned" && (user?.roleCode !== "SALES" || detail.assignedToMe)));

  return <View style={resolveMobileStyle(styles.pageRoot)}><ScrollView style={{ flex: 1 }} contentContainerStyle={[resolveMobileStyle(styles.page), partner && resolveMobileStyle(styles.pageWithCart)]}>
    <View style={resolveMobileStyle(styles.hero)}><Text style={resolveMobileStyle(styles.eyebrow)}>PESANAN MITRA</Text><Text style={resolveMobileStyle(styles.title)}>{partner ? "Katalog dan pesanan saya" : "Kelola pesanan Mitra"}</Text><Text style={resolveMobileStyle(styles.subtitle)}>{partner ? "Pilih jumlah barang, kirim pesanan, lalu pantau statusnya." : "Tinjau pesanan, tetapkan Sales, klaim, atau realisasikan sesuai akses."}</Text></View>
    {error ? <Text style={resolveMobileStyle(styles.error)} accessibilityRole="alert">{error}</Text> : null}
    {message ? <Text style={resolveMobileStyle(styles.success)} accessibilityLiveRegion="polite">{message}</Text> : null}
    {partner ? <View style={resolveMobileStyle(styles.card)}>
      <View style={resolveMobileStyle(styles.shopHero)}><Text style={resolveMobileStyle(styles.shopEyebrow)}>KATALOG RESMI · HARGA PUSAT</Text><Text style={resolveMobileStyle(styles.shopTitle)}>Belanja kebutuhan toko</Text><Text style={resolveMobileStyle(styles.shopSubtitle)}>Pilih produk, satuan, dan jumlah untuk membuat pesanan ke cabang.</Text><TextInput value={productSearch} onChangeText={setProductSearch} placeholder="Cari produk atau SKU…" placeholderTextColor="#9aafa5" accessibilityLabel="Cari produk katalog" style={resolveMobileStyle(styles.search)}/></View>
      <View style={resolveMobileStyle(styles.headingRow)}><Text style={resolveMobileStyle(styles.heading)}>Tambah produk</Text><Text style={resolveMobileStyle(styles.catalogCount)}>{catalog.length} SKU</Text></View>
      {loading && catalog.length === 0 ? <ThemedActivityIndicator color="#08784f" /> : catalog.length === 0 ? <Text style={resolveMobileStyle(styles.note)}>Tidak ada produk aktif pada katalog Anda.</Text> : <>
        {(() => { const product = catalog.find((item) => item.id === selectedProductId); return <View style={resolveMobileStyle(styles.productSelectCard)}>
          <Pressable accessibilityRole="button" accessibilityLabel="Pilih produk dari katalog" onPress={() => setProductPickerOpen(true)} style={resolveMobileStyle(styles.productDropdown)}><View style={{ flex: 1 }}>{product ? <><Text style={resolveMobileStyle(styles.productSku)}>{product.sku}</Text><Text numberOfLines={2} style={resolveMobileStyle(styles.productName)}>{product.name}</Text><Text style={resolveMobileStyle(styles.note)}>{product.pcsPerCarton} PCS/karton · {money(product.pricePcs)} / PCS · {money(product.priceCarton)} / karton</Text></> : <Text style={resolveMobileStyle(styles.productDropdownText)}>Pilih SKU produk</Text>}</View><Text style={resolveMobileStyle(styles.dropdownChevron)}>▾</Text></Pressable>
          {product ? <ProductOrderPhoto fileId={product.photoFileId ?? null} name={product.name}/> : null}
          <Pressable accessibilityRole="button" disabled={!product} onPress={addSelectedProduct} style={[resolveMobileStyle(styles.addProductButton), !product && resolveMobileStyle(styles.disabled)]}><Text style={resolveMobileStyle(styles.primaryText)}>＋ Tambah produk</Text></Pressable>
        </View>; })()}
        {cartProducts === 0 ? <Text style={resolveMobileStyle(styles.emptyCart)}>Pilih produk, lalu tekan Tambah produk untuk mulai menyusun pesanan.</Text> : null}
        <View style={resolveMobileStyle(styles.headingRow)}><Text style={resolveMobileStyle(styles.heading)}>Keranjang pesanan</Text><Text style={resolveMobileStyle(styles.catalogCount)}>{cartProducts} produk</Text></View>
        {catalog.filter((item) => (cart[item.id]?.quantity ?? 0) > 0).map((item) => {
        const line = cart[item.id]!;
        return <View key={item.id} style={resolveMobileStyle(styles.productRow)}>
          <ProductOrderPhoto fileId={item.photoFileId ?? null} name={item.name}/><View style={resolveMobileStyle(styles.productCopy)}><Text style={resolveMobileStyle(styles.productSku)}>{item.sku}</Text><Text style={resolveMobileStyle(styles.productName)}>{item.name}</Text><Text style={resolveMobileStyle(styles.note)}>{item.pcsPerCarton} PCS/karton</Text><Text style={resolveMobileStyle(styles.unitPrices)}>{money(item.pricePcs)} / PCS</Text><Text style={resolveMobileStyle(styles.cartonPrice)}>{money(item.priceCarton)} / karton</Text>
            <View style={resolveMobileStyle(styles.unitSwitch)}><Pressable onPress={() => setCart((old) => ({ ...old, [item.id]: { ...line, unit: "pcs" } }))} style={[resolveMobileStyle(styles.unitButton), line.unit === "pcs" && resolveMobileStyle(styles.unitButtonOn)]}><Text style={line.unit === "pcs" ? resolveMobileStyle(styles.unitButtonTextOn) : resolveMobileStyle(styles.unitButtonText)}>PCS</Text></Pressable><Pressable onPress={() => setCart((old) => ({ ...old, [item.id]: { ...line, unit: "carton" } }))} style={[resolveMobileStyle(styles.unitButton), line.unit === "carton" && resolveMobileStyle(styles.unitButtonOn)]}><Text style={line.unit === "carton" ? resolveMobileStyle(styles.unitButtonTextOn) : resolveMobileStyle(styles.unitButtonText)}>Karton</Text></Pressable></View>
            <View style={resolveMobileStyle(styles.qtyControl)}><Pressable accessibilityRole="button" accessibilityLabel={`Kurangi ${item.name}`} onPress={() => setCart((old) => { const quantity = Math.max(0, line.quantity - 1); if (!quantity) { const next = { ...old }; delete next[item.id]; return next; } return { ...old, [item.id]: { ...line, quantity } }; })} style={resolveMobileStyle(styles.step)}><Text style={resolveMobileStyle(styles.stepText)}>−</Text></Pressable><Text style={resolveMobileStyle(styles.qty)}>{line.quantity}</Text><Pressable accessibilityRole="button" accessibilityLabel={`Tambah ${item.name}`} onPress={() => setCart((old) => ({ ...old, [item.id]: { ...line, quantity: line.quantity + 1 } }))} style={resolveMobileStyle(styles.step)}><Text style={resolveMobileStyle(styles.stepText)}>+</Text></Pressable><Text style={resolveMobileStyle(styles.lineSubtotal)}>{money(lineTotal(item))}</Text></View>
          </View>
        </View>;
      })}
      </>}
    </View> : null}

    <View style={resolveMobileStyle(styles.card)}>
      <View style={resolveMobileStyle(styles.headingRow)}><Text style={resolveMobileStyle(styles.heading)}>{partner ? "Pesanan dan riwayat" : "Pesanan Mitra"}</Text><Pressable accessibilityRole="button" onPress={() => { setMessage(""); void refresh(); }}><Text style={resolveMobileStyle(styles.link)}>Muat ulang</Text></Pressable></View>
      {loading ? <ThemedActivityIndicator color="#08784f" /> : orders.length === 0 ? <Text style={resolveMobileStyle(styles.note)}>Belum ada pesanan pada cakupan ini.</Text> : orders.map((order) => <View key={order.id} style={resolveMobileStyle(styles.orderRow)}>
        <Pressable accessibilityRole="button" onPress={() => void openDetail(order)} style={resolveMobileStyle(styles.headingRow)}><View><Text style={resolveMobileStyle(styles.productName)}>{order.orderNumber}</Text><Text style={resolveMobileStyle(styles.note)}>{new Date(order.submittedAt).toLocaleString("id-ID")}</Text></View><Text style={resolveMobileStyle(styles.status)}>{order.status}</Text></Pressable>
        {user?.roleCode === "SALES" && order.status === "submitted" ? <Button title="Klaim pesanan" disabled={busy} onPress={() => void orderAction(order.id, "claim")} color="#08784f" /> : null}
        {canAssign && order.status === "submitted" ? <View style={resolveMobileStyle(styles.assignBox)}><Text style={resolveMobileStyle(styles.label)}>Tugaskan ke Sales</Text><View style={resolveMobileStyle(styles.chips)}>{sales.map((employee) => <Pressable key={employee.id} onPress={() => setAssignment((old) => ({ ...old, [order.id]: employee.id }))} style={[resolveMobileStyle(styles.chip), assignment[order.id] === employee.id && resolveMobileStyle(styles.chipOn)]}><Text style={assignment[order.id] === employee.id ? resolveMobileStyle(styles.chipOnText) : resolveMobileStyle(styles.chipText)}>{employee.employeeCode} · {employee.fullName}</Text></Pressable>)}</View><Button title="Simpan penugasan" disabled={busy || !assignment[order.id]} onPress={() => void orderAction(order.id, "assign")} color="#08784f" /></View> : null}
      </View>)}
    </View>

    {detail ? <View style={resolveMobileStyle(styles.card)}>
      <View style={resolveMobileStyle(styles.headingRow)}><Text style={resolveMobileStyle(styles.heading)}>Rincian {detail.orderNumber}</Text><Text style={resolveMobileStyle(styles.status)}>{detail.status}</Text></View>
      {detail.items.map((item) => <View key={item.productId} style={resolveMobileStyle(styles.detailRow)}><Text style={resolveMobileStyle(styles.productName)}>{item.sku} · {item.name} × {item.qtyCartons ? `${item.qtyCartons} karton` : `${item.qtyPcs} PCS`}</Text><Text style={resolveMobileStyle(styles.note)}>{item.lineTotal == null ? (item.currentPricePcs == null ? "Harga tidak tersedia" : money(item.currentPricePcs * item.qtyPcs)) : money(item.lineTotal)}</Text></View>)}
      {partner ? <Button title="Beli lagi" onPress={buyAgain} color="#b77900" /> : null}
      {canRealize ? <View style={resolveMobileStyle(styles.assignBox)}><Text style={resolveMobileStyle(styles.label)}>Pembayaran · total {money(detailTotal)}</Text><View style={resolveMobileStyle(styles.chips)}>{(["cash", "bank_transfer"] as const).map((method) => <Pressable key={method} onPress={() => setPaymentMethod(method)} style={[resolveMobileStyle(styles.chip), paymentMethod === method && resolveMobileStyle(styles.chipOn)]}><Text style={paymentMethod === method ? resolveMobileStyle(styles.chipOnText) : resolveMobileStyle(styles.chipText)}>{method === "cash" ? "Tunai" : "Transfer bank"}</Text></Pressable>)}</View><Pressable disabled={busy || detailTotal <= 0} onPress={() => Alert.alert("Realisasikan pesanan", `Buat transaksi penjualan sebesar ${money(detailTotal)}?`, [{ text: "Batal", style: "cancel" }, { text: "Realisasikan", onPress: () => void orderAction(detail.id, "realize") }])} style={[resolveMobileStyle(styles.primary), (busy || detailTotal <= 0) && resolveMobileStyle(styles.disabled)]}><Text style={resolveMobileStyle(styles.primaryText)}>Realisasikan menjadi penjualan</Text></Pressable></View> : null}
    </View> : null}
  </ScrollView>{partner ? <View style={resolveMobileStyle(styles.cartDock)}><View style={resolveMobileStyle(styles.cartDockCopy)}><Text style={resolveMobileStyle(styles.cartDockLabel)}>KERANJANG · {cartProducts} PRODUK</Text><Text style={resolveMobileStyle(styles.cartDockTotal)}>{money(cartTotal)}</Text></View><Pressable accessibilityRole="button" disabled={busy || cartTotal <= 0} onPress={() => setCheckoutOpen(true)} style={[resolveMobileStyle(styles.cartDockButton), (busy || cartTotal <= 0) && resolveMobileStyle(styles.disabled)]}><Text style={resolveMobileStyle(styles.primaryText)}>Lanjut checkout</Text></Pressable></View> : null}
    <Modal visible={productPickerOpen} transparent animationType="slide" onRequestClose={() => setProductPickerOpen(false)}><View style={resolveMobileStyle(styles.checkoutBackdrop)}><View style={resolveMobileStyle(styles.productPickerSheet)}><View style={resolveMobileStyle(styles.headingRow)}><View><Text style={resolveMobileStyle(styles.heading)}>Pilih produk</Text><Text style={resolveMobileStyle(styles.note)}>{catalog.length} SKU katalog aktif</Text></View><Pressable accessibilityRole="button" onPress={() => setProductPickerOpen(false)}><Text style={resolveMobileStyle(styles.link)}>Tutup</Text></Pressable></View><TextInput value={productSearch} onChangeText={setProductSearch} placeholder="Cari nama atau SKU…" placeholderTextColor="#9aafa5" accessibilityLabel="Cari produk katalog" style={resolveMobileStyle(styles.search)}/><ScrollView keyboardShouldPersistTaps="handled">{catalog.filter((item) => `${item.sku} ${item.name}`.toLocaleLowerCase("id-ID").includes(productSearch.trim().toLocaleLowerCase("id-ID"))).map((item) => <Pressable key={item.id} accessibilityRole="button" onPress={() => { setSelectedProductId(item.id); setProductPickerOpen(false); }} style={resolveMobileStyle(styles.productOption)}><ProductOrderPhoto fileId={item.photoFileId ?? null} name={item.name}/><View style={{ flex: 1, gap: 3 }}><Text style={resolveMobileStyle(styles.productSku)}>{item.sku}</Text><Text style={resolveMobileStyle(styles.productName)}>{item.name}</Text><Text style={resolveMobileStyle(styles.note)}>{money(item.pricePcs)} / PCS · {money(item.priceCarton)} / karton</Text></View><Text style={resolveMobileStyle(styles.link)}>Pilih</Text></Pressable>)}</ScrollView></View></View></Modal>
    <Modal visible={checkoutOpen} transparent animationType="slide" onRequestClose={() => setCheckoutOpen(false)}>
      <View style={resolveMobileStyle(styles.checkoutBackdrop)}><View style={resolveMobileStyle(styles.checkoutSheet)}>
        <View style={resolveMobileStyle(styles.headingRow)}><Text style={resolveMobileStyle(styles.heading)}>Checkout pesanan</Text><Pressable accessibilityRole="button" onPress={() => setCheckoutOpen(false)}><Text style={resolveMobileStyle(styles.link)}>Tutup</Text></Pressable></View>
        <Text style={resolveMobileStyle(styles.note)}>Periksa barang, jumlah, dan total sebelum mengirim pesanan ke cabang.</Text>
        <ScrollView style={resolveMobileStyle(styles.checkoutItems)}>{catalog.filter((item) => qtyPcs(item) > 0).map((item) => { const line = cart[item.id]; const amount = lineTotal(item); return <View key={item.id} style={resolveMobileStyle(styles.checkoutRow)}><ProductOrderPhoto fileId={item.photoFileId ?? null} name={item.name}/><View style={{ flex: 1, gap: 3 }}><Text style={resolveMobileStyle(styles.productName)}>{item.name}</Text><Text style={resolveMobileStyle(styles.note)}>{line.quantity} {line.unit === "carton" ? "karton" : "PCS"} · {qtyPcs(item)} PCS</Text><Text style={resolveMobileStyle(styles.lineSubtotal)}>{money(amount)}</Text></View></View>; })}</ScrollView>
        <View style={resolveMobileStyle(styles.checkoutTotal)}><Text style={resolveMobileStyle(styles.label)}>Total pesanan</Text><Text style={resolveMobileStyle(styles.cartDockTotal)}>{money(cartTotal)}</Text></View>
        <Text style={resolveMobileStyle(styles.note)}>Pembayaran dicatat saat pesanan direalisasikan menjadi penjualan oleh cabang.</Text>
        <Pressable accessibilityRole="button" disabled={busy || cartTotal <= 0} onPress={() => void createOrder()} style={[resolveMobileStyle(styles.cartDockButton), resolveMobileStyle(styles.checkoutSubmit), (busy || cartTotal <= 0) && resolveMobileStyle(styles.disabled)]}><Text style={resolveMobileStyle(styles.primaryText)}>{busy ? "Mengirim pesanan…" : "Konfirmasi dan kirim pesanan"}</Text></Pressable>
      </View></View>
    </Modal></View>;
}

const styles = StyleSheet.create({
  pageRoot: { flex: 1, backgroundColor: "#edf5f0" }, page: { flexGrow: 1, padding: 14, paddingBottom: 28, gap: 13, backgroundColor: "#edf5f0" }, pageWithCart: { paddingBottom: 18 }, cartDock: { minHeight: 88, paddingHorizontal: 16, paddingTop: 11, paddingBottom: 12, borderTopWidth: 1, borderColor: "#c9ddd1", backgroundColor: "#fff", flexDirection: "row", alignItems: "center", gap: 12, elevation: 12 }, cartDockCopy: { flex: 1, gap: 3 }, cartDockLabel: { color: "#587368", fontSize: 9, fontWeight: "900", letterSpacing: 0.6 }, cartDockTotal: { color: "#075b40", fontSize: 18, fontWeight: "900" }, cartDockButton: { minWidth: 150, alignItems: "center", backgroundColor: "#08784f", paddingHorizontal: 16, paddingVertical: 13, borderRadius: 12 },
  hero: { backgroundColor: "#075b40", borderRadius: 18, padding: 17, gap: 6, borderBottomWidth: 3, borderBottomColor: "#d7a92e" },
  eyebrow: { color: "#e9c567", fontSize: 10, fontWeight: "800", letterSpacing: 1 }, title: { color: "#fff", fontSize: 21, fontWeight: "800" }, subtitle: { color: "#d4e8dc", fontSize: 12, lineHeight: 18 },
  card: { backgroundColor: "#fff", borderRadius: 16, padding: 14, gap: 11, borderWidth: 1, borderColor: "#c9ddd1", elevation: 2 }, heading: { color: "#12352a", fontSize: 16, fontWeight: "800" }, headingRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }, note: { color: "#587368", fontSize: 12, lineHeight: 17 },
  shopHero: { backgroundColor: "#075b40", padding: 15, borderRadius: 15, gap: 5 }, shopEyebrow: { color: "#edc65d", fontSize: 9, fontWeight: "900", letterSpacing: 1 }, shopTitle: { color: "#fff", fontSize: 18, fontWeight: "900" }, shopSubtitle: { color: "#d4e8dc", fontSize: 11, lineHeight: 16 }, search: { marginTop: 7, borderRadius: 11, backgroundColor: "#fff", minHeight: 42, paddingHorizontal: 12, color: "#173b2c", fontSize: 12 }, catalogCount: { color: "#08784f", fontSize: 11, fontWeight: "800" }, productSelectCard: { padding: 9, borderWidth: 1, borderColor: "#c9ddd1", borderRadius: 13, backgroundColor: "#f7fbf8", flexDirection: "row", alignItems: "center", gap: 8 }, productDropdown: { flex: 1, minHeight: 58, borderWidth: 1, borderColor: "#c9ddd1", borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, backgroundColor: "#fff", flexDirection: "row", alignItems: "center", gap: 8 }, productDropdownText: { color: "#587368", fontSize: 12, fontWeight: "700" }, dropdownChevron: { color: "#08784f", fontSize: 20 }, addProductButton: { backgroundColor: "#08784f", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 13, alignItems: "center" }, emptyCart: { color: "#587368", textAlign: "center", borderWidth: 1, borderStyle: "dashed", borderColor: "#c9ddd1", borderRadius: 11, padding: 14, fontSize: 11 }, productPickerSheet: { maxHeight: "88%", backgroundColor: "#fff", borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 16, gap: 10 }, productOption: { flexDirection: "row", alignItems: "center", gap: 9, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: "#e2eee7" },
  productRow: { flexDirection: "row", alignItems: "flex-start", gap: 10, borderWidth: 1, borderColor: "#dce9e0", borderRadius: 14, padding: 9, backgroundColor: "#fbfdfb" }, productCopy: { flex: 1, gap: 3 }, productSku: { color: "#a56a05", fontSize: 9, fontWeight: "900" }, productName: { color: "#173b2c", fontWeight: "800", fontSize: 13 }, unitPrices: { color: "#08784f", fontWeight: "800", fontSize: 11 }, cartonPrice: { color: "#956300", fontWeight: "800", fontSize: 11 }, unitSwitch: { flexDirection: "row", padding: 3, borderRadius: 10, backgroundColor: "#edf5f0", marginTop: 5 }, unitButton: { flex: 1, alignItems: "center", paddingVertical: 6, borderRadius: 8 }, unitButtonOn: { backgroundColor: "#08784f" }, unitButtonText: { color: "#587368", fontSize: 10, fontWeight: "800" }, unitButtonTextOn: { color: "#fff", fontSize: 10, fontWeight: "800" }, qtyControl: { flexDirection: "row", alignItems: "center", gap: 7, marginTop: 5 }, step: { width: 30, height: 30, alignItems: "center", justifyContent: "center", borderRadius: 9, backgroundColor: "#e3f0e8" }, stepText: { color: "#08784f", fontSize: 19, fontWeight: "800" }, qty: { minWidth: 20, textAlign: "center", fontWeight: "800", color: "#12352a" }, lineSubtotal: { marginLeft: "auto", color: "#12352a", fontSize: 10, fontWeight: "900" }, productImage: { width: 78, height: 108, borderRadius: 10, backgroundColor: "#fff" }, productImageFallback: { alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "#e5eee8" }, totalRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", borderTopWidth: 1, borderColor: "#dce9e0", paddingTop: 10 }, total: { color: "#08784f", fontWeight: "800" }, primary: { backgroundColor: "#08784f", padding: 12, borderRadius: 11, alignItems: "center" }, primaryText: { color: "#fff", fontWeight: "800" }, disabled: { opacity: 0.45 },
  orderRow: { padding: 12, backgroundColor: "#f7faf8", borderRadius: 12, gap: 8, borderLeftWidth: 3, borderLeftColor: "#d7a92e" }, status: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 10, overflow: "hidden", fontSize: 11, fontWeight: "800", backgroundColor: "#fff4d3", color: "#805c00" }, link: { color: "#08784f", fontWeight: "700" }, assignBox: { gap: 8, padding: 10, borderRadius: 11, backgroundColor: "#edf5f0" }, label: { color: "#12352a", fontWeight: "700" }, chips: { flexDirection: "row", flexWrap: "wrap", gap: 7 }, chip: { backgroundColor: "#fff", borderWidth: 1, borderColor: "#c9ddd1", borderRadius: 11, paddingHorizontal: 10, paddingVertical: 8 }, chipOn: { backgroundColor: "#08784f", borderColor: "#08784f" }, chipText: { color: "#244a39", fontSize: 12, fontWeight: "600" }, chipOnText: { color: "#fff", fontSize: 12, fontWeight: "700" }, detailRow: { paddingVertical: 8, borderTopWidth: 1, borderColor: "#dce9e0", gap: 3 }, error: { color: "#a5271d", backgroundColor: "#fdecea", padding: 11, borderRadius: 10 }, success: { color: "#08784f", backgroundColor: "#e3f4e8", padding: 11, borderRadius: 10 },
  checkoutBackdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(4,25,18,0.55)" }, checkoutSheet: { maxHeight: "88%", backgroundColor: "#fff", borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 18, gap: 12 }, checkoutItems: { maxHeight: 340 }, checkoutRow: { flexDirection: "row", gap: 10, alignItems: "center", paddingVertical: 8, borderBottomWidth: 1, borderColor: "#e2eee7" }, checkoutTotal: { borderTopWidth: 1, borderColor: "#dce9e0", paddingTop: 10, gap: 4 }, checkoutSubmit: { minHeight: 50, justifyContent: "center" },
});

function ProductOrderPhoto({ fileId, name }: { fileId: string | null; name: string }) {
  return <ProductImage fileId={fileId} name={name} style={resolveMobileStyle(styles.productImage)} />;
}
