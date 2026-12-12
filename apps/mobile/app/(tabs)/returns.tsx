import { ThemedActivityIndicator } from "../../src/ui/ThemedActivityIndicator";
import { resolveMobileStyle } from "../../src/theme/resolveMobileStyle";
import { useCallback, useState } from "react";
import { useFocusEffect, useRouter } from "expo-router";
import { Alert, Modal, Button, Pressable, ScrollView, Text, TextInput, View, StyleSheet } from "react-native";
import { apiFetch } from "../../src/api";
import { ProductImage } from "../../src/ui/ProductImage";
import { cacheBootstrap, readCachedEntities } from "../../src/offline/db";
import { useSession } from "../../src/session/SessionContext";
import { useMobileTheme } from "../../src/theme/ThemeContext";

type Product = { id: string; sku: string; name: string; pricePcs: number; priceCarton: number; pcsPerCarton: number; photoFileId?: string | null };
type Customer = { id: string; name: string };
type ReturnItem = { productId: string; sku: string; productName: string; qtyPcs: number; exchangeProductId?: string | null; exchangeSku?: string | null; exchangeProductName?: string | null; exchangeQtyPcs?: number | null };
type ReturnRow = { id: string; customerId: string; status: string; requestedAt: string; items: ReturnItem[] };
type ReturnLine = { productId: string; qtyPcs: string; exchangeProductId: string; exchangeQtyPcs: string };
const blankLine = (): ReturnLine => ({ productId: "", qtyPcs: "1", exchangeProductId: "", exchangeQtyPcs: "1" });
const rupiah = (value: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(value);

export default function ReturnsTab() {
  const { dark } = useMobileTheme();
  const { user } = useSession();
  const router = useRouter();
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [returns, setReturns] = useState<ReturnRow[]>([]);
  const [customerId, setCustomerId] = useState("");
  const [lines, setLines] = useState<ReturnLine[]>([blankLine()]);
  const [picker, setPicker] = useState<{ kind: "customer" | "return" | "exchange"; index?: number } | null>(null);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const canRequest = ["SALES", "PARTNER"].includes(user?.roleCode ?? "");
  const canProcess = user?.roleCode === "CENTRAL";

  const refresh = useCallback(async () => {
    setLoading(true); setError("");
    const [productResult, customerResult, returnResult] = await Promise.allSettled([
      apiFetch<Product[]>("/api/v1/pricing/catalog"),
      apiFetch<Customer[]>("/api/v1/customers"),
      apiFetch<ReturnRow[]>("/api/v1/returns"),
    ]);
    if (productResult.status === "fulfilled") { const rows = Array.isArray(productResult.value) ? productResult.value : []; setProducts(rows); cacheBootstrap({ products: rows }); }
    else setProducts(readCachedEntities<Product>("product"));
    if (customerResult.status === "fulfilled") { const rows = Array.isArray(customerResult.value) ? customerResult.value : []; setCustomers(rows); cacheBootstrap({ customers: rows }); }
    else setCustomers(readCachedEntities<Customer>("customer"));
    if (returnResult.status === "fulfilled") setReturns(Array.isArray(returnResult.value) ? returnResult.value.map((row) => ({ ...row, items: Array.isArray(row.items) ? row.items : [] })) : []);
    else { setReturns([]); setError(returnResult.reason instanceof Error ? returnResult.reason.message : "Histori retur tidak dapat dimuat."); }
    setLoading(false);
  }, []);

  useFocusEffect(useCallback(() => { void refresh(); }, [refresh]));

  async function submit() {
    if (!customerId || !lines.length || lines.some((line) => !line.productId || !line.exchangeProductId || !Number.isSafeInteger(Number(line.qtyPcs)) || Number(line.qtyPcs) <= 0 || !Number.isSafeInteger(Number(line.exchangeQtyPcs)) || Number(line.exchangeQtyPcs) <= 0) || new Set(lines.map((line) => line.productId)).size !== lines.length) {
      setError("Pilih pelanggan, SKU retur dan pengganti yang unik, serta jumlah PCS yang valid."); return;
    }
    setBusy(true); setError(""); setMessage("");
    try {
      await apiFetch("/api/v1/returns", { method: "POST", body: JSON.stringify({ customerId, items: lines.map((line) => ({ productId: line.productId, qtyPcs: Number(line.qtyPcs), exchangeProductId: line.exchangeProductId, exchangeQtyPcs: Number(line.exchangeQtyPcs) })) }) });
      setMessage("Permintaan penukaran tercatat dan menunggu verifikasi.");
      setCustomerId(""); setLines([blankLine()]);
      await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Permintaan retur gagal disimpan."); }
    finally { setBusy(false); }
  }

  function confirmAction(row: ReturnRow, action: "verify" | "exchange") {
    const label = action === "verify" ? "Verifikasi permintaan retur" : "Proses penukaran barang";
    Alert.alert(label, `${label} untuk ${row.items?.length ?? 0} item?`, [
      { text: "Batal", style: "cancel" },
      { text: "Lanjutkan", onPress: () => { void (async () => {
        setBusy(true); setError(""); setMessage("");
        try { await apiFetch(`/api/v1/returns/${row.id}/${action}`, { method: "POST", body: "{}" }); setMessage(action === "verify" ? "Permintaan retur terverifikasi." : "Penukaran telah diproses."); await refresh(); }
        catch (e) { setError(e instanceof Error ? e.message : "Status retur gagal diperbarui."); }
        finally { setBusy(false); }
      })(); } },
    ]);
  }

  const customerName = (id: string) => customers.find((customer) => customer.id === id)?.name ?? "Pelanggan";
  const selected = (id: string) => products.find((product) => product.id === id);
  const choose = (id: string) => {
    if (picker?.kind === "customer") setCustomerId(id);
    else if (picker?.index != null) setLines((old) => old.map((line, i) => i === picker.index ? { ...line, [picker.kind === "return" ? "productId" : "exchangeProductId"]: id } : line));
    setPicker(null); setSearch("");
  };

  return <ScrollView contentContainerStyle={resolveMobileStyle(styles.page)}>
    <View style={resolveMobileStyle(styles.hero)}><Text style={resolveMobileStyle(styles.eyebrow)}>RETUR · POS PENUKARAN</Text><Text style={resolveMobileStyle(styles.title)}>Buat permintaan retur</Text><Text style={resolveMobileStyle(styles.heroNote)}>Pilih toko, barang yang kembali, lalu barang pengganti. Retur diproses sebagai penukaran.</Text></View>
    {error ? <Text style={resolveMobileStyle(styles.error)} accessibilityRole="alert">{error}</Text> : null}
    {message ? <Text style={resolveMobileStyle(styles.success)} accessibilityLiveRegion="polite">{message}</Text> : null}
    {canRequest ? <View style={resolveMobileStyle(styles.card)}>
      <View style={resolveMobileStyle(styles.headingRow)}><View style={{ flex: 1 }}><Text style={resolveMobileStyle(styles.heading)}>Keranjang retur</Text><Text style={resolveMobileStyle(styles.note)}>Buat beberapa baris barang dalam satu permintaan.</Text></View><Text style={resolveMobileStyle(styles.countBadge)}>{lines.length} item</Text></View>
      <Text style={resolveMobileStyle(styles.label)}>Pelanggan</Text><Pressable accessibilityRole="button" onPress={() => { setSearch(""); setPicker({ kind: "customer" }); }} style={resolveMobileStyle(styles.dropdown)}><Text numberOfLines={1} style={resolveMobileStyle(styles.dropdownText)}>{customers.find((x) => x.id === customerId)?.name ?? "Pilih pelanggan"}</Text><Text style={resolveMobileStyle(styles.dropdownArrow)}>⌄</Text></Pressable>
      {lines.map((line, index) => {
        const returned = selected(line.productId); const replacement = selected(line.exchangeProductId);
        return <View key={`return-${index}`} style={resolveMobileStyle(styles.saleLine)}>
          <View style={resolveMobileStyle(styles.headingRow)}><Text style={resolveMobileStyle(styles.lineTitle)}>Item {index + 1}</Text>{lines.length > 1 ? <Pressable accessibilityRole="button" accessibilityLabel={`Hapus item ${index + 1}`} onPress={() => setLines((old) => old.filter((_, i) => i !== index))}><Text style={resolveMobileStyle(styles.removeText)}>Hapus</Text></Pressable> : null}</View>
          <Text style={resolveMobileStyle(styles.returnLabel)}>BARANG DIKEMBALIKAN</Text>
          <Pressable accessibilityRole="button" onPress={() => { setSearch(""); setPicker({ kind: "return", index }); }} style={resolveMobileStyle(styles.dropdown)}>{returned ? <ProductImage fileId={returned.photoFileId} name={returned.name} style={resolveMobileStyle(styles.returnPhoto)} /> : <View style={resolveMobileStyle(styles.photoFallback)}><Text style={resolveMobileStyle(styles.note)}>Foto</Text></View>}<View style={{ flex: 1 }}><Text numberOfLines={1} style={resolveMobileStyle(styles.dropdownText)}>{returned ? returned.name : "Pilih produk retur"}</Text>{returned ? <Text style={resolveMobileStyle(styles.note)}>{returned.sku}</Text> : null}</View><Text style={resolveMobileStyle(styles.dropdownArrow)}>⌄</Text></Pressable>
          <View style={resolveMobileStyle(styles.quantityRow)}><Text style={resolveMobileStyle(styles.label)}>Jumlah kembali · PCS</Text><Quantity value={line.qtyPcs} onChange={(qtyPcs) => setLines((old) => old.map((x, i) => i === index ? { ...x, qtyPcs } : x))}/></View>
          <Text style={resolveMobileStyle(styles.returnLabelExchange)}>BARANG PENGGANTI</Text>
          <Pressable accessibilityRole="button" onPress={() => { setSearch(""); setPicker({ kind: "exchange", index }); }} style={resolveMobileStyle(styles.dropdown)}>{replacement ? <ProductImage fileId={replacement.photoFileId} name={replacement.name} style={resolveMobileStyle(styles.returnPhoto)} /> : <View style={resolveMobileStyle(styles.photoFallback)}><Text style={resolveMobileStyle(styles.note)}>Foto</Text></View>}<View style={{ flex: 1 }}><Text numberOfLines={1} style={resolveMobileStyle(styles.dropdownText)}>{replacement ? replacement.name : "Pilih produk pengganti"}</Text>{replacement ? <Text style={resolveMobileStyle(styles.note)}>{replacement.sku} · {replacement.pcsPerCarton} PCS/karton · {rupiah(replacement.pricePcs)}/PCS</Text> : null}</View><Text style={resolveMobileStyle(styles.dropdownArrow)}>⌄</Text></Pressable>
          <View style={resolveMobileStyle(styles.quantityRow)}><Text style={resolveMobileStyle(styles.label)}>Jumlah pengganti · PCS</Text><Quantity value={line.exchangeQtyPcs} onChange={(exchangeQtyPcs) => setLines((old) => old.map((x, i) => i === index ? { ...x, exchangeQtyPcs } : x))}/></View>
        </View>;
      })}
      <Pressable accessibilityRole="button" onPress={() => setLines((old) => [...old, blankLine()])} style={resolveMobileStyle(styles.addLine)}><Text style={resolveMobileStyle(styles.addLineText)}>＋ Tambah produk</Text></Pressable>
      <Pressable disabled={busy} onPress={() => void submit()} style={[resolveMobileStyle(styles.primary), busy && resolveMobileStyle(styles.disabled)]}><Text style={resolveMobileStyle(styles.primaryText)}>{busy ? "Menyimpan…" : "Ajukan retur"}</Text></Pressable>
      <Button title="Buka status sinkronisasi" onPress={() => router.push("/(tabs)/offline")} color="#b45309" />
    </View> : null}
    <View style={resolveMobileStyle(styles.card)}>
      <View style={resolveMobileStyle(styles.headingRow)}><Text style={resolveMobileStyle(styles.heading)}>Histori retur dan penukaran</Text><Pressable accessibilityRole="button" onPress={() => void refresh()}><Text style={resolveMobileStyle(styles.link)}>Muat ulang</Text></Pressable></View>
      {loading ? <ThemedActivityIndicator color="#08784f" /> : returns.length === 0 ? <Text style={resolveMobileStyle(styles.note)}>Belum ada retur pada cakupan ini.</Text> : returns.map((row) => <View key={row.id} style={resolveMobileStyle(styles.returnRow)}>
        <View style={resolveMobileStyle(styles.headingRow)}><Text style={resolveMobileStyle(styles.productName)}>{customerName(row.customerId)}</Text><Text style={[resolveMobileStyle(styles.status), row.status === "requested" ? resolveMobileStyle(styles.statusPending) : resolveMobileStyle(styles.statusDone)]}>{row.status}</Text></View>
        <Text style={resolveMobileStyle(styles.note)}>{new Date(row.requestedAt).toLocaleString("id-ID")}</Text>
        {(row.items ?? []).map((item, index) => <View key={`${row.id}-${item.productId}-${index}`} style={resolveMobileStyle(styles.item)}><Text style={resolveMobileStyle(styles.productName)}>{item.sku} · {item.productName}</Text><Text style={resolveMobileStyle(styles.note)}>{item.qtyPcs} PCS ditukar → {item.exchangeSku ?? "—"} · {item.exchangeQtyPcs ?? 0} PCS</Text></View>)}
        {canProcess && row.status === "requested" ? <Button title="Verifikasi retur" disabled={busy} onPress={() => confirmAction(row, "verify")} color="#08784f" /> : null}
        {canProcess && row.status === "verified" ? <Button title="Proses penukaran" disabled={busy} onPress={() => confirmAction(row, "exchange")} color="#b45309" /> : null}
      </View>)}
    </View>
    <Modal visible={picker !== null} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setPicker(null)}>
      <View style={resolveMobileStyle(styles.pickerPage)}><View style={resolveMobileStyle(styles.headingRow)}><View><Text style={resolveMobileStyle(styles.pickerTitle)}>{picker?.kind === "customer" ? "Pilih pelanggan" : picker?.kind === "return" ? "Pilih barang retur" : "Pilih barang pengganti"}</Text><Text style={resolveMobileStyle(styles.note)}>{picker?.kind === "customer" ? customers.length : products.length} pilihan tersedia</Text></View><Pressable onPress={() => setPicker(null)} style={resolveMobileStyle(styles.closePicker)}><Text style={resolveMobileStyle(styles.closePickerText)}>Tutup</Text></Pressable></View>
        <TextInput accessibilityLabel="Cari pilihan" placeholderTextColor={dark ? "#a7c7b5" : "#94a3b8"} value={search} onChangeText={setSearch} placeholder={picker?.kind === "customer" ? "Cari nama pelanggan" : "Cari SKU atau nama produk"} style={resolveMobileStyle(styles.searchInput)}/>
        <ScrollView contentContainerStyle={{ gap: 8, paddingBottom: 28 }} keyboardShouldPersistTaps="handled">
          {picker?.kind === "customer" ? customers.filter((x) => x.name.toLocaleLowerCase("id-ID").includes(search.trim().toLocaleLowerCase("id-ID"))).map((item) => <Pressable key={item.id} onPress={() => choose(item.id)} style={resolveMobileStyle(styles.option)}><View style={resolveMobileStyle(styles.avatar)}><Text style={resolveMobileStyle(styles.avatarText)}>{item.name.slice(0, 1).toLocaleUpperCase("id-ID")}</Text></View><Text style={resolveMobileStyle(styles.optionName)}>{item.name}</Text><Text style={resolveMobileStyle(styles.dropdownArrow)}>›</Text></Pressable>) : products.filter((x) => `${x.sku} ${x.name}`.toLocaleLowerCase("id-ID").includes(search.trim().toLocaleLowerCase("id-ID"))).map((item) => <Pressable key={item.id} onPress={() => choose(item.id)} style={resolveMobileStyle(styles.option)}><ProductImage fileId={item.photoFileId} name={item.name} style={resolveMobileStyle(styles.returnPhoto)}/><View style={{ flex: 1 }}><Text style={resolveMobileStyle(styles.optionName)}>{item.name}</Text><Text style={resolveMobileStyle(styles.note)}>{item.sku} · {item.pcsPerCarton} PCS/karton</Text><Text style={resolveMobileStyle(styles.productPrice)}>{rupiah(item.pricePcs)}/PCS · {rupiah(item.priceCarton)}/karton</Text></View><Text style={resolveMobileStyle(styles.dropdownArrow)}>›</Text></Pressable>)}
        </ScrollView>
      </View>
    </Modal>
  </ScrollView>;
}

function Quantity({ value, onChange }: { value: string; onChange: (value: string) => void }) { return <View style={resolveMobileStyle(styles.qtyControl)}><Pressable accessibilityRole="button" accessibilityLabel="Kurangi jumlah PCS" onPress={() => onChange(String(Math.max(1, Number(value) - 1)))} style={resolveMobileStyle(styles.qtyButton)}><Text style={resolveMobileStyle(styles.qtyButtonText)}>−</Text></Pressable><TextInput accessibilityLabel="Jumlah PCS" keyboardType="number-pad" value={value} onChangeText={onChange} style={resolveMobileStyle(styles.qtyInput)}/><Pressable accessibilityRole="button" accessibilityLabel="Tambah jumlah PCS" onPress={() => onChange(String(Number(value || 0) + 1))} style={resolveMobileStyle(styles.qtyButton)}><Text style={resolveMobileStyle(styles.qtyButtonText)}>＋</Text></Pressable></View>; }

const styles = StyleSheet.create({
  page: { flexGrow: 1, padding: 14, paddingBottom: 28, gap: 13, backgroundColor: "#edf5f0" },
  hero: { backgroundColor: "#075b40", borderRadius: 18, padding: 17, gap: 6, borderBottomWidth: 3, borderBottomColor: "#d7a92e" },
  eyebrow: { color: "#e9c567", fontSize: 10, fontWeight: "800", letterSpacing: 1 }, title: { color: "#fff", fontSize: 21, fontWeight: "800" }, heroNote: { color: "#d4e8dc", fontSize: 12, lineHeight: 18 },
  card: { backgroundColor: "#fff", borderRadius: 16, padding: 14, gap: 11, borderWidth: 1, borderColor: "#c9ddd1", elevation: 2 }, heading: { color: "#12352a", fontSize: 16, fontWeight: "800" }, headingRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }, label: { color: "#12352a", fontWeight: "700" }, note: { color: "#587368", fontSize: 12, lineHeight: 18 },
  countBadge: { color: "#805c00", backgroundColor: "#fff4d3", borderRadius: 16, paddingHorizontal: 10, paddingVertical: 6, fontSize: 11, fontWeight: "800" }, saleLine: { padding: 12, backgroundColor: "#f9fcfa", borderRadius: 16, borderWidth: 1, borderColor: "#c9ddd1", gap: 9 }, lineTitle: { color: "#12352a", fontWeight: "900", fontSize: 14 }, returnLabel: { color: "#9f3434", fontSize: 10, letterSpacing: 0.8, fontWeight: "900" }, returnLabelExchange: { color: "#08784f", fontSize: 10, letterSpacing: 0.8, fontWeight: "900", marginTop: 2 }, dropdown: { minHeight: 62, flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderColor: "#c9ddd1", borderRadius: 12, backgroundColor: "#fff", padding: 8 }, dropdownText: { flex: 1, color: "#173b2c", fontSize: 12, fontWeight: "800" }, dropdownArrow: { color: "#08784f", fontSize: 20, fontWeight: "900", paddingHorizontal: 4 }, returnPhoto: { width: 44, height: 48, borderRadius: 8, backgroundColor: "#f8fafc" }, photoFallback: { width: 44, height: 48, borderRadius: 8, borderWidth: 1, borderStyle: "dashed", borderColor: "#cbd5e1", alignItems: "center", justifyContent: "center" }, quantityRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }, qtyControl: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: "#d5e4db", borderRadius: 11, backgroundColor: "#fff" }, qtyButton: { paddingHorizontal: 10, paddingVertical: 7 }, qtyButtonText: { color: "#08784f", fontSize: 17, fontWeight: "900" }, qtyInput: { minWidth: 40, paddingVertical: 7, color: "#173b2c", textAlign: "center", fontWeight: "800", borderLeftWidth: 1, borderRightWidth: 1, borderColor: "#e5ece8" }, addLine: { borderWidth: 1, borderStyle: "dashed", borderColor: "#08784f", borderRadius: 11, paddingHorizontal: 12, paddingVertical: 11, alignItems: "center" }, addLineText: { color: "#08784f", fontWeight: "800", fontSize: 13 }, pickerPage: { flex: 1, padding: 16, paddingTop: 22, gap: 12, backgroundColor: "#f0faf4" }, pickerTitle: { color: "#075b40", fontSize: 20, fontWeight: "900" }, closePicker: { backgroundColor: "#e2f0e7", borderRadius: 10, paddingHorizontal: 13, paddingVertical: 9 }, closePickerText: { color: "#075b40", fontWeight: "800" }, searchInput: { backgroundColor: "#fff", borderWidth: 1, borderColor: "#c9ddd1", borderRadius: 12, paddingHorizontal: 13, paddingVertical: 12, color: "#173b2c" }, option: { flexDirection: "row", alignItems: "center", gap: 11, backgroundColor: "#fff", borderWidth: 1, borderColor: "#dcebe1", borderRadius: 14, padding: 10 }, optionName: { flex: 1, color: "#173b2c", fontSize: 13, fontWeight: "800" }, productPrice: { color: "#08784f", fontSize: 11, fontWeight: "800" }, avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: "#e0f2e9", alignItems: "center", justifyContent: "center" }, avatarText: { color: "#08784f", fontSize: 17, fontWeight: "900" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 7 }, chip: { backgroundColor: "#edf5f0", borderWidth: 1, borderColor: "#c9ddd1", borderRadius: 11, paddingHorizontal: 10, paddingVertical: 8 }, chipOn: { backgroundColor: "#08784f", borderColor: "#08784f" }, chipText: { color: "#244a39", fontSize: 12, fontWeight: "600" }, chipOnText: { color: "#fff", fontSize: 12, fontWeight: "700" },
  qtyRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }, step: { width: 36, height: 36, alignItems: "center", justifyContent: "center", borderRadius: 10, backgroundColor: "#e3f0e8" }, stepText: { color: "#08784f", fontSize: 20, fontWeight: "800" }, qty: { color: "#12352a", minWidth: 24, textAlign: "center", fontWeight: "800" }, primary: { backgroundColor: "#08784f", padding: 12, borderRadius: 11, alignItems: "center" }, primaryText: { color: "#fff", fontWeight: "800" }, disabled: { opacity: 0.45 },
  returnRow: { padding: 12, backgroundColor: "#f7faf8", borderRadius: 12, gap: 7, borderLeftWidth: 3, borderLeftColor: "#d7a92e" }, item: { borderTopWidth: 1, borderColor: "#dce9e0", paddingTop: 7, gap: 3 }, productName: { color: "#173b2c", fontWeight: "700" }, status: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 10, overflow: "hidden", fontSize: 11, fontWeight: "800" }, statusPending: { backgroundColor: "#fff4d3", color: "#805c00" }, statusDone: { backgroundColor: "#dff2e5", color: "#08784f" }, link: { color: "#08784f", fontWeight: "700" }, removeText: { color: "#b91c1c", padding: 8, fontWeight: "700" }, error: { color: "#a5271d", backgroundColor: "#fdecea", padding: 11, borderRadius: 10 }, success: { color: "#08784f", backgroundColor: "#e3f4e8", padding: 11, borderRadius: 10 },
});
