import { ThemedActivityIndicator } from "../../src/ui/ThemedActivityIndicator";
import { resolveMobileStyle } from "../../src/theme/resolveMobileStyle";
import { useCallback, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { apiFetch } from "../../src/api";
import { useSession } from "../../src/session/SessionContext";
import { useMobileTheme } from "../../src/theme/ThemeContext";

type InventoryBalance = {
  branchCode: string;
  sku: string;
  name: string;
  qtyPcs: number;
  productId: string;
  branchId: string;
  display?: { cartons?: number; pcs?: number };
};
type Product = { id: string; sku: string; name: string; pcsPerCarton: number; isActive: boolean };
type Movement = { id: string; productId: string; qtyPcs: number; movementType: string; createdAt: string };

const number = (value: number) => new Intl.NumberFormat("id-ID").format(value);

export default function InventoryTab() {
  const { user } = useSession();
  const { dark } = useMobileTheme();
  const [rows, setRows] = useState<InventoryBalance[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [movements, setMovements] = useState<Movement[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [productId, setProductId] = useState("");
  const [cartons, setCartons] = useState("0");
  const [pcs, setPcs] = useState("");
  const [direction, setDirection] = useState<"in" | "out">("in");
  const [reason, setReason] = useState("");
  const [notice, setNotice] = useState("");
  const canManage = ["BRANCH_OWNER", "BRANCH_ADMIN", "WAREHOUSE"].includes(user?.roleCode ?? "");

  const load = useCallback(async (refresh = false) => {
    if (refresh) setRefreshing(true); else setLoading(true);
    setError("");
    try {
      const results = await Promise.all([
        apiFetch<InventoryBalance[]>("/api/v1/inventory/balances"),
        apiFetch<Movement[]>("/api/v1/inventory/movements"),
        ...(canManage ? [apiFetch<Product[]>("/api/v1/products")] : []),
      ]);
      setRows(results[0] as InventoryBalance[]); setMovements(results[1] as Movement[]);
      if (canManage) setProducts((results[2] as Product[]).filter((p) => p.isActive));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Persediaan tidak dapat dimuat.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [canManage, user?.roleCode]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const filtered = useMemo(() => {
    const term = query.trim().toLocaleLowerCase("id-ID");
    if (!term) return rows;
    return rows.filter((row) => `${row.branchCode} ${row.sku} ${row.name}`.toLocaleLowerCase("id-ID").includes(term));
  }, [rows, query]);
  const positive = filtered.filter((row) => row.qtyPcs > 0).length;
  const totalPcs = filtered.reduce((sum, row) => sum + row.qtyPcs, 0);
  const bg = dark ? "#071b16" : "#edf5f0";
  const surface = dark ? "#10271f" : "#fff";
  const ink = dark ? "#f8fafc" : "#12352a";
  const muted = dark ? "#b8c9c0" : "#587368";
  const selectedProduct = products.find((p) => p.id === productId);
  const totalQtyPCS = Number(cartons || 0) * (selectedProduct?.pcsPerCarton ?? 0) + Number(pcs || 0);

  async function saveMovement() {
    try {
      if (!selectedProduct || !Number.isSafeInteger(totalQtyPCS) || totalQtyPCS <= 0) throw new Error("Pilih produk dan isi jumlah karton/PCS lebih dari nol.");
      setError(""); setNotice(""); setBusy(true);
      if (!reason.trim()) throw new Error("Alasan penyesuaian stok wajib diisi.");
      const item = await apiFetch<{ id: string }>("/api/v1/stock-adjustments", { method: "POST", body: JSON.stringify({ productId, qtyPcs: direction === "in" ? totalQtyPCS : -totalQtyPCS, reason: reason.trim(), adjustmentType: direction === "in" ? "increase" : "decrease" }) });
      await apiFetch(`/api/v1/stock-adjustments/${item.id}/confirm`, { method: "POST", body: "{}" });
      setNotice("Penyesuaian stok dikonfirmasi.");
      setCartons("0"); setPcs(""); setReason(""); await load(true);
    } catch (e) { setError(e instanceof Error ? e.message : "Pergerakan stok gagal disimpan."); }
    finally { setBusy(false); }
  }

  return <ScrollView contentContainerStyle={[resolveMobileStyle(styles.page), { backgroundColor: bg }]}>
    <View style={resolveMobileStyle(styles.hero)}>
      <View style={resolveMobileStyle(styles.heroTop)}><View style={resolveMobileStyle(styles.heroIcon)}><Ionicons name="layers-outline" size={23} color="#fff" /></View><Text style={resolveMobileStyle(styles.eyebrow)}>PANTAU PERSEDIAAN</Text></View>
      <Text style={resolveMobileStyle(styles.heroTitle)}>Saldo stok</Text>
      <Text style={resolveMobileStyle(styles.heroSubtitle)}>Jumlah tersedia per produk dalam cakupan akses akun Anda.</Text>
    </View>

    <View style={resolveMobileStyle(styles.summaryRow)}>
      <View style={[resolveMobileStyle(styles.summary), { backgroundColor: surface }]}><Text style={[resolveMobileStyle(styles.summaryLabel), { color: muted }]}>SKU tersedia</Text><Text style={[resolveMobileStyle(styles.summaryValue), { color: ink }]}>{number(positive)}</Text></View>
      <View style={[resolveMobileStyle(styles.summary), { backgroundColor: surface }]}><Text style={[resolveMobileStyle(styles.summaryLabel), { color: muted }]}>Total stok</Text><Text style={[resolveMobileStyle(styles.summaryValue), { color: ink }]}>{number(totalPcs)} <Text style={resolveMobileStyle(styles.pcs)}>PCS</Text></Text></View>
    </View>

    {canManage ? <View style={[resolveMobileStyle(styles.listCard), { backgroundColor: surface }]}>
      <View><Text style={[resolveMobileStyle(styles.listTitle), { color: ink }]}>Catat pergerakan stok</Text><Text style={[resolveMobileStyle(styles.listSubtitle), { color: muted }]}>Gunakan satuan karton dan PCS. Harga serta stok produk tetap mengikuti sumber kanonis.</Text></View>
      <Text style={[resolveMobileStyle(styles.listSubtitle), { color: muted }]}>Koreksi saldo melalui penambahan atau pengurangan stok dengan alasan tercatat.</Text>
      <Text style={[resolveMobileStyle(styles.formLabel), { color: ink }]}>Produk</Text><View style={resolveMobileStyle(styles.choiceList)}>{products.map((item) => <Pressable key={item.id} onPress={() => setProductId(item.id)} style={[resolveMobileStyle(styles.choice), productId === item.id && resolveMobileStyle(styles.choiceOn)]}><Text style={[resolveMobileStyle(styles.choiceText), productId === item.id && resolveMobileStyle(styles.choiceTextOn)]}>{item.sku} · {item.name}</Text></Pressable>)}</View>
      <Text style={[resolveMobileStyle(styles.formLabel), { color: ink }]}>Arah</Text><View style={resolveMobileStyle(styles.modeRow)}><Pressable onPress={() => setDirection("in")} style={[resolveMobileStyle(styles.modeButton), direction === "in" && resolveMobileStyle(styles.modeButtonOn)]}><Text style={[resolveMobileStyle(styles.modeButtonText), direction === "in" && resolveMobileStyle(styles.modeButtonTextOn)]}>Tambah</Text></Pressable><Pressable onPress={() => setDirection("out")} style={[resolveMobileStyle(styles.modeButton), direction === "out" && resolveMobileStyle(styles.modeButtonOn)]}><Text style={[resolveMobileStyle(styles.modeButtonText), direction === "out" && resolveMobileStyle(styles.modeButtonTextOn)]}>Kurangi</Text></Pressable></View><TextInput value={reason} onChangeText={setReason} placeholder="Alasan penyesuaian stok" placeholderTextColor={muted} style={[resolveMobileStyle(styles.search), { color: ink }]} />
      <Text style={[resolveMobileStyle(styles.formLabel), { color: ink }]}>Jumlah · {selectedProduct ? `${selectedProduct.pcsPerCarton} PCS/karton` : "pilih SKU"}</Text><View style={resolveMobileStyle(styles.qtyFields)}><TextInput keyboardType="number-pad" value={cartons} onChangeText={setCartons} placeholder="Karton" placeholderTextColor={muted} accessibilityLabel="Jumlah karton" style={[resolveMobileStyle(styles.search), { flex: 1, color: ink }]} /><Text style={[resolveMobileStyle(styles.formLabel), { color: muted }]}>+</Text><TextInput keyboardType="number-pad" value={pcs} onChangeText={setPcs} placeholder="PCS lepas" placeholderTextColor={muted} accessibilityLabel="Jumlah PCS lepas" style={[resolveMobileStyle(styles.search), { flex: 1, color: ink }]} /></View>
      <Text style={[resolveMobileStyle(styles.listSubtitle), { color: muted }]}>Total {number(Number.isSafeInteger(totalQtyPCS) ? totalQtyPCS : 0)} PCS</Text>
      <Pressable disabled={busy || !productId} onPress={() => void saveMovement()} style={[resolveMobileStyle(styles.manageButton), (busy || !productId) && { opacity: .5 }]}><Text style={resolveMobileStyle(styles.manageButtonText)}>{busy ? "Menyimpan…" : "Simpan penyesuaian stok"}</Text></Pressable>
      {notice ? <Text style={resolveMobileStyle(styles.notice)}>{notice}</Text> : null}
    </View> : null}

    <View style={[resolveMobileStyle(styles.listCard), { backgroundColor: surface }]}>
      <View style={resolveMobileStyle(styles.listHeading)}><View><Text style={[resolveMobileStyle(styles.listTitle), { color: ink }]}>Saldo per produk</Text><Text style={[resolveMobileStyle(styles.listSubtitle), { color: muted }]}>{filtered.length} baris dalam cakupan</Text></View>
        <Pressable accessibilityRole="button" accessibilityLabel="Muat ulang persediaan" disabled={refreshing} onPress={() => void load(true)} style={({ pressed }) => [resolveMobileStyle(styles.refresh), pressed && { opacity: 0.65 }]}><Ionicons name="refresh" size={20} color="#08784f" />{refreshing ? <ThemedActivityIndicator size="small" color="#08784f" /> : null}</Pressable>
      </View>
      <TextInput value={query} onChangeText={setQuery} placeholder="Cari cabang, SKU, produk…" placeholderTextColor={muted} accessibilityLabel="Cari persediaan" style={[resolveMobileStyle(styles.search), { color: ink, backgroundColor: dark ? "#071b16" : "#f7fbf8", borderColor: dark ? "#315445" : "#d5e6dc" }]} />
      {loading ? <View style={resolveMobileStyle(styles.state)}><ThemedActivityIndicator color="#08784f" /><Text style={[resolveMobileStyle(styles.stateText), { color: muted }]}>Memuat saldo stok…</Text></View> : null}
      {error ? <View style={resolveMobileStyle(styles.errorBox)}><Text accessibilityRole="alert" style={resolveMobileStyle(styles.errorText)}>{error}</Text><Pressable accessibilityRole="button" onPress={() => void load()} style={resolveMobileStyle(styles.retry)}><Text style={resolveMobileStyle(styles.retryText)}>Coba lagi</Text></Pressable></View> : null}
      {!loading && !error && filtered.length === 0 ? <Text style={[resolveMobileStyle(styles.empty), { color: muted }]}>{query ? "Produk tidak ditemukan pada hasil pencarian." : "Belum ada saldo stok pada cakupan ini."}</Text> : null}
      {!loading && !error ? filtered.map((row) => <View key={`${row.branchCode}-${row.sku}`} style={[resolveMobileStyle(styles.stockRow), { borderColor: dark ? "#315445" : "#e0ece4" }]}>
        <View style={[resolveMobileStyle(styles.productIcon), { backgroundColor: row.qtyPcs > 0 ? "#07834d" : "#b77900" }]}><Ionicons name="cube-outline" size={19} color="#fff" /></View>
        <View style={resolveMobileStyle(styles.productInfo)}><Text numberOfLines={1} style={[resolveMobileStyle(styles.productName), { color: ink }]}>{row.name}</Text><Text style={[resolveMobileStyle(styles.productMeta), { color: muted }]}>{row.branchCode} · {row.sku}</Text><Text style={resolveMobileStyle(styles.packageCount)}>{number(row.display?.cartons ?? 0)} karton · {number(row.display?.pcs ?? row.qtyPcs)} PCS</Text></View>
        <View style={resolveMobileStyle(styles.qty)}><Text style={[resolveMobileStyle(styles.qtyValue), { color: ink }]}>{number(row.qtyPcs)}</Text><Text style={[resolveMobileStyle(styles.qtyUnit), { color: muted }]}>PCS</Text></View>
      </View>) : null}
    </View>
    <View style={[resolveMobileStyle(styles.listCard), { backgroundColor: surface }]}><Text style={[resolveMobileStyle(styles.listTitle), { color: ink }]}>Mutasi stok terakhir</Text>{movements.slice(0, 10).map((item) => <View key={item.id} style={[resolveMobileStyle(styles.movementRow), { borderColor: dark ? "#315445" : "#e0ece4" }]}><View><Text style={[resolveMobileStyle(styles.productName), { color: ink }]}>{item.movementType.replaceAll("_", " ")}</Text><Text style={[resolveMobileStyle(styles.productMeta), { color: muted }]}>{new Date(item.createdAt).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })}</Text></View><Text style={[resolveMobileStyle(styles.movementQty), { color: dark ? (item.qtyPcs < 0 ? "#fca5a5" : "#86efac") : (item.qtyPcs < 0 ? "#b91c1c" : "#08784f") }]}>{item.qtyPcs > 0 ? "+" : ""}{number(item.qtyPcs)} PCS</Text></View>)}{!movements.length ? <Text style={[resolveMobileStyle(styles.empty), { color: muted }]}>Belum ada pergerakan stok.</Text> : null}</View>
  </ScrollView>;
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, gap: 13, padding: 15, paddingBottom: 28 },
  hero: { borderRadius: 18, padding: 18, backgroundColor: "#075b40", borderBottomWidth: 3, borderBottomColor: "#d7a92e", gap: 5 },
  heroTop: { flexDirection: "row", alignItems: "center", gap: 9 }, heroIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: "#07834d", alignItems: "center", justifyContent: "center" },
  eyebrow: { color: "#e9c567", fontSize: 10, fontWeight: "800", letterSpacing: 1 }, heroTitle: { color: "#fff", fontSize: 23, fontWeight: "900" }, heroSubtitle: { color: "#d4e8dc", fontSize: 12, lineHeight: 18 },
  summaryRow: { flexDirection: "row", gap: 10 }, summary: { flex: 1, minHeight: 82, borderRadius: 14, padding: 13, borderTopWidth: 3, borderTopColor: "#07834d", elevation: 1 }, summaryLabel: { fontSize: 11, fontWeight: "600" }, summaryValue: { marginTop: 5, fontSize: 20, fontWeight: "900" }, pcs: { color: "#e98213", fontSize: 11, fontWeight: "800" },
  listCard: { borderRadius: 16, padding: 14, gap: 11, elevation: 1 }, listHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" }, listTitle: { fontSize: 16, fontWeight: "900" }, listSubtitle: { marginTop: 3, fontSize: 11 }, refresh: { minWidth: 40, minHeight: 40, borderRadius: 12, backgroundColor: "#e8f5ed", alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 4 }, formLabel: { fontSize: 11, fontWeight: "800" }, modeRow: { flexDirection: "row", gap: 7 }, modeButton: { borderRadius: 10, borderWidth: 1, borderColor: "#c9ddd1", backgroundColor: "#f7faf8", paddingHorizontal: 13, paddingVertical: 9 }, modeButtonOn: { backgroundColor: "#08784f", borderColor: "#08784f" }, modeButtonText: { color: "#244a39", fontSize: 11, fontWeight: "800" }, modeButtonTextOn: { color: "#fff" }, choiceList: { flexDirection: "row", flexWrap: "wrap", gap: 6 }, choice: { maxWidth: "100%", borderWidth: 1, borderColor: "#c9ddd1", borderRadius: 9, backgroundColor: "#fff", paddingHorizontal: 9, paddingVertical: 7 }, choiceOn: { backgroundColor: "#e0f3e7", borderColor: "#08784f" }, choiceText: { color: "#244a39", fontSize: 10, fontWeight: "700" }, choiceTextOn: { color: "#075b40" }, qtyFields: { flexDirection: "row", alignItems: "center", gap: 7 }, manageButton: { alignItems: "center", borderRadius: 11, backgroundColor: "#08784f", paddingVertical: 12, paddingHorizontal: 14 }, manageButtonText: { color: "#fff", fontSize: 11, fontWeight: "900" }, notice: { color: "#08784f", backgroundColor: "#e3f4e8", padding: 10, borderRadius: 9, fontSize: 11, fontWeight: "700" }, movementRow: { borderTopWidth: 1, paddingTop: 9, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }, movementQty: { fontSize: 12, fontWeight: "900" },
  search: { minHeight: 44, borderRadius: 11, borderWidth: 1, paddingHorizontal: 12, fontSize: 13 }, stockRow: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderRadius: 13, padding: 11 }, productIcon: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center" }, productInfo: { flex: 1, gap: 3 }, productName: { fontSize: 13, fontWeight: "800" }, productMeta: { fontSize: 10 }, packageCount: { color: "#08784f", fontSize: 10, fontWeight: "700" }, qty: { alignItems: "flex-end" }, qtyValue: { fontSize: 17, fontWeight: "900" }, qtyUnit: { fontSize: 9, fontWeight: "700" },
  state: { alignItems: "center", gap: 8, paddingVertical: 22 }, stateText: { fontSize: 12 }, errorBox: { borderRadius: 12, backgroundColor: "#fff1f2", padding: 12, gap: 8 }, errorText: { color: "#b91c1c", fontSize: 12 }, retry: { alignSelf: "flex-start", borderRadius: 8, backgroundColor: "#08784f", paddingHorizontal: 13, paddingVertical: 8 }, retryText: { color: "#fff", fontSize: 12, fontWeight: "800" }, empty: { paddingVertical: 20, textAlign: "center", fontSize: 12 },
});
